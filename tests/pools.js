// Pools (pools.js): every pool answers poolInfo(S, id) the same way. Settlers are the first pool, read from the existing population and housing, so
// asking about them stores nothing; boats are the second. Unknown pools answer zeros.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    ok(A.run("G.pools.map(p => p.id).join()") === "settlers,boats" && A.run("poolDef('settlers').capacityEffect") === "housing", "the data defines the settlers pool (capacity from housing) and the boats pool");
    for (const secs of [0, 300, 900]) {
        A.tick(secs, true);
        ok(A.run(`(() => { const i = poolInfo(__S, "settlers"); return i.n === __S.pop && i.cap === housing(__S) && i.free === getIdle(__S) && i.busy === __S.pop - getIdle(__S) && berths(__S, "settlers") === housing(__S); })()`),
           `settlers: poolInfo matches population, housing and idle (${A.run("JSON.stringify(poolInfo(__S, 'settlers'))")})`);
    }
    ok(A.run("__S.pools === undefined"), "asking about settlers stores nothing in the save");
    A.run(`__S.bld.hut = (__S.bld.hut || 0) + 3`); ok(A.run("poolInfo(__S, 'settlers').cap === housing(__S)"), "and capacity follows the housing you build");
    ok(A.run("JSON.stringify(poolInfo(__S, 'boats')) === JSON.stringify({ n: 0, cap: 0, busy: 0, free: 0, queued: 0 })"), "boats with no port: zeros");
    A.run(`__S.bld.landing = 1; __S.pools = { boats: { n: 2, q: [__S.time + 30], trips: [{ x: 0, y: 0, cost: {}, t0: 0, land: 1e9, back: 2e9, landed: false }] } }`);
    ok(A.run("(() => { const i = poolInfo(__S, 'boats'); return i.n === 2 && i.cap === 1 && i.busy === 1 && i.free === 0 && i.queued === 1; })()"), "boats: capacity limits the usable fleet, trips are busy, the yard is counted");
    ok(A.run("JSON.stringify(poolInfo(__S, 'nope')) === JSON.stringify({ n: 0, cap: 0, busy: 0, free: 0 })"), "an unknown pool answers zeros");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
