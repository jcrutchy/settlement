// node tests/soak.js [--hours 12] [--seeds 1,2,3] [--preset relaxed] [--neighbours 0] [--auto preset|all] [--stall 1800] [--csv out.csv] [--json out.json]
// Long headless runs with automation on, to answer "does the game stall or break?" rather than "did anything change?".
// Reports per seed: when each tech and milestone arrived, the longest stretch with no progress, resources pinned at 0 or at
// capacity, techs never reached, idle settlers, and invariant violations (NaN, negative, over capacity, negative population).
// Exits 1 on any invariant violation; with --fail-stall also when a run goes longer than --stall seconds (default 1800) with no progress.
// Needs only Node. Simulated time is one real second per tick, exactly as live play, so automation behaves as it does in the game.
const path = require("path"), fs = require("fs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const EXPAND = arg("expand", ""), HOURS = +arg("hours", 12), SEEDS = arg("seeds", "1,2,3").split(",").map(Number), PRESET = arg("preset", "relaxed"),
    RIVALS = +arg("neighbours", 0), AUTO = arg("auto", "preset"), STALL = +arg("stall", 1800), CSV = arg("csv", ""), JSONOUT = arg("json", ""), FAILSTALL = process.argv.includes("--fail-stall"), SAMPLE = 60;
const root = path.join(__dirname, ".."), ENGINE = ["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js"], WORLD = [...ENGINE, "automation.js", "world.js", "pools.js", "colony.js", "war.js", "greatworks.js", "pressures.js", "townflows.js"]; // the same order as modules.json, so boats, towns and the army are part of what is soaked

const SNAP = `(() => {
    const S = __S, bad = [], zero = [], full = [];
    for (const r of G.resources) {
        const v = S.res[r.id], cap = capOf(S, r.id);
        if (!Number.isFinite(v)) bad.push("NaN " + r.id); else if (v < 0) bad.push("neg " + r.id); else if (v > cap + 1e-6) bad.push("over cap " + r.id);
        if (S.unlocked["res:" + r.id]) { if (v < 1e-6) zero.push(r.id); else if (v >= cap - 1e-6 && cap > 0) full.push(r.id); }
    }
    if (!Number.isFinite(S.pop) || S.pop < 0) bad.push("pop " + S.pop);
    if (sum(S.jobs) > S.pop + 1e-9) bad.push("jobs " + sum(S.jobs) + " > pop " + S.pop);
    for (const k in S.gauge) if (!Number.isFinite(S.gauge[k]) || S.gauge[k] < 0 || S.gauge[k] > 1) bad.push("gauge " + k);
    return JSON.stringify({ t: S.time, pop: S.pop, house: housing(S), idle: getIdle(S), army: typeof poolPeek === "function" ? { soldiers: poolPeek(S, "soldiers").n, ships: poolPeek(S, "warships").n, ready: Math.round(100 * Math.min(readiness(S, "soldiers"), readiness(S, "warships"))) } : null, claims: S.claims,
        bld: sum(S.bld), techs: Object.keys(S.tech).filter(k => S.tech[k]), levels: G.techs.reduce((n, q) => n + techLvl(S, q.id), 0), pols: Object.keys(S.pol),
        missing: G.techs.filter(q => !techLvl(S, q.id)).map(q => q.id), availTech: G.techs.filter(q => S.unlocked["tech:" + q.id] && !q.repeat && !techDone(S, q)).length, availRepeat: G.techs.filter(q => S.unlocked["tech:" + q.id] && q.repeat && !techDone(S, q)).length, // (availTech counts the technologies that can be finished; a repeatable one never runs out)
        availBld: G.buildings.filter(b => S.unlocked["bld:" + b.id]).length,
        zero, full, bad, era: S.era || 0, gauge: S.gauge, food: S.res.food });
})()`;

async function soak(seed) {
    const A = await require("./adapter")(WORLD, { ui: false })(root);
    await A.newGame(seed, PRESET);
    if (AUTO === "all") A.run(`for (const k in __S.auto) __S.auto[k] = true` + (EXPAND !== "" ? `; __S.autoExpand = ${+EXPAND}` : "")); // --expand N sets the expansion level (2 = Expansive, which builds ports and so warships on the endless map); the presets leave policy, welfare and sea automation off; "all" soaks what a fully lazy player gets
    if (RIVALS) for (let i = 0; i < RIVALS; i++) A.act("addRival");
    const snap = () => JSON.parse(A.run(SNAP)), total = HOURS * 3600;
    const eraAt = {}, techAt = {}, bad = new Set(), zeroT = {}, fullT = {}, series = [];
    let lastScore = -1, lastProg = 0, worst = 0, worstAt = 0, samples = 0, prev = null;
    const t0 = Date.now();
    for (let t = 1; t <= total; t++) {
        A.tick(1, true);
        if (t % SAMPLE) continue;
        let s = snap(); samples++;
        if (s.bad.some(b => b.startsWith("over cap"))) { A.tick(1, true); s = snap(); } // capacity can drop in a step (a fire, a demolish): stock is clamped on the next one, so only an over-cap that survives a step counts
        prev = s; if (!(s.era in eraAt)) eraAt[s.era] = t;
        s.techs.forEach(k => { if (!(k in techAt)) techAt[k] = t; });
        s.bad.forEach(b => bad.add(b + " @" + t + "s"));
        s.zero.forEach(k => zeroT[k] = (zeroT[k] || 0) + SAMPLE); s.full.forEach(k => fullT[k] = (fullT[k] || 0) + SAMPLE);
        const score = s.levels * 1000 + s.bld + s.claims + s.pols.length * 10; // anything that moves the settlement forward
        if (score > lastScore) { lastScore = score; lastProg = t; }
        if (t - lastProg > worst) { worst = t - lastProg; worstAt = lastProg; }
        series.push([t, s.pop, s.house, s.idle, s.claims, s.bld, s.levels, s.pols.length, +s.food.toFixed(1)].join(","));
    }
    const pct = o => Object.entries(o).filter(([, v]) => v / (samples * SAMPLE) > 0.25).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(100 * v / (samples * SAMPLE))}%`);
    return { seed, ms: Date.now() - t0, final: prev, eraAt, techAt, bad: [...bad], worst, worstAt, zero: pct(zeroT), full: pct(fullT), series, pop: null };
}

(async () => {
    const hm = s => `${Math.floor(s / 3600)}h${String(Math.round(s % 3600 / 60)).padStart(2, "0")}`;
    let fail = 0; const summaries = [], csvRows = ["seed,t,pop,housing,idle,claims,buildings,techs,policies,food"];
    console.log(`soak: ${HOURS}h simulated, preset ${PRESET}, automation ${AUTO}, seeds ${SEEDS.join(",")}, ${RIVALS} neighbour(s)\n`);
    for (const seed of SEEDS) {
        const r = await soak(seed), f = r.final, nt = Object.keys(r.techAt).length;
        const times = Object.values(r.techAt).sort((a, b) => a - b), q = p => times.length ? hm(times[Math.min(times.length - 1, Math.floor(times.length * p))]) : "-";
        console.log(`seed ${seed}  (${(r.ms / 1000).toFixed(1)}s wall)`);
        console.log(`  end: pop ${f.pop}/${f.house} housing, ${f.bld} buildings, ${f.claims} tiles claimed, ${nt} techs (${f.levels} levels bought), ${f.pols.length} policies; ${f.availTech} finishable techs still available, ${f.availBld} building types unlocked`);
        console.log(`  techs researched by: 25% ${q(0.25)}  50% ${q(0.5)}  75% ${q(0.75)}  last ${hm(times[times.length - 1] || 0)}`);
        console.log(`  longest stall: ${hm(r.worst)} (starting at ${hm(r.worstAt)})${r.worst > STALL ? "   <-- over " + hm(STALL) : ""}`);
        console.log(`  idle settlers at end: ${f.idle} of ${f.pop} (${Math.round(100 * f.idle / Math.max(1, f.pop))}%)`);
        if (f.missing.length) console.log(`  techs never researched (${f.missing.length}): ` + f.missing.join(", "));
        if (r.zero.length) console.log("  often empty (>25% of the time): " + r.zero.join(", "));
        if (r.full.length) console.log("  often at capacity (>25%): " + r.full.join(", "));
        console.log("  eras reached at: " + Object.entries(r.eraAt).map(([e, t]) => `${e} ${hm(t)}`).join("  "));
        console.log("  gauges: " + Object.entries(f.gauge).map(([k, v]) => `${k} ${v.toFixed(2)}`).join("  "));
        if (r.bad.length) console.log("  INVARIANT VIOLATIONS:\n    " + r.bad.slice(0, 10).join("\n    ") + (r.bad.length > 10 ? `\n    ...and ${r.bad.length - 10} more` : ""));
        summaries.push({ seed, hours: HOURS, preset: PRESET, auto: AUTO, pop: f.pop, housing: f.house, idle: f.idle, army: f.army, buildings: f.bld, claims: f.claims, techs: nt, levels: f.levels, policies: f.pols.length, availTech: f.availTech, availRepeat: f.availRepeat,
            techPct: { p25: times[Math.floor(times.length * 0.25)] || 0, p50: times[Math.floor(times.length * 0.5)] || 0, p75: times[Math.floor(times.length * 0.75)] || 0, last: times[times.length - 1] || 0 },
            stall: r.worst, stallAt: r.worstAt, empty: r.zero, full: r.full, gauge: f.gauge, violations: r.bad.length });
        if (r.bad.length || (FAILSTALL && r.worst > STALL)) fail++;
        r.series.forEach(l => csvRows.push(seed + "," + l)); console.log();
    }
    if (JSONOUT) fs.writeFileSync(JSONOUT, JSON.stringify(summaries, null, 1));
    if (CSV) { fs.writeFileSync(CSV, csvRows.join("\n")); console.log("wrote " + CSV); }
    console.log(fail ? `${fail} seed(s) failed` : "all seeds ok"); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e.stack || e); process.exit(2); });
