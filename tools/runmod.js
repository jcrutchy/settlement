#!/usr/bin/env node
// Runs a pack headless, prints what the model made against its reference trend, and can tune the pack's params to fit the reference.
//   node tools/runmod.js <pack> [--years N] [--set name=value ...] [--series key:ref] [--csv file]
//                                [--fit N] [--holdout YEAR] [--seed N] [--write]
//   --years N        how many model years to run (default: until the end of the reference trend)
//   --set a=0.3      override a param for this run (several allowed)
//   --series k:ref   which observed series to compare with which reference (default: the first chart that has both)
//   --csv file       write every observed series to a CSV file
//   --fit N          search the params (within their min and max) for N tries, keeping what lowers the error: random changes to one param at a time, so the same --seed gives the same result
//   --holdout YEAR   with --fit: tune only on years before YEAR, then report the error on the years from YEAR on. A fit that matches the years it was tuned on but not the later ones has only learned those years.
//   --write          with --fit: write the best params into the pack's mod.json
// It uses the engine and the pack exactly as the page does (tests/harness.js), one model second per step.
const fs = require("fs"), path = require("path"), { loadNew } = require("../tests/harness");
const root = path.join(__dirname, ".."), argv = process.argv.slice(2), pack = argv[0];
if (!pack || pack.startsWith("--")) { console.log(fs.readFileSync(__filename, "utf8").split("\n").filter(l => l.startsWith("//")).map(l => l.slice(3)).join("\n")); process.exit(1); }
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; }, has = n => argv.includes("--" + n);
const sets = argv.map((a, i) => a === "--set" ? argv[i + 1] : null).filter(Boolean).map(s => s.split("="));
const FILES = ["kernel.js", "mods.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js"];
let seed = +opt("seed", 1) || 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 0.5774 / 2;

(async () => {
    const { clock, run } = await loadNew(root, FILES, { mods: [pack] }), J = x => JSON.parse(run(`JSON.stringify(${x})`));
    const cfg = J("Settlement.timeCfg()"), charts = J("Settlement.charts()");
    let [key, ref] = (opt("series") || "").split(":"); if (!key) { const c = charts.find(c => c.ref); if (c) { key = c.key; ref = c.ref; } }
    const refPts = ref ? J(`Settlement.reference(${JSON.stringify(ref)}).points`) : [];
    const years = +opt("years", refPts.length ? refPts[refPts.length - 1][0] - cfg.start : 50), holdout = opt("holdout") ? +opt("holdout") : null;
    const simulate = (params) => { // a fresh run with these params; returns the observed series
        run(`Settlement.resetParams(${JSON.stringify(pack)}); Settlement.setParams(${JSON.stringify(pack)}, ${JSON.stringify(params || {})})`);
        run(`__S = startNew(1, undefined, GP.newGame.presets[0].values)`);
        const steps = Math.round(years * cfg.secondsPerYear); for (let i = 0; i < steps; i++) { clock.now += 1000; run(`advance(__S, ${clock.now})`); }
        return J("__S.obs");
    };
    const err = (from, to) => J(`Settlement.fitError(__S, ${JSON.stringify(key)}, ${JSON.stringify(ref)}, { from: ${from}, to: ${to} })`);
    const fmt = e => e.n ? `${(e.rmse * 100).toFixed(2)}% rmse, ${(e.mape * 100).toFixed(2)}% mean abs, bias ${(e.bias * 100).toFixed(2)}% (${e.n} points)` : "no points";
    const params = {}; sets.forEach(([k, v]) => { params[k] = +v; });
    let obs = simulate(params);
    const trainTo = holdout ?? Infinity;
    if (has("fit")) {
        const list = J(`Settlement.paramList(${JSON.stringify(pack)})`).filter(p => Number.isFinite(p.min) && Number.isFinite(p.max) && p.max > p.min);
        const cur = Object.fromEntries(list.map(p => [p.name, params[p.name] ?? p.value])); let best = (simulate(cur), err(-Infinity, trainTo).rmse);
        console.log(`start: ${fmt(err(-Infinity, trainTo))}${holdout ? " (before " + holdout + ")" : ""}`);
        for (let i = 0; i < +opt("fit"); i++) {
            const p = list[Math.floor(rnd() * list.length)], tried = { ...cur, [p.name]: Math.max(p.min, Math.min(p.max, cur[p.name] + gauss() * 0.15 * (p.max - p.min))) };
            simulate(tried); const e = err(-Infinity, trainTo).rmse; if (e < best) { best = e; Object.assign(cur, tried); }
        }
        Object.assign(params, cur); obs = simulate(params);
        console.log("tuned params:", JSON.stringify(Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, +v.toPrecision(4)]))));
        console.log(`after:  ${fmt(err(-Infinity, trainTo))}${holdout ? " (before " + holdout + ")" : ""}`);
        if (holdout) console.log(`held out (${holdout} on): ${fmt(err(holdout, Infinity))}   <- the number to trust`);
        if (has("write")) { const f = path.join(root, "mods", pack, "mod.json"), m = JSON.parse(fs.readFileSync(f, "utf8")); for (const k in cur) m.params[k].value = +cur[k].toPrecision(4); fs.writeFileSync(f, JSON.stringify(m, null, 1) + "\n"); console.log("written to", path.relative(root, f)); }
    } else if (ref) console.log(`fit: ${fmt(err(-Infinity, Infinity))}`);
    if (ref) { // a short table: every 5th year
        console.log("\nyear   model   reference"); const o = obs[key] || [];
        for (let y = Math.ceil(cfg.start / 5) * 5; y <= cfg.start + years; y += 5) { const m = o.reduce((a, p) => Math.abs(p[0] - y) < Math.abs(a[0] - y) ? p : a, o[0] || [0, NaN]), r = J(`Settlement.refAt(${JSON.stringify(ref)}, ${y})`); console.log(String(y).padEnd(6), (+m[1]).toFixed(1).padStart(7), r === null ? "      -" : r.toFixed(1).padStart(10)); }
    }
    if (opt("csv")) { const keys = Object.keys(obs), rows = {}; keys.forEach(k => obs[k].forEach(([y, v]) => { (rows[y] = rows[y] || {})[k] = v; })); fs.writeFileSync(opt("csv"), ["year," + keys.join(","), ...Object.keys(rows).sort((a, b) => a - b).map(y => y + "," + keys.map(k => rows[y][k] ?? "").join(","))].join("\n") + "\n"); console.log("wrote", opt("csv")); }
})().catch(e => { console.error(e.stack || e); process.exit(1); });
