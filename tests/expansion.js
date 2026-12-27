// Expansion level: how readily automation claims land (automation.expansion in gamedata.json). The default level must be exactly the old behaviour,
// and higher levels must hold more land after the same half hour of play. Single runs are noisy (land competes with everything else for wood and stone),
// so the levels are compared on totals over several seeds.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const SEEDS = [26, 27, 29];
async function play(seed, level, secs = 1800) { // a Relaxed game with automation on (30 game minutes unless told otherwise); returns tiles held and the saved state (minus the level itself)
    const A = await make(root); await A.newGame(seed, "relaxed");
    if (level !== undefined) A.run(`__S.autoExpand = ${level}`);
    A.tick(secs, true);
    return { held: A.run("owned(__S).length"), json: A.run("(() => { const s = JSON.parse(JSON.stringify(__S)); delete s.autoExpand; return JSON.stringify(s); })()") };
}
(async () => {
    const A = await make(root), names = JSON.parse(A.run("JSON.stringify(G.automation.expansion.levels.map(l => l.name))")), def = A.run("G.automation.expansion.default");
    ok(names.length >= 3, `there are ${names.length} expansion levels: ${names.join(", ")}`);
    const base = await play(SEEDS[0], undefined, 600), same = await play(SEEDS[0], def, 600);
    ok(base.json === same.json, `leaving the level unset plays exactly like the default level (${names[def]})`);
    const total = []; for (let i = 0; i < names.length; i++) { let t = 0; for (const s of SEEDS) t += (await play(s, i)).held; total.push(t); }
    ok(total.every((h, i) => i === 0 || h >= total[i - 1] * 0.95), `total tiles held over ${SEEDS.length} seeds never fall (beyond 5% noise: the top levels meet the same wood and stone limit) as the level rises (${names.map((n, i) => n + " " + total[i]).join(", ")})`);
    ok(total[def] > total[0], `the default level holds more land than the lowest (${total[def]} vs ${total[0]})`);
    const B = await make(root), hiL = names.length - 1, relaxed = `...GP.newGame.presets.find(p => p.id === "relaxed").values`;
    B.run(`__S = startNew(26, null, { ${relaxed}, expand: ${hiL} })`);
    ok(B.run(`__S.autoExpand === ${hiL}`), `the New Game option starts a game at the chosen level (${names[hiL]})`);
    B.run(`__S = startNew(26, null, { ${relaxed}, expand: ${def} })`);
    ok(B.run("__S.autoExpand === undefined"), "choosing the default level stores nothing");
    B.run(`__S = startNew(26, null, { ${relaxed} })`);
    ok(B.run("__S.autoExpand === undefined"), "leaving the option alone stores nothing either");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
