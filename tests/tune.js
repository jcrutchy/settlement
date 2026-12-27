// The planners' tuning table (AUTO_TUNE in automation.js): defaults, the order overrides apply in (settlement, then game data, then built-in), and that AI personalities can carry their own.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(3, "relaxed");
    ok(A.run("AT(__S, 'fullAt') === 0.98 && AT(__S, 'trimDiv') === 20 && AT(__S, 'cushion') === 1.1"), "built-in values are the ones the planners always used");
    ok(A.run("Object.keys(AUTO_TUNE).every(k => Number.isFinite(AUTO_TUNE[k]))"), "every setting is a number");
    A.run("G.automation = G.automation || {}; G.automation.tune = { fullAt: 0.9 };");
    ok(A.run("AT(__S, 'fullAt') === 0.9 && AT(__S, 'trimDiv') === 20"), "game data overrides one setting and leaves the rest");
    A.run("__S.tune = { fullAt: 0.5 };");
    ok(A.run("AT(__S, 'fullAt') === 0.5"), "a settlement's own value beats the game data's");
    A.run("delete __S.tune; delete G.automation.tune;");
    ok(A.run("AT(__S, 'fullAt') === 0.98"), "removing the overrides restores the built-in value");
    A.run(`G.ai.personalities[0].tune = { claimContested: 5, bogus: 1 }; __S.rivals.length = 0;`);
    await A.act("addRival");
    ok(A.run("__S.rivals.length === 1 && __S.rivals[0].st.tune && __S.rivals[0].st.tune.claimContested === 5"), "a neighbour's personality can set planner values");
    ok(A.run("__S.rivals[0].st.tune.bogus === undefined && AT(__S.rivals[0].st, 'fullAt') === 0.98"), "unknown names are dropped and the rest stay built-in");
    ok(A.run("AT(__S, 'claimContested') === 1.5"), "the player's settlement is not affected by a neighbour's temperament");
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})();
