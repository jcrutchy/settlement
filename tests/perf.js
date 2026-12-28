// The caches that keep the game fast must never change an answer: the owned-tile list and the per-tile terrain rule behind canPlace.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(7, "relaxed");
    A.run(`for (const k in __S.auto) __S.auto[k] = true;`); A.tick(900, true);
    ok(A.run(`owned(__S) === owned(__S)`), "owned() gives the same list until the tiles change");
    ok(A.run(`owned(__S).length === Object.keys(__S.own).length && ownedCount(__S) === owned(__S).length`), "and it is the whole set");
    A.run(`__S.own["500,500"] = { x: 500, y: 500, b: null }; ownChanged(__S)`);
    ok(A.run(`owned(__S).some(t => t.x === 500) && ownedCount(__S) === Object.keys(__S.own).length`), "a claimed tile shows up once ownChanged has been called");
    A.run(`delete __S.own["500,500"]; rebuildWorld(__S)`);
    ok(A.run(`!owned(__S).some(t => t.x === 500)`), "rebuildWorld refreshes it, and a lost tile goes");
    A.run(`__S.own = {}; __S.own["1,1"] = { x: 1, y: 1, b: null }`);
    ok(A.run(`owned(__S).length === 1`), "replacing S.own altogether is noticed");
    A.run(`__S = startNew(7, __S, GP.newGame.presets.find(p => p.id === "relaxed").values); for (const k in __S.auto) __S.auto[k] = true;`); A.tick(900, true);
    // canPlace against the plain, uncached rule, for every building, at several moments
    const ref = `G.buildings.every(b => { const tw = b.spacing ? towns(__S) : null; const want = Object.values(__S.own).some(t => isFree(t) && allowed(b, t.x, t.y) && !heldFrom(__S, t, b) && (!tw || spaceOk(b, tw, t))); return canPlace(__S, b) === want; })`;
    ok(A.run(ref), "canPlace agrees with the uncached rule for every building");
    A.tick(900, true); ok(A.run(ref), "and later in the game, after more claims and buildings");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
