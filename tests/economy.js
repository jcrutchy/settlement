// Economy rules: surplus-only traders, full products stop processing, and AI neighbours keeping their frontier open.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed"); A.tick(600, true);
    const r = JSON.parse(A.run(`JSON.stringify((() => {
        const S = __S; S.bld.market = Math.max(1, S.bld.market || 0); S.unlocked["job:clay_trader"] = true;
        const floor = surplusFloor(S).wood || 0;
        S.jobs.clay_trader = 4; S.res.wood = floor * 0.5; const low = flows(S, 1).R.wood.c;       // wood below the floor: the trader must not touch it
        S.res.wood = floor + 50; const high = flows(S, 1).R.wood.c;                              // surplus above it: the trader may use it
        S.jobs.clay_trader = 0;
        S.jobs.sawyer = 3; S.res.planks = capOf(S, "planks"); S.res.wood = 200; const full = flows(S, 1).R.wood.c; // planks full: sawyers stop
        S.res.planks = 0; const open = flows(S, 1).R.wood.c;
        return { floor, low, high, full, open };
    })())`));
    ok(r.floor > 0, `the trader floor for wood is ${Math.round(r.floor)}`);
    ok(r.low < 0.5 * 4 * 3 && r.low < r.high, `trader leaves wood alone below the floor (uses ${r.low.toFixed(2)}/s, then ${r.high.toFixed(2)}/s with surplus)`);
    ok(r.full < r.open, `sawyers stop consuming wood when planks are full (${r.full.toFixed(2)} vs ${r.open.toFixed(2)}/s)`);
    // neighbours keep a frontier open for a game hour
    const B = await make(root); await B.newGame(303, "neighbours"); let min = 1e9;
    for (let t = 1; t <= 3600; t++) { B.tick(1, true); if (t > 900 && t % 120 === 0) min = Math.min(min, ...JSON.parse(B.run(`JSON.stringify(__S.rivals.map(r => frontier(r.st).length))`))); }
    ok(min >= 4, `neighbours never lose nearly all their frontier (lowest ${min} claimable tiles after the first 15 min)`);
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
