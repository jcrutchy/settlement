// Towns: the Town Hall is a second town (a hauling depot with housing), allowed only 12+ tiles from every other town, and left to the player (automation never builds it).
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`terrainAt = (x, y) => "plain"`); // flat land: only distances matter here
    A.run(`(() => { const c = __S.center; __S.own = {}; for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) __S.own[K(c.x + dx, c.y + dy)] = { x: c.x + dx, y: c.y + dy, b: null }; __S.own[K(c.x, c.y)].b = "center"; rebuildWorld(__S); })()`);
    A.run(`__S.tech.navigation = true; checkUnlocks(__S, true); Object.keys(__S.res).forEach(r => __S.res[r] = 1e6)`);
    const th = "bOf('townhall')";
    ok(A.run(`${th}.town === true && ${th}.spacing === 12 && ${th}.auto === false && isDepot('townhall')`), "the Town Hall is a town and a depot, with a spacing, and is kept from automation");
    ok(A.run(`__S.unlocked['bld:townhall'] === true`) && A.run(`canPlace(__S, ${th}) === false && build(__S, 'townhall') === null`), "with only home land (all within 12 tiles of the centre) it cannot be placed");
    A.run(`(() => { const c = __S.center; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) __S.own[K(c.x + 20 + dx, c.y + dy)] = { x: c.x + 20 + dx, y: c.y + dy, b: null }; rebuildWorld(__S); })()`);
    ok(A.run(`canPlace(__S, ${th})`), "a colony 20 tiles away can have one");
    const h0 = A.run("housing(__S)"), cap0 = A.run("capOf(__S, 'wood')");
    const t = JSON.parse(A.run("JSON.stringify(build(__S, 'townhall'))"));
    ok(t && t.x >= A.run("__S.center.x + 19") && A.run("__S.bld.townhall === 1"), "it goes in the colony, not at home");
    ok(A.run("towns(__S).length === 2") && A.run(`townDist(towns(__S), { x: ${t.x}, y: ${t.y} }) === 0 && townDist(towns(__S), { x: __S.center.x, y: __S.center.y }) === 0`), "the settlement now has two towns");
    ok(A.run("housing(__S)") === h0 + 8 && A.run("capOf(__S, 'wood')") > cap0, "which houses 8 more and stores more");
    ok(A.run(`canPlace(__S, ${th}) === false`), "no second hall fits next to the first (the other colony tiles are within 12 of it)");
    A.run(`(() => { const c = __S.center; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) __S.own[K(c.x - 30 + dx, c.y + dy)] = { x: c.x - 30 + dx, y: c.y + dy, b: null }; rebuildWorld(__S); })()`);
    ok(A.run(`canPlace(__S, ${th})`), "but a third region, 30 tiles the other way, can");
    // hauling and growth: a deposit tile by the colony is hauled to the colony's hall, and claims lean towards the nearest town
    ok(A.run(`(() => { const p = { x: ${t.x} + 2, y: ${t.y} }; return dist(p, __S.center) > 12 && townDist(towns(__S), p) === 2; })()`), "distance to the nearest town is what the colony's land is measured by");
    A.run(`__S.bld.townhall = 1; Object.keys(__S.own).forEach(k => { if (__S.own[k].b === "townhall") __S.own[k].b = null; }); const q = Object.values(__S.own).find(o => o.x === ${t.x} && o.y === ${t.y}); q.b = "townhall"; rebuildWorld(__S)`);
    A.run(`__S.auto = { claim: true, build: true, housing: true, storage: true }; Object.keys(__S.res).forEach(r => __S.res[r] = capOf(__S, r)); __S.bld.townhall = 0; Object.values(__S.own).forEach(o => { if (o.b === "townhall") o.b = null; })`);
    A.tick(600, true); ok(A.run("Object.values(__S.bld).reduce((a, n) => a + n, 0) > 0") && A.run("__S.bld.townhall === 0 && !Object.values(__S.own).some(o => o.b === 'townhall')"), "automation, which does build other things with everything affordable, never builds a Town Hall");

    // --- colony towns: hauling home needs boats; a landing can found a town ---
    const B = await make(root); await B.newGame(26, "relaxed");
    B.run(`(() => { const c = __S.center, cx = c.x, cy = c.y; globalThis.__c = { x: cx, y: cy };
        terrainAt = (x, y) => (x <= cx + 2 ? "plain" : x <= cx + 15 ? (x === cx + 9 && y === cy + 1 ? "plain" : "ocean") : x >= cx + 16 && x <= cx + 18 ? "forest" : "ocean"); // home, a strait of sea with a one-tile island 9 tiles out (10 tiles away by the taxicab distance the game uses), a forested shore 16 tiles out
        __S.own = {}; for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) __S.own[K(cx + dx, cy + dy)] = { x: cx + dx, y: cy + dy, b: null };
        __S.own[K(cx, cy)].b = "center"; __S.own[K(cx + 2, cy)].b = "harbour"; __S.bld.harbour = 1; rebuildWorld(__S); })()`);
    B.run(`Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); __S.pools = { boats: { n: 2, q: [], trips: [] } }; RUN(__S).sea = null`);
    const sea = (x, y, town) => JSON.parse(B.run(`JSON.stringify(seaTarget(__S, __c.x + ${x}, __c.y + ${y}, ${!!town}))`));
    ok(sea(16, 0) && !sea(16, 0, true), "before Navigation a shore can be settled by sea but no town founded there");
    B.run("__S.tech.navigation = true; checkUnlocks(__S, true)");
    const plain = sea(16, 0), found = sea(16, 0, true);
    ok(found && found.town && Object.keys(plain.cost).every(k => found.cost[k] >= plain.cost[k]) && found.cost.wood > plain.cost.wood && found.cost.planks > 0, "with Navigation a town can be founded: the price is the settling price plus the Town Hall's");
    ok(sea(9, 1) && !sea(9, 1, true), "an island 10 tiles from the capital can be settled but not founded as a town (under 12 tiles)");
    ok(B.run("expedition(__S, __c.x + 16, __c.y, true)") === true && B.run("__S.pools.boats.trips[0].town === true"), "the boat sails to found a town");
    B.run("__S.time = __S.pools.boats.trips[0].land; Settlement.emit('tick', __S, 1, false)");
    ok(B.run("__S.own[K(__c.x + 16, __c.y)].b === 'townhall' && __S.bld.townhall === 1 && towns(__S).length === 2"), "on landing the tile is a Town Hall: the settlement has a second town");
    ok(B.run("isDepot(__S.own[K(__c.x + 16, __c.y)].b) && housing(__S) >= 8"), "which is a depot and houses people");
    // goods from the colony's forest reach home only as fast as the transport boats allow
    B.run(`for (let dx = 0; dx <= 2; dx++) for (let dy = -1; dy <= 1; dy++) { const x = __c.x + 16 + dx, y = __c.y + dy; if (!__S.own[K(x, y)]) __S.own[K(x, y)] = { x, y, b: null }; } rebuildWorld(__S); RUN(__S).hc = null`);
    const eff = () => B.run("(RUN(__S).hc = null, haul(__S, 'forest').eff)");
    B.run("__S.pools.transports = { n: 4, q: [], trips: [] }; __S.bld.harbour = 0; __S.bld.deepport = 1"); const full = eff(); // boats to spare: nothing is held back, only the distance to the hall counts
    ok(full > 0.5 && full <= 1 && B.run("colonyLink(__S) === 1"), `with boats to spare the colony's forest is hauled at the plain distance efficiency (${full.toFixed(3)})`);
    B.run("__S.pools.transports.n = 0"); ok(Math.abs(eff() / full - 0.2) < 1e-9 && B.run("colonyLink(__S)") === 0.2, "with no transport boats only a trickle (20%) of it gets home");
    B.run("__S.pools.transports.n = 1"); ok(Math.abs(eff() / full - 0.6) < 1e-9 && B.run("poolInfo(__S, 'transports').busy === 1 && poolInfo(__S, 'transports').free === 0"), "one boat takes it to 60%, and is busy carrying");
    B.run("__S.pools.transports.n = 2"); ok(Math.abs(eff() / full - 1) < 1e-9, "two boats (the most a colony can use) take it to 100%");
    B.run("__S.pools.transports.n = 4; __S.bld.deepport = 2"); ok(Math.abs(eff() / full - 1) < 1e-9 && B.run("poolInfo(__S, 'transports').free === 2 && poolInfo(__S, 'transports').busy === 2"), "with berths for more boats than that, the extra ones sit free"); B.run("__S.bld.deepport = 1");
    B.run("__S.pools.transports.n = 0; __S.bld.deepport = 0"); ok(Math.abs(eff() / full - 0.2) < 1e-9, "and a unit with no berth carries nothing");
    B.run("__S.own[K(__c.x + 16, __c.y)].b = null; __S.bld.townhall = 0; RUN(__S).hc = null"); ok(B.run("colonyLink(__S) === 1 && towns(__S).length === 1"), "without a colony town there is no link to worry about");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
