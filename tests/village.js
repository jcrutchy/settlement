// Automation claims out to distant deposits, founds a town there and lays a road home.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`(() => { const c = __S.center; terrainAt = (x, y) => x >= c.x + 14 && x <= c.x + 17 && Math.abs(y - c.y) <= 2 ? "forest" : "plain"; __S.dep.wood && (__S.dep.wood.cap = 0); rebuildWorld(__S); __S.tech.navigation = true; checkUnlocks(__S, true); __S.pop = 100; })()`);
    const step = `(() => { Object.keys(__S.res).forEach(r => __S.res[r] = 1e9); return villageStep(__S, {}, {}); })()`;
    for (let i = 0; i < 80; i++) if (!A.run(step) && !A.run("__S.village")) break;
    ok(A.run("towns(__S).length >= 2"), "a village is founded on land");
    ok(A.run("towns(__S).slice(1).every(t => dist(t, __S.center) >= 12)"), "well away from the capital");
    ok(A.run("Object.values(__S.own).filter(t => t.r).length >= 8 && !Object.values(__S.own).some(t => t.r && t.b)"), "with a road home that runs under no building");
    ok(A.run("overseasTowns(__S).length === 0 && colonyLink(__S) === 1"), "a land village needs no boats");
    const road = A.run("townLinks(__S)[1]"); A.run("Object.values(__S.own).forEach(t => { delete t.r; }); __S.rev++");
    const bare = A.run("townLinks(__S)[1]"); ok(road > bare && bare >= 0.4 && road <= 1, `its carts deliver more by road (${bare.toFixed(2)} to ${road.toFixed(2)})`);
    process.exit(fails ? 1 : 0);
})();
