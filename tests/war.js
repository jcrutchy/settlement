// War v1 (war.js): declaring and ending it, the front, tile capture both ways, casualties, protected tiles, and that it only advances in live play.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js"], { ui: false });
const WAR_KEYS_OK = j => JSON.parse(j).join() === "aggro,contact,attitude,myForce,yourForce,myTiles,yourTiles,ratio,atWar,front,warAge,truce,age,refusedAgo";
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`addRival(__S); __S.pools = undefined; Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); __S.bld.barracks = 10; __S.rivals[0].st.auto.military = false;`);
    ok(A.run(`declareWar(__S, 1) === false && !atWar(__S, 1)`), "war needs Militia drill (soldiers): not before");
    A.run(`__S.tech.militia_drill = true; checkUnlocks(__S, true); __S.offers = [{ id: 9, pid: 1, give: "wood", get: "food", qty: 1, recv: 1, until: 1e9 }]`);
    ok(A.run(`declareWar(__S, 1) === true && atWar(__S, 1) && declareWar(__S, 1) === false`), "with it, war can be declared once");
    ok(A.run(`__S.rivals[0].st.auto.military === true && __S.offers.length === 0`), "the neighbour raises an army, and its trade offers are withdrawn");
    A.run(`warStep(__S, 1, 1)`); ok(A.run(`warOf(__S, 1).contact === false && warOf(__S, 1).p === 0`), "lands that do not touch have no front");

    // a common border: one of my tiles right beside one of theirs (the neighbour's edge tile, off its centre)
    A.run(`(() => { const rv = __S.rivals[0].st, c = rv.center; let done = false;
        for (const k in rv.own) { const t = rv.own[k]; if (done || t.b === "center") continue;
            for (const [dx, dy] of nb4) { const x = t.x + dx, y = t.y + dy, q = K(x, y); if (!rv.own[q] && !__S.own[q] && !WS.owner.has(q) && !TD[terrainAt(x, y)].water) { __S.own[q] = { x, y, b: null }; WS.owner.set(q, { pid: 0, t: __S.own[q] }); globalThis.__mine = q; done = true; break; } } }
        rebuildWorld(__S); })()`);
    ok(A.run(`__mine !== undefined && borderTiles(__S, __S.rivals[0].st).length > 0`), "set up: my tile touches theirs");

    // strong army: the front moves my way and I take land
    A.run(`__S.pools = { soldiers: { n: 100, q: [], trips: [] } }`);
    const tiles0 = A.run(`Object.keys(__S.rivals[0].st.own).length`);
    A.run(`(() => { const rv = __S.rivals[0].st, t = borderTiles(__S, rv).find(x => x.b !== "center"); t.b = "hut"; rv.bld.hut = (rv.bld.hut || 0) + 1; globalThis.__t = K(t.x, t.y); globalThis.__hut0 = rv.bld.hut; })()`);
    A.run(`warStep(__S, 1, 1)`);
    ok(A.run(`warOf(__S, 1).contact === true && warOf(__S, 1).A >= 100 && warOf(__S, 1).by === 0 && warOf(__S, 1).p > 0`), "at the border my strength pushes the front forward");
    for (let i = 0; i < 400; i++) A.run(`warStep(__S, 1, 1)`);
    ok(A.run(`warOf(__S, 1).taken >= 2`), `slowly, but surely, I take tiles (${A.run(`warOf(__S, 1).taken`)} in 400 s)`);
    ok(A.run(`Object.keys(__S.rivals[0].st.own).length`) < tiles0, "the neighbour has fewer tiles");
    ok(A.run(`(() => { const o = WS.owner.get(__t); return !o || o.pid === 0; })()`), "tiles taken are mine in the world index too");
    ok(A.run(`__S.rivals[0].st.bld.hut <= __hut0`) && A.run(`!__S.rivals[0].st.own[__t] || __S.rivals[0].st.own[__t].b !== "hut"`), "a captured tile's building is razed from the loser's count");
    ok(A.run(`__S.own[K(__S.center.x, __S.center.y)].b === "center" && __S.rivals[0].st.own[K(__S.rivals[0].st.center.x, __S.rivals[0].st.center.y)].b === "center"`), "town centres are never taken");

    // the neighbour has an army of its own: its soldiers die too
    A.run(`(() => { const rv = __S.rivals[0].st; rv.bld.barracks = 2; rv.pools = { soldiers: { n: 20, q: [], trips: [] } }; Object.keys(rv.res).forEach(r => rv.res[r] = 1e6); })()`);
    for (let i = 0; i < 300; i++) A.run(`warStep(__S, 1, 1)`);
    ok(A.run(`warOf(__S, 1).killed > 0 && __S.rivals[0].st.pools.soldiers.n < 20`), "the other side's soldiers die as well, in proportion to my strength");
    ok(A.run(`warOf(__S, 1).fallen > 0 && poolPeek(__S, "soldiers").n < 100`), "and so do mine, in proportion to theirs");

    // no army: they push me back
    A.run(`__S.pools.soldiers.n = 0; warOf(__S, 1).p = 0`);
    const mine0 = A.run(`Object.keys(__S.own).length`);
    A.run(`(() => { const rv = __S.rivals[0].st; rv.bld.barracks = 2; rv.pools = { soldiers: { n: 20, q: [], trips: [] } }; Object.keys(rv.res).forEach(r => rv.res[r] = 1e6); globalThis.__back = borderTiles(rv, __S).length; })()`);
    for (let i = 0; i < 300; i++) A.run(`warStep(__S, 1, 1)`);
    ok(A.run(`warOf(__S, 1).p < 0 || warOf(__S, 1).lost >= 1`) && A.run(`warOf(__S, 1).lost`) >= 1, `with no army I lose land (${A.run(`warOf(__S, 1).lost`)} tiles)`);
    ok(A.run(`Object.keys(__S.own).length`) < mine0 + A.run(`warOf(__S, 1).taken`), "my tile count goes down with it");

    // only live play fights
    const p0 = A.run(`warOf(__S, 1).p`); A.run(`Settlement.emit("tick", __S, 1, true)`); ok(A.run(`warOf(__S, 1).p`) === p0, "a war is frozen while you are away");
    ok(JSON.stringify(JSON.parse(A.run(`JSON.stringify(__S.war)`))) === A.run(`JSON.stringify(__S.war)`), "the war record survives saving (plain data)");

    // the record for the stats page: a row every 30 s of play, thinned when long, and kept in S.warLog after peace
    const wr = JSON.parse(A.run(`JSON.stringify(warOf(__S, 1).series)`));
    ok(wr.length >= 10 && wr.length <= 240 && wr.every(r => r.length === 9) && wr[wr.length - 1][6] >= 2, `the war keeps a series for the stats page (${wr.length} rows from 400+ s of fighting, taken ${wr[wr.length - 1][6]})`);
    A.run(`(() => { const w = warOf(__S, 1); for (let i = 0; i < 600; i++) warSeries(__S, w, 30); })()`);
    ok(A.run(`warOf(__S, 1).series.length`) <= 240 && A.run(`warOf(__S, 1).series.length`) > 100, "a very long war's series is thinned, not cut off");
    A.run(`warOf(__S, 1).series.length = 0; warOf(__S, 1).series.push([1, 0, 1, 1, 0, 0, 0, 0, 0])`);
    ok(A.run(`makePeace(__S, 1) === true && !atWar(__S, 1) && __S.rivals[0].st.auto.military === false`), "peace ends the war and puts the neighbour's skill-level setting back");
    ok(A.run(`__S.warLog.length === 1 && __S.warLog[0].pid === 1 && __S.warLog[0].taken >= 2 && __S.warLog[0].name === __S.rivals[0].name && __S.warLog[0].series.length === 1 && Array.isArray(__S.warLog[0].ev)`), "a finished war stays on record (S.warLog) with its tiles, casualties, events and series");
    ok(A.run(`(() => { const L = __S.rivals[0].ledger; return L.wars === 1 && L.byThem === 0 && L.taken >= 2 && L.lost >= 1 && L.fallen > 0 && L.killed > 0 && L.warTime >= 0; })()`), "a finished war is added to the neighbour's ledger (what a harness or stats page reads)");
    ok(A.run(`truceLeft(__S, 1) > 800 && declareWar(__S, 1) === false`), "a truce follows, during which war cannot be declared");
    ok(A.run(`makePeace(__S, 1) === false`), "there is nothing to make peace with when not at war");

    // --- diplomacy: attitude, two-sided peace, neighbours that declare war, and the policy seam
    const D = await make(root); await D.newGame(26, "relaxed");
    D.run(`addRival(__S); __S.pools = undefined; __S.bld.barracks = 10; __S.tech.militia_drill = true; checkUnlocks(__S, true); Object.keys(__S.res).forEach(r => __S.res[r] = 1e6);`);
    D.run(`(() => { const rv = __S.rivals[0].st; let done = false; for (const k in rv.own) { const t = rv.own[k]; if (done || t.b === "center") continue; for (const [dx, dy] of nb4) { const x = t.x + dx, y = t.y + dy, q = K(x, y); if (!rv.own[q] && !__S.own[q] && !WS.owner.has(q) && !TD[terrainAt(x, y)].water) { __S.own[q] = { x, y, b: null }; WS.owner.set(q, { pid: 0, t: __S.own[q] }); done = true; break; } } } rebuildWorld(__S); Object.keys(rv.res).forEach(r => rv.res[r] = 1e6); rv.bld.barracks = 10; rv.pools = { soldiers: { n: 100, q: [], trips: [] } }; })()`);
    const lv = n => D.run(`aiLevels().findIndex(l => l.name === ${JSON.stringify(n)})`);
    const obs = () => JSON.parse(D.run(`JSON.stringify(warObs(__S, __S.rivals[0]))`));
    ok(WAR_KEYS_OK(D.run(`JSON.stringify(Object.keys(warObs(__S, __S.rivals[0])))`)) && D.run(`obsVector(warObs(__S, __S.rivals[0])).every(Number.isFinite)`), "a neighbour's observation is a flat set of finite numbers, in a fixed order");
    D.run(`setAiLevel(__S, ${lv("Normal")}); __S.time = 5000`);
    ok(D.run(`(() => { for (let i = 0; i < 400; i++) { __S.time += 5; diplomacyStep(__S, 5); } return !atWar(__S, 1); })()`), "a Normal neighbour never declares war, however strong");
    D.run(`setAiLevel(__S, ${lv("Ruthless")}); __S.time = 100`);
    ok(D.run(`(() => { for (let i = 0; i < 100; i++) { __S.time += 5; diplomacyStep(__S, 5); } return !atWar(__S, 1) && __S.time < 5400; })()`), "no neighbour attacks before the grace period is over");
    D.run(`__S.time = 6000; __S.pools = { soldiers: { n: 0, q: [], trips: [] } }; __S.bld.barracks = 0`);
    ok(D.run(`(() => { for (let i = 0; i < 400 && !atWar(__S, 1); i++) { __S.time += 5; diplomacyStep(__S, 5); } return atWar(__S, 1) && warOf(__S, 1).by === 1; })()`), "a Ruthless neighbour that is much stronger and touches you declares war");
    ok(D.run(`__S.logs.some(l => /declared war on you/.test(l))`), "and tells you");
    // peace is two-sided
    D.run(`makePeace(__S, 1); __S.truce = {}; __S.pools = { soldiers: { n: 100, q: [], trips: [] } }; __S.bld.barracks = 10; declareWar(__S, 1); __S.pools.soldiers.n = 20; warOf(__S, 1).p = -0.8; warOf(__S, 1).since = __S.time`);
    ok(D.run(`proposePeace(__S, 1) === false && atWar(__S, 1)`), "when it is winning, a neighbour refuses your peace");
    ok(D.run(`proposePeace(__S, 1) === false`), "and does not listen again for a minute");
    D.run(`warOf(__S, 1).refused = -1e9; warOf(__S, 1).p = 0.7`);
    ok(D.run(`proposePeace(__S, 1) === true && !atWar(__S, 1)`), "when you are ahead it accepts");
    D.run(`__S.truce = {}; declareWar(__S, 1); warOf(__S, 1).p = 0.8; warOf(__S, 1).since = __S.time - 300; __S.dipClock = 99; diplomacyStep(__S, 5)`);
    ok(D.run(`warOf(__S, 1).offer === true`) && D.run(`__S.logs.some(l => /proposes peace/.test(l))`), "a neighbour that is clearly losing proposes peace");
    ok(D.run(`acceptPeace(__S, 1) === true && !atWar(__S, 1)`), "and you can accept it");
    D.run(`__S.truce = {}`);
    // attitude
    D.run(`__S.rivals[0].rel = 0; declareWar(__S, 1)`); ok(D.run(`__S.rivals[0].rel < 0`), "declaring war sours a neighbour's attitude");
    D.run(`makePeace(__S, 1); __S.truce = {}; __S.rivals[0].rel = 0`); const r0 = D.run(`__S.rivals[0].rel`);
    D.run(`for (let i = 0; i < 200; i++) { __S.time += 5; diplomacyStep(__S, 5); }`); ok(D.run(`__S.rivals[0].rel`) < r0, "shared borders cool an attitude over time");
    // the seam
    D.run(`Settlement.policy = { war: { declare: () => true } }; setAiLevel(__S, ${lv("Sharp")}); __S.truce = {}; __S.time = 12000; __S.pools = { soldiers: { n: 0, q: [], trips: [] } }`);
    ok(D.run(`(() => { for (let i = 0; i < 400 && !atWar(__S, 1); i++) { __S.time += 5; diplomacyStep(__S, 5); } return atWar(__S, 1); })()`), "a policy assigned to Settlement.policy.war replaces the default decision (the others stay)");
    D.run(`Settlement.policy = undefined`);

    // --- a neighbour's army is its policy's decision
    const P = await make(root); await P.newGame(26, "relaxed");
    P.run(`addRival(__S); setAiLevel(__S, aiLevels().findIndex(l => l.name === "Sharp")); __S.tech.militia_drill = true; checkUnlocks(__S, true); __S.time = 5000;`);
    const share = o => P.run(`warPolicy().armyShare(${JSON.stringify(o)})`);
    const base = { aggro: 0, contact: 0, atWar: 0, yourForce: 0, myForce: 10 };
    ok(share(base) === 0, "a peaceful, unaggressive neighbour keeps no army");
    ok(share({ ...base, aggro: 2 }) > share({ ...base, aggro: 1 }) && share({ ...base, aggro: 1 }) > 0, "an aggressive one keeps some, more the more aggressive it is");
    ok(share({ ...base, contact: 1 }) > share(base) && share({ ...base, atWar: 1 }) > share({ ...base, contact: 1 }), "a border raises it, and war raises it more");
    ok(share({ ...base, atWar: 1, yourForce: 99 }) > share({ ...base, atWar: 1 }), "being outnumbered raises it again");
    ok(share({ ...base, aggro: 2, contact: 1, atWar: 1, yourForce: 99 }) <= 0.25, "but never past a quarter of its people");
    // its automation drafts the army from its workers (no idle settlers needed) up to that share
    for (let i = 0; i < 1200; i++) P.tick(1, true); // a neighbour that has been living its own life for twenty minutes
    P.run(`(() => { const rv = __S.rivals[0].st; rv.tech.militia_drill = true; checkUnlocks(rv, true); rv.bld.barracks = 10; Object.keys(rv.res).forEach(r => rv.res[r] = Math.max(rv.res[r], 5e4)); __S.bld.barracks = 1; __S.pools = undefined; declareWar(__S, 1); globalThis.__pop0 = rv.pop; })()`);
    ok(P.run(`atWar(__S, 1) && poolPeek(__S.rivals[0].st, "soldiers").n === 0`), "set up: at war, and the neighbour has no army");
    for (let i = 0; i < 600; i++) P.tick(1, true);
    const rs = JSON.parse(P.run(`JSON.stringify([poolPeek(__S.rivals[0].st, "soldiers").n + poolPeek(__S.rivals[0].st, "soldiers").q.length, __S.rivals[0].st.pop, sum(__S.rivals[0].st.jobs), crewOut(__S.rivals[0].st), __pop0])`));
    ok(rs[0] >= 3 && rs[3] === rs[0] && rs[2] <= rs[1], `at war a neighbour raises an army (${rs[0]} soldiers in ten minutes), drafted from its workers, and its jobs follow its population down`);
    P.run(`__S.war = {}`); ok(P.run(`armyShare(__S, { soldiersPerPop: 0.08 }) === 0.08 && autoOrder(__S)[0] !== "military"`), "yours is the plain setting in peace");
    P.run(`__S.war = { 1: {} }; __S.autoOrder = [];`); ok(P.run(`armyShare(__S, { soldiersPerPop: 0.08, warShare: 0.15 }) === 0.15 && autoOrder(__S)[0] === "military"`), "at war your automation keeps a bigger army and raises it first");
    P.run(`__S.autoOrder = ["research"]`); ok(P.run(`autoOrder(__S)[0] === "research"`), "unless you have set your own order");
    P.run(`__S.war = {}; __S.autoOrder = []`);
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
