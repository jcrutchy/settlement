// The same seed and the same commands at the same game times must give the same game, however unevenly the real timer fires.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const END = 1500;
const SCRIPT = { 0: [["gather", "wood"], ["gather", "wood"]], 5: [["setAuto", "idle", true], ["setAuto", "feed", true]], 200: [["setAuto", "housing", true], ["setAuto", "production", true]], 600: [["setAuto", "claim", true], ["setAuto", "research", true]], 900: [["addRival"]] };
async function play(batches) { // batches: how many ticks each timer firing covers, and how late or early it is
    const A = await make(root); await A.newGame(303, "neighbours");
    const t0 = A.clock.now;
    A.run(`var __log = []; Settlement.on("command", (S, c) => __log.push(c)); __S.lastTick = ${t0};`);
    for (let done = 0, i = 0; done < END; i++) {
        for (const [name, ...args] of SCRIPT[done] || []) A.run(`queueCommand(__S, ${JSON.stringify(name)}, ${JSON.stringify(args)})`);
        const [n, jitter] = batches[i % batches.length];
        const next = Math.min(done + n, ...Object.keys(SCRIPT).map(Number).filter(t => t > done), END);
        A.clock.now = t0 + next * 1000 + jitter; A.run(`advance(__S, ${A.clock.now})`); done = next;
    }
    const state = A.run(`JSON.stringify(__S, (k, v) => k === "lastTick" ? undefined : k === "logs" ? v.map(l => l.replace(/^\\[[^\\]]*\\]/, "")) : v)`);
    return { state, time: A.run("__S.time"), log: A.run("JSON.stringify(__log)") };
}
(async () => {
    const a = await play([[1, 0]]), b = await play([[1, -40], [3, 30], [1, 60], [7, -20], [2, 0]]);
    ok(a.time === END && b.time === END, "both runs end on the same tick");
    ok(a.log === b.log && JSON.parse(a.log).length === 9, "every command ran once, at the same game time");
    ok(a.state === b.state, "the two games are identical");
    let threw = false; const A = await make(root); await A.newGame(1, "relaxed");
    try { A.run(`queueCommand(__S, "constructor", [])`); } catch (e) { threw = true; }
    ok(threw, "a name that is only inherited by ACTIONS is refused");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
