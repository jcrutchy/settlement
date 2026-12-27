#!/usr/bin/env node
// Runs a pack headless, prints what the model made against its reference trends, tunes the pack's params to fit them, and projects past the end of the data.
//   node tools/runmod.js <pack> [--years N] [--set name=value ...] [--csv file]
//                                [--fit N] [--holdout YEAR] [--seed N] [--write]
//                                [--project N] [--from YEAR] [--to YEAR] [--json file]
//   --years N        how many model years to run (default: until the end of the longest reference trend)
//   --set a=0.3      override a param for this run (several allowed)
//   --csv file       write every observed series to a CSV file
//   --fit N          search the params (within their min and max, skipping any marked "fit": false) for N tries, keeping what lowers the error. Random changes to one param at a time,
//                    so the same --seed gives the same result. The error is the mean over every chart that has a reference trend: the log ratio's rmse for a log chart, otherwise the
//                    rmse as a share of the reference's average size
//   --holdout YEAR   with --fit: tune only on years before YEAR, then report the error on the years from YEAR on. A fit that matches the years it was tuned on but not the later ones has only learned those years.
//   --write          with --fit: write the best params into the pack's mod.json
//   --project N      run the pack's projector (Settlement.projector): N runs with random shocks from --from (default: the end of the data) to --to (default 2060), and print the
//                    10th, 50th and 90th percentile of each indicator every 5 years; --json writes the whole result
// It uses the engine and the pack exactly as the page does (tests/harness.js), one model second per step.
const fs = require("fs"), path = require("path"), { loadNew } = require("../tests/harness");
const root = path.join(__dirname, ".."), argv = process.argv.slice(2), pack = argv[0];
if (!pack || pack.startsWith("--")) { console.log(fs.readFileSync(__filename, "utf8").split("\n").filter(l => l.startsWith("//")).map(l => l.slice(3)).join("\n")); process.exit(1); }
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; }, has = n => argv.includes("--" + n);
const sets = argv.map((a, i) => a === "--set" ? argv[i + 1] : null).filter(Boolean).map(s => s.split("="));
const FILES = ["kernel.js", "mods.js", "rules.js", "map.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"];
let seed = +opt("seed", 1) || 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 0.5774 / 2;

(async () => {
    const { clock, run } = await loadNew(root, FILES, { mods: [pack] }), J = x => JSON.parse(run(`JSON.stringify(${x})`)), q = JSON.stringify;
    const cfg = J("Settlement.timeCfg()"), charts = J("Settlement.charts()");
    const targets = charts.filter(c => c.ref && c.key && run(`!!Settlement.reference(${q(c.ref)})`)).map(c => { const pts = J(`Settlement.reference(${q(c.ref)}).points`); return { key: c.key, ref: c.ref, log: !!c.log, scale: c.log ? 1 : (pts.reduce((a, p) => a + Math.abs(p[1]), 0) / pts.length || 1), end: pts[pts.length - 1][0] }; });
    const dataEnd = targets.length ? Math.max(...targets.map(t => t.end)) : cfg.start + 50, years = +opt("years", dataEnd - cfg.start), holdout = opt("holdout") ? +opt("holdout") : null;
    const simulate = params => { // a fresh run with these params; returns the observed series
        run(`Settlement.resetParams(${q(pack)}); Settlement.setParams(${q(pack)}, ${q(params || {})})`);
        run(`__S = startNew(1, undefined, GP.newGame.presets[0].values)`);
        const steps = Math.round(years * cfg.secondsPerYear); for (let i = 0; i < steps; i++) { clock.now += 1000; run(`advance(__S, ${clock.now})`); }
        return J("__S.obs");
    };
    const errs = (from, to) => targets.map(t => { const e = J(`Settlement.fitError(__S, ${q(t.key)}, ${q(t.ref)}, { log: ${t.log}, from: ${from}, to: ${to} })`); return { ...t, ...e, rel: e.n ? e.rmse / t.scale : Infinity }; });
    const score = (from, to) => { const e = errs(from, to).filter(x => x.n); return e.length ? e.reduce((a, x) => a + x.rel, 0) / e.length : Infinity; };
    const fmt = e => !e.n ? "no points" : (e.log ? (e.rmse * 100).toFixed(2) + "% rmse (log)" : e.rmse.toFixed(2) + " rmse") + ", " + (e.mape * 100).toFixed(1) + "% mean abs, bias " + (e.log ? (e.bias * 100).toFixed(2) + "%" : e.bias.toFixed(2)) + " (" + e.n + " points)";
    const show = (label, from, to) => errs(from, to).forEach(e => console.log("  " + label + e.key.padEnd(13) + " " + fmt(e)));
    const params = {}; sets.forEach(([k, v]) => { params[k] = +v; });
    let obs = simulate(params); const trainTo = holdout ?? Infinity;
    if (has("fit") && !targets.length) console.log("nothing to fit: no chart has a reference trend that is present");
    else if (has("fit")) {
        const list = J(`Settlement.paramList(${q(pack)})`).filter(p => p.fit && Number.isFinite(p.min) && Number.isFinite(p.max) && p.max > p.min);
        const cur = Object.fromEntries(list.map(p => [p.name, params[p.name] ?? p.value])); simulate(cur); let best = score(-Infinity, trainTo);
        console.log(`start: score ${best.toFixed(4)}${holdout ? " (years before " + holdout + ")" : ""}`); show("", -Infinity, trainTo);
        for (let i = 0; i < +opt("fit"); i++) {
            const p = list[Math.floor(rnd() * list.length)], tried = { ...cur, [p.name]: Math.max(p.min, Math.min(p.max, cur[p.name] + gauss() * 0.15 * (p.max - p.min))) };
            simulate(tried); const e = score(-Infinity, trainTo); if (e < best) { best = e; Object.assign(cur, tried); }
        }
        Object.assign(params, cur); obs = simulate(params);
        console.log("tuned params:", q(Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, +v.toPrecision(4)]))));
        console.log(`after: score ${best.toFixed(4)}${holdout ? " (years before " + holdout + ")" : ""}`); show("", -Infinity, trainTo);
        if (holdout) { console.log(`held out (${holdout} on): score ${score(holdout, Infinity).toFixed(4)}   <- the number to trust`); show("", holdout, Infinity); }
        if (has("write")) { const f = path.join(root, "mods", pack, "mod.json"), m = JSON.parse(fs.readFileSync(f, "utf8")); for (const k in cur) m.params[k].value = +cur[k].toPrecision(4); fs.writeFileSync(f, JSON.stringify(m, null, 1) + "\n"); console.log("written to", path.relative(root, f)); }
    } else if (targets.length) { console.log(`fit (score ${score(-Infinity, Infinity).toFixed(4)}):`); show("", -Infinity, Infinity); }
    targets.slice(0, 1).forEach(t => { // a short table for the first target: every 5th year
        console.log(`\n${t.key} against ${t.ref}\nyear   model   reference`); const o = obs[t.key] || [];
        for (let y = Math.ceil(cfg.start / 5) * 5; y <= cfg.start + years; y += 5) { const m = o.reduce((a, p) => Math.abs(p[0] - y) < Math.abs(a[0] - y) ? p : a, o[0] || [0, NaN]), r = J(`Settlement.refAt(${q(t.ref)}, ${y})`); console.log(String(y).padEnd(6), (+m[1]).toFixed(1).padStart(7), r === null ? "      -" : r.toFixed(1).padStart(10)); }
    });
    if (has("project")) {
        const res = J(`Settlement.project(${q(pack)}, ${q({ n: +opt("project"), from: opt("from") ? +opt("from") : dataEnd, to: +opt("to", 2060), seed: +opt("seed", 1) })})`);
        console.log(`\nprojection: ${res.n} runs with random shocks, ${res.from} to ${res.to} (10th / 50th / 90th percentile)`);
        const keys = Object.keys(res.keys).filter(k => !k.startsWith("share.")); console.log("year   " + keys.map(k => k.padEnd(26)).join(""));
        for (let y = Math.ceil(res.from / 5) * 5; y <= res.to; y += 5) console.log(String(y).padEnd(7) + keys.map(k => { const r = res.keys[k].reduce((a, p) => Math.abs(p[0] - y) < Math.abs(a[0] - y) ? p : a); return `${r[1].toFixed(1)} / ${r[2].toFixed(1)} / ${r[3].toFixed(1)}`.padEnd(26); }).join(""));
        if (opt("json")) { fs.writeFileSync(opt("json"), JSON.stringify(res)); console.log("wrote", opt("json")); }
    }
    if (opt("csv")) { const keys = Object.keys(obs), rows = {}; keys.forEach(k => obs[k].forEach(([y, v]) => { (rows[y] = rows[y] || {})[k] = v; })); fs.writeFileSync(opt("csv"), ["year," + keys.join(","), ...Object.keys(rows).sort((a, b) => a - b).map(y => y + "," + keys.map(k => rows[y][k] ?? "").join(","))].join("\n") + "\n"); console.log("wrote", opt("csv")); }
})().catch(e => { console.error(e.stack || e); process.exit(1); });
