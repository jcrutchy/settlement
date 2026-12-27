// Military pools (soldiers, warships), their berths and strength, and automation for all the new things: military, transports, town founding, and the AI's use of them.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`__S.pools = undefined; __S.bld = {}; Object.keys(__S.res).forEach(r => __S.res[r] = 1e6)`);
    ok(A.run(`['soldiers','warships'].every(id => poolDef(id).role === 'war' && poolDef(id).supply.type === 'built') && poolDef('soldiers').domain === 'land' && poolDef('warships').domain === 'sea'`), "soldiers and warships are fleet pools with the role war");
    ok(A.run(`bOf('barracks').effects.some(e => e.type === 'berths' && e.pool === 'soldiers' && e.value === 10) && bOf('navalyard').effects.some(e => e.type === 'berths' && e.pool === 'warships')`), "Barracks berth soldiers, the Naval Yard berths warships");
    A.run(`__S.tech.militia_drill = true; checkUnlocks(__S, true)`);
    ok(A.run(`__S.unlocked['bld:barracks'] === true && !__S.unlocked['bld:navalyard']`), "Barracks come with militia drill; the Naval Yard also needs Navigation");
    A.run(`__S.tech.navigation = true; checkUnlocks(__S, true)`); ok(A.run(`__S.unlocked['bld:navalyard'] === true`), "which unlocks it");
    ok(A.run(`buildUnit(__S, 'soldiers') === false`), "no soldier without a berth");
    A.run(`__S.bld.barracks = 1`); ok(A.run(`berths(__S, 'soldiers') === 10 && buildUnit(__S, 'soldiers') === true`), "with Barracks a soldier can be built");
    A.run(`__S.time = __S.pools.soldiers.q[0]; Settlement.emit('tick', __S, 1, false); buildUnit(__S, 'soldiers'); __S.time = __S.pools.soldiers.q[0]; Settlement.emit('tick', __S, 1, false)`);
    ok(A.run(`poolPeek(__S, 'soldiers').n === 2 && militaryPower(__S, 'land') === 2 && militaryPower(__S, 'sea') === 0 && militaryPower(__S) === 2`), "soldiers join and count 1 each towards land strength");
    A.run(`__S.bld.navalyard = 1; __S.pools.warships = { n: 2, q: [], trips: [] }`); ok(A.run(`militaryPower(__S, 'sea') === 16 && militaryPower(__S) === 18 && poolInfo(__S, 'warships').free === 2`), "warships count 8 each towards sea strength, and the total is both");
    A.run(`__S.bld.navalyard = 0`); ok(A.run(`militaryPower(__S, 'sea') === 0 && poolPeek(__S, 'warships').n === 2`), "ships with no berth exist but add no strength");
    A.run(`__S.bld.navalyard = 1`);

    // --- automation: a standing army and fleet in proportion, only when asked for
    const B = await make(root); await B.newGame(26, "relaxed");
    B.run(`(() => { const c = __S.center, cx = c.x, cy = c.y; globalThis.__c = { x: cx, y: cy };
        terrainAt = (x, y) => (x <= cx + 2 ? "plain" : x <= cx + 15 ? "ocean" : x >= cx + 16 && x <= cx + 18 ? "forest" : "ocean");
        __S.own = {}; for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) __S.own[K(cx + dx, cy + dy)] = { x: cx + dx, y: cy + dy, b: null };
        __S.own[K(cx, cy)].b = "center"; __S.own[K(cx + 2, cy)].b = "harbour"; __S.bld.harbour = 1; rebuildWorld(__S); })()`);
    B.run(`__S.tech.militia_drill = true; __S.tech.navigation = true; __S.tech.seafaring = true; checkUnlocks(__S, true); Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); __S.pop = 100; __S.auto = {}`);
    const step = n => { for (let i = 0; i < n; i++) B.run("__S.time += 4; runAuto(__S, true); Settlement.emit('tick', __S, 4, false)"); };
    step(40); ok(B.run("!__S.bld.barracks && !__S.bld.navalyard && !(__S.pools && __S.pools.soldiers)"), "with the military switch off, automation builds no barracks, yard or units");
    B.run("__S.auto = { military: true }"); step(120);
    const soldiers = B.run("poolPeek(__S, 'soldiers').n + poolPeek(__S, 'soldiers').q.length");
    ok(B.run("__S.bld.barracks >= 1") && soldiers === 8, `with it on, automation builds Barracks and soldiers up to 8 per 100 people (${soldiers})`);
    ok(B.run("__S.bld.navalyard >= 1") && B.run("poolPeek(__S, 'warships').n + poolPeek(__S, 'warships').q.length") === 1, "and, with a port, a Naval Yard and one warship");
    ok(B.run("militaryPower(__S, 'land') + militaryPower(__S, 'sea') > 0"), "so the settlement has strength");

    // --- automation: transports for colony towns, and founding a town
    const C = await make(root); await C.newGame(26, "relaxed");
    C.run(`(() => { const c = __S.center, cx = c.x, cy = c.y; globalThis.__c = { x: cx, y: cy };
        terrainAt = (x, y) => (x <= cx + 2 ? "plain" : x <= cx + 15 ? "ocean" : x >= cx + 16 && x <= cx + 18 ? "forest" : "ocean");
        __S.own = {}; for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) __S.own[K(cx + dx, cy + dy)] = { x: cx + dx, y: cy + dy, b: null };
        __S.own[K(cx, cy)].b = "center"; __S.own[K(cx + 2, cy)].b = "harbour"; __S.bld.harbour = 1; rebuildWorld(__S); })()`);
    C.run(`__S.tech.navigation = true; __S.tech.seafaring = true; checkUnlocks(__S, true); Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); __S.pop = 100; __S.autoExpand = 2; __S.auto = { sea: true }; __S.pools = { boats: { n: 2, q: [], trips: [] } }`);
    const stepC = n => { for (let i = 0; i < n; i++) C.run("__S.time += 4; runAuto(__S, true); Settlement.emit('tick', __S, 4, false)"); };
    const cp = JSON.parse(C.run("JSON.stringify(townPlan(__S))"));
    ok(cp && cp.town && cp.x >= C.run("__c.x + 16"), "with Navigation, enough people and a shore in reach, the automation picks a town site");
    stepC(8); ok(C.run("poolPeek(__S, 'boats').trips.some(t => t.town === true)"), "and sends a boat to found the town there");
    C.run("__S.time = __S.pools.boats.trips[0].land; Settlement.emit('tick', __S, 1, false)"); ok(C.run("towns(__S).length === 2"), "which lands: the settlement has a colony town");
    stepC(12);
    const tq = C.run("poolPeek(__S, 'transports').n + poolPeek(__S, 'transports').q.length");
    ok(tq === 1 && C.run("colonyLink(__S) < 1"), "with only 1 transport berth it builds one transport boat for the colony");
    ok(C.run("(() => { const b = berthBuilding(__S, 'transports'); return !!b && b.effects.some(e => e.type === 'berths' && e.pool === 'transports'); })()") || C.run("berthBuilding(__S, 'transports') === null"), "and looks for a building with more transport berths when there are none free");
    ok(C.run("townPlan(__S) !== null") && C.run("(G.automation.towns.max = 1, townPlan(__S) === null)"), "another site is still on offer under the limit, and none once automation.towns.max is reached");

    // --- units are people: crew from idle settlers, upkeep, readiness, disbanding
    const U = await make(root); await U.newGame(26, "relaxed");
    U.run(`__S.pools = undefined; __S.bld = { barracks: 1, navalyard: 1 }; Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); __S.pop = 20; __S.jobs = {}`);
    ok(U.run(`poolDef('soldiers').supply.crew === 1 && poolDef('warships').supply.crew === 8 && poolDef('soldiers').upkeep.food > 0`), "soldiers and warships have a crew and an upkeep in the data");
    ok(U.run(`buildUnit(__S, 'soldiers') === true && __S.pop === 19 && getIdle(__S) === 19`), "a soldier is recruited from the idle settlers: the settler leaves the population");
    U.run(`__S.jobs.farm = 19`); // everyone has a job: nobody is idle
    ok(U.run(`getIdle(__S) === 0 && buildUnit(__S, 'soldiers') === false && __S.pop === 19`), "with no idle settlers no unit can be built, and nothing is spent");
    U.run(`__S.jobs = {}; __S.pop = 7`); ok(U.run(`buildUnit(__S, 'warships') === false`), "a warship needs 8 idle settlers as crew");
    U.run(`__S.pop = 30; __S.time += 1000; Settlement.emit('tick', __S, 1, false)`);
    ok(U.run(`buildUnit(__S, 'warships') === true && __S.pop === 22 && crewOut(__S) === 9`), "a warship takes 8; crewOut counts every settler now serving");
    U.run(`__S.time += 1000; Settlement.emit('tick', __S, 1, false)`);
    const eat0 = U.run(`flows(__S, 1).R.food.c`); U.run(`__S.pools.soldiers.n = 11`); const eat1 = U.run(`flows(__S, 1).R.food.c`);
    ok(Math.abs((eat1 - eat0) - 10 * U.run(`poolDef('soldiers').upkeep.food`)) < 1e-6, "soldiers eat: ten more soldiers raise food consumption by ten times their upkeep");
    ok(U.run(`readiness(__S, 'soldiers') === 1 && militaryPower(__S, 'land') === 10`), "fed soldiers are fully ready (berths cap strength at 10)");
    U.run(`__S.res.food = 2`); ok(U.run(`readiness(__S, 'soldiers') < 0.5 && militaryPower(__S, 'land') < 5`), "unfed soldiers are not ready, so their strength falls");
    U.run(`__S.res.food = 0`); ok(U.run(`militaryPower(__S, 'land') === 0`), "with no food they add no strength at all");
    U.run(`__S.res.food = 1e6; __S.pop = 5`); const popB = U.run("__S.pop");
    ok(U.run(`disbandUnit(__S, 'soldiers') === true && __S.pop === ${popB} + 1 && poolPeek(__S, 'soldiers').n === 10`), "disbanding sends the crew back to the settlers");
    ok(U.run(`disbandUnit(__S, 'boats') === false`), "a pool without a crew cannot be disbanded");

    // --- the AI uses all of it at the right skill levels
    const D = await make(root); await D.newGame(26, "relaxed");
    D.run("addRival(__S)"); const lv = n => D.run(`aiLevels().findIndex(l => l.name === ${JSON.stringify(n)})`);
    D.run(`setAiLevel(__S, ${lv("Easy")})`); ok(D.run("__S.rivals[0].st.auto.sea === false && __S.rivals[0].st.auto.military === false"), "an Easy neighbour uses neither the sea nor an army");
    D.run(`setAiLevel(__S, ${lv("Normal")})`); ok(D.run("__S.rivals[0].st.auto.sea === true && __S.rivals[0].st.auto.military === false"), "a Normal neighbour colonises by sea but keeps no army");
    D.run(`setAiLevel(__S, ${lv("Sharp")})`); ok(D.run("__S.rivals[0].st.auto.sea === true && __S.rivals[0].st.auto.military === true"), "a Sharp neighbour does both");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
