// A built road has its tile to itself: nothing is placed on it, and it is not paved under a building.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`terrainAt = () => "plain"; (() => { const c = __S.center; __S.own = {}; for (let dx = 0; dx <= 4; dx++) for (let dy = 0; dy <= 1; dy++) __S.own[K(c.x + dx, c.y + dy)] = { x: c.x + dx, y: c.y + dy, b: null }; __S.own[K(c.x, c.y)].b = "center"; __S.own[K(c.x + 2, c.y)].b = "hut"; rebuildWorld(__S); Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); })()`);
    ok(A.run(`buildRoad(__S, __S.center.x + 4, __S.center.y)`), "a road can be built");
    ok(A.run(`Object.values(__S.own).some(t => t.r) && !Object.values(__S.own).some(t => t.r && t.b)`), "and goes round the building, not under it");
    ok(A.run(`freeTiles(__S) === Object.values(__S.own).filter(t => !t.b && !t.r).length`), "road tiles are not free land");
    process.exit(fails ? 1 : 0);
})();
