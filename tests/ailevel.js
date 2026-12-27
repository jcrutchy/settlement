// AI skill (ai.levels in gamedata.json): the default level leaves a neighbour exactly as it was, other levels set its expansion, pace, rivalry and
// automations, the setting survives a save and load, and a sharper neighbour ends up holding more land than a duller one.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const SEEDS = [26, 27, 29]; // a single run is noisy (land competes with everything else for wood and stone, and a tie or a swap of two close levels is easy), so levels are compared on totals over several seeds
async function land(level, seed) { // two neighbours at an AI level, 30 game minutes: their total tiles
    const A = await make(root); await A.newGame(seed, "relaxed");
    A.run(`setAiLevel(__S, ${level})`); A.run("addRival(__S); addRival(__S)"); A.tick(1800, true);
    return A.run("__S.rivals.reduce((a, r) => a + Object.keys(r.st.own).length, 0)");
}
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    const names = JSON.parse(A.run("JSON.stringify(aiLevels().map(l => l.name))")), def = A.run("aiDefault()"), hi = names.length - 1, lo = 0;
    ok(names.length >= 3 && def > lo && def < hi, `there are ${names.length} AI levels (${names.join(", ")}), and the default (${names[def]}) is neither the lowest nor the highest`);

    A.run("addRival(__S)");
    ok(A.run("__S.aiLevel === undefined && __S.rivals[0].st.aiP === undefined && __S.rivals[0].st.autoExpand === undefined"), "the default level stores nothing, so a neighbour plays exactly as before");
    ok(A.run("AUTO_ALL.every(k => __S.rivals[0].st.auto[k] === (k !== 'military'))"), "the default level uses every automation but the military (that starts at Sharp)");

    A.run(`setAiLevel(__S, ${hi})`);
    ok(A.run(`__S.aiLevel === ${hi} && __S.rivals[0].st.autoExpand === aiLevels()[${hi}].expand && __S.rivals[0].st.aiP.every === aiLevels()[${hi}].every && __S.rivals[0].st.aiP.contest === aiLevels()[${hi}].contest`), `the top level (${names[hi]}) sets the neighbour's expansion, pace and rivalry`);
    A.run("addRival(__S)");
    ok(A.run("__S.rivals[1].st.autoExpand === __S.rivals[0].st.autoExpand"), "a neighbour added later gets the game's level too");

    A.run(`setAiLevel(__S, ${lo})`);
    ok(A.run(`aiLevels()[${lo}].off.every(k => __S.rivals[0].st.auto[k] === false) && aiLevels()[${lo}].off.length > 0`), `the lowest level (${names[lo]}) switches off ${A.run(`aiLevels()[${lo}].off.join(" and ")`)}`);

    A.run(`setAiLevel(__S, ${hi})`); A.reload();
    ok(A.run(`__S.aiLevel === ${hi} && __S.rivals[0].st.aiP.every === aiLevels()[${hi}].every`), "the AI level survives a save and load");

    A.run(`setAiLevel(__S, ${def})`);
    ok(A.run("__S.aiLevel === undefined && __S.rivals.every(r => r.st.aiP === undefined && r.st.autoExpand === undefined && AUTO_ALL.every(k => r.st.auto[k] === (k !== 'military')))"), "going back to the default level clears everything again");

    A.run(`__S = startNew(26, __S, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, rivals: 2, aiLevel: ${hi} })`);
    ok(A.run(`__S.aiLevel === ${hi} && __S.rivals.length === 2 && __S.rivals.every(r => r.st.autoExpand === aiLevels()[${hi}].expand)`), "the New Game option sets the level of the neighbours it adds");

    const t = {}; for (const i of [lo, def, hi]) { t[i] = 0; for (const sd of SEEDS) t[i] += await land(i, sd); }
    ok(t[lo] < t[def] && t[def] < t[hi], `sharper neighbours hold more land (${names[lo]} ${t[lo]}, ${names[def]} ${t[def]}, ${names[hi]} ${t[hi]} tiles over ${SEEDS.length} seeds)`);
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
