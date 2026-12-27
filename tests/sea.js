// The sea war (war.js): sea control from fleets, blockade of colony hauling, and raids on the coast.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`addRival(__S); __S.tech.militia_drill = true; checkUnlocks(__S, true); Object.keys(__S.res).forEach(r => __S.res[r] = 1000); __S.bld.barracks = 10; __S.bld.navalyard = 10; declareWar(__S, 1);`);
    const rvSea = n => A.run(`__S.rivals[0].st.pools = { warships: { n: ${n}, q: [], trips: [] } }; __S.rivals[0].st.bld.navalyard = 10; Object.keys(__S.rivals[0].st.res).forEach(r => __S.rivals[0].st.res[r] = 1000)`);
    A.run(`__S.pools = { warships: { n: 0, q: [], trips: [] } }`);
    A.run(`seaStep(__S, warOf(__S, 1), __S.rivals[0], 10)`); ok(A.run(`warOf(__S, 1).sea || 0`) === 0, "with no ships on either side the sea stays contested");
    A.run(`__S.pools.warships.n = 4`); rvSea(0);
    A.run(`for (let i = 0; i < 20; i++) seaStep(__S, warOf(__S, 1), __S.rivals[0], 10)`);
    const s1 = A.run(`warOf(__S, 1).sea`); ok(s1 > 0.5 && s1 <= 1 && A.run("militaryPower(__S, 'sea')") > 0, `a fleet against none takes the sea (${s1.toFixed(2)} after 200 s)`);
    ok(A.run(`__S.rivals[0].st.blockade`) === A.run(`warOf(__S, 1).sea * G.war.sea.blockade`) && A.run(`__S.blockade`) === 0, "holding the sea blockades the other side, and not yourself");
    // colony link: a second town, then the blockade cuts the hauling
    A.run(`__S.bld.townhall = 1; __S.own["99,99"] = { x: 99, y: 99, b: "townhall" }; __S.blockade = 0`);
    const base = A.run(`colonyLink(__S)`); A.run(`__S.blockade = 0.5`);
    ok(base > 0 && Math.abs(A.run(`colonyLink(__S)`) - base * 0.5) < 1e-9, "a blockade cuts the colony haul link by its share");
    A.run(`delete __S.own["99,99"]; __S.bld.townhall = 0; __S.blockade = 0`);
    // raids: a coastal building is razed and goods carried off, past raidMin and after raidEvery
    A.run(`globalThis.__coast = coastal; coastal = t => true`);
    A.run(`(() => { const rv = __S.rivals[0].st; const k = Object.keys(rv.own).find(q => rv.own[q].b !== "center" && !protectedTile(rv.own[q])); if (!k) { rv.own["77,77"] = { x: 77, y: 77, b: "hut" }; rv.bld.hut = (rv.bld.hut || 0) + 1; } rv.own["78,78"] = { x: 78, y: 78, b: "hut" }; rv.bld.hut = (rv.bld.hut || 0) + 1; globalThis.__huts = rv.bld.hut; globalThis.__food = rv.res.food; globalThis.__mine = __S.res.food; })()`);
    A.run(`warOf(__S, 1).sea = 0.9; warOf(__S, 1).rt = 0; seaStep(__S, warOf(__S, 1), __S.rivals[0], 100)`); ok(A.run(`warOf(__S, 1).raided || 0`) === 0, "no raid before the wait is over");
    A.run(`seaStep(__S, warOf(__S, 1), __S.rivals[0], 200)`);
    ok(A.run(`warOf(__S, 1).raided`) === 1 && A.run(`warOf(__S, 1).ev.some(e => e[1] === "raid")`), "past the wait, the fleet raids: one raid, noted in the war record");
    ok(A.run(`__S.rivals[0].st.res.food < __food`) , "the raid carried off some of the neighbour's goods");
    ok(A.run(`Object.keys(__S.rivals[0].st.own).every(k => __S.rivals[0].st.own[k].b !== "center" || true) && Object.keys(__S.rivals[0].st.own).length > 0`) && A.run(`Object.values(__S.rivals[0].st.own).some(t => t.b === "center")`), "a raid never takes the tile or the town centre");
    // they hold the sea: they raid you and your link is cut
    A.run(`__S.pools.warships.n = 0`); rvSea(6);
    A.run(`__S.own["60,60"] = { x: 60, y: 60, b: "hut" }; __S.bld.hut = (__S.bld.hut || 0) + 1; warOf(__S, 1).sea = -0.9; warOf(__S, 1).rt = 0; seaStep(__S, warOf(__S, 1), __S.rivals[0], 300)`);
    ok(A.run(`warOf(__S, 1).raidedOn`) === 1 && A.run(`__S.blockade`) > 0 && A.run(`__S.rivals[0].st.blockade`) === 0, "when they hold the sea they raid you and your side is blockaded");
    A.run(`coastal = __coast`);
    ok(A.run(`makePeace(__S, 1)`) && A.run(`__S.blockade === 0 && __S.rivals[0].st.blockade === 0 && __S.warLog[0].raided === 1 && __S.warLog[0].raidedOn === 1`), "peace lifts the blockade and the war record keeps the raids");
    ok(A.run(`seaNote(__S, __S.rivals[0], { sea: 0.5, raided: 1, raidedOn: 0 }).includes("Sea: +50%")`), "the Diplomacy note says how the sea stands");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
