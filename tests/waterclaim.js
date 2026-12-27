// Claiming water on foot is limited (land.water in the data): a few tiles in a row, more with Seafaring, so a settlement cannot bridge an ocean tile by tile.
// A synthetic coast: land at x <= 100, water from 101 to 120, land again from 121, and a narrow strait at y = 80 (water only at 101-102).
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`terrainAt = (x, y) => (y === 80 ? (x >= 101 && x <= 102 ? "ocean" : "plain") : (x >= 101 && x <= 120 ? "ocean" : "plain"))`);
    A.run(`__S.own = {}; __S.own[K(100, 50)] = { x: 100, y: 50 }; __S.own[K(100, 80)] = { x: 100, y: 80 }; rebuildWorld(__S)`);
    const can = (x, y) => A.run(`claimable(__S, ${x}, ${y})`), take = (x, y) => A.run(`__S.own[K(${x}, ${y})] = { x: ${x}, y: ${y} }; rebuildWorld(__S)`);
    ok(A.run("waterMax(__S) === 2"), "without Seafaring you can claim 2 water tiles in a row");
    ok(can(101, 50) && (take(101, 50), can(102, 50)) && (take(102, 50), !can(103, 50)), "the first two water tiles out from the shore can be claimed, the third cannot");
    ok(can(100, 51), "land is not limited");
    A.run("__S.tech.seafaring = true"); ok(A.run("waterMax(__S) === 4") && can(103, 50) && (take(103, 50), can(104, 50)) && (take(104, 50), !can(105, 50)), "with Seafaring the limit is 4");
    ok(A.run("waterSpan(__S, 105, 50, 10) === 5 && waterSpan(__S, 101, 50, 10) === 1"), "waterSpan counts the water tiles in the chain");
    A.run("delete __S.tech.seafaring");
    ok(can(101, 80) && (take(101, 80), can(102, 80)) && (take(102, 80), can(103, 80)), "a strait of 2 water tiles can be crossed: the land beyond it is claimable");
    A.run(`__S.own[K(103, 80)] = undefined; delete __S.own[K(103, 80)]; rebuildWorld(__S)`);
    ok(A.run("(() => { const t = [[100, 50], [101, 50], [102, 50], [100, 80], [101, 80], [102, 80]]; return t.every(([x, y]) => !!__S.own[K(x, y)]); })()") && !can(103, 50), "owning more land elsewhere does not lift the limit for the ocean");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
