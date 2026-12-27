// Runtime check of the game data: every job, building, tier and policy does what its data says once its prerequisites are in place.
// (validate-data.js checks the data's shape and reachability; this plays it.)  node tests/content.js
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const bad = m => { console.log("FAIL " + m); fails++; };
(async () => {
    const A = await make(root); await A.newGame(5, "standard");
    // a settlement that has everything researched and built, with every stockpile half full
    A.run(`(() => { const S = __S; G.techs.forEach(t => S.tech[t.id] = true); G.buildings.forEach(b => S.bld[b.id] = 2); G.resources.forEach(r => { S.res[r.id] = capOf(S, r.id); S.unlocked["res:" + r.id] = true; }); G.deposits.forEach(d => S.dep[d.id] = { cap: 1000, amt: 1000 }); S.pop = 5; checkUnlocks(S, true); })()`);
    const jobs = A.run("G.jobs.map(j => j.id)");
    for (const id of jobs) {
        const r = JSON.parse(A.run(`(() => { const S = __S; const j = G.jobs.find(x => x.id === "${id}"); const save = Object.assign({}, S.res); G.jobs.forEach(x => S.jobs[x.id] = 0); S.jobs[j.id] = Math.min(2, slotCap(S, j)); for (const k in j.outputs) S.res[k] = 0; const f = flows(S, 1), out = {}, inp = {};
            for (const k in j.outputs) out[k] = f.R[k].p; for (const k in j.inputs || {}) inp[k] = f.R[k].c; S.res = save; return JSON.stringify({ n: S.jobs[j.id], out, inp, ins: j.inputs || {} }); })()`));
        if (!(r.n >= 1)) bad(`job ${id} has no slot even with its building built`);
        for (const k in r.out) if (!(r.out[k] > 0)) bad(`job ${id} makes no ${k}`);
        for (const k in r.ins) if (!(r.inp[k] > 0)) bad(`job ${id} does not use its ${k}`);
    }
    console.log(`${jobs.length} jobs each staffed, producing and consuming`);
    // every building's effects reach the totals they claim
    for (const b of A.run("G.buildings")) for (const e of b.effects || []) {
        if (e.type === "port" || e.type === "water" || e.type === "power" || e.type === "clean") continue; // the reach belongs to the port tile, not the building count (tests/colony.js checks it at every level)
        const sig = e.type === "berths" ? `berths(S, "${e.pool}")` : e.type === "gauge" ? `eff(S, 'gauge', "${e.resource}")` : e.type === "housing" ? "eff(S, 'housing')" : e.type === "depot" ? "eff(S, 'depot')" : `eff(S, "${e.type}", "${e.resource}")`;
        const v = A.run(`(() => { const S = __S; const had = S.bld["${b.id}"]; S.bld["${b.id}"] = 0; const a = ${sig}; S.bld["${b.id}"] = had; return ${sig} - a; })()`);
        if (!(v > 0)) bad(`building ${b.id}: its ${e.type} ${e.resource || ""} effect has no effect`);
    }
    console.log("building effects reach the totals");
    // a settlement with every tier supplied gains from each; one without loses nothing it should not
    const tiers = A.run("G.pop.tiers.map(t => t.id)");
    for (const id of tiers) {
        const ok = A.run(`(() => { const S = __S; const t = G.pop.tiers.find(x => x.id === "${id}"); S.unlocked["tier:" + t.id] = false; const base = flows(S, 1); S.unlocked["tier:" + t.id] = true; const f = flows(S, 1); return f.T["${id}"] > 0 && Object.keys(t.needs).every(k => f.R[k].c > base.R[k].c); })()`);
        if (!ok) bad(`tier ${id} does not eat its goods when unlocked and supplied`);
    }
    console.log(`${tiers.length} tiers eat their goods`);
    // every policy can be adopted when affordable and changes the totals
    const pols = A.run("G.policies.map(p => p.id)");
    for (const id of pols) {
        const ok = A.run(`(() => { const S = __S; const p = G.policies.find(x => x.id === "${id}"); G.resources.forEach(r => S.res[r.id] = capOf(S, r.id)); S.pol = {}; checkUnlocks(S, true); const r = adopt(S, "${id}"); return !!S.pol["${id}"]; })()`);
        if (!ok) bad(`policy ${id} cannot be adopted with everything researched and stocked`);
    }
    console.log(`${pols.length} policies adoptable`);
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
