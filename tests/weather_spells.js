// Droughts and wet seasons: timing, and that only your own food feels them.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "greatworks.js", "pressures.js"], { ui: false });
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed"); A.tick(60, true);
    const bad = A.run(`(() => { const bad = []; __S.pressure = 2; if (spell(0)) bad.push("early"); if (!spell(900) || spell(900).now) bad.push("warning"); if (!spell(1000).now) bad.push("start");
        __S.time = 1000; const k = spell(1000).kind, f = spellFood(__S); if (k === "drought" ? !(f <= 1 && f >= 0.7) : f !== 1.15) bad.push("food " + f);
        __S.pressure = 0; if (spellFood(__S) !== 1) bad.push("harmless"); return bad.join(", "); })()`);
    console.log(bad ? "FAIL " + bad : "PASS droughts and wet seasons"); process.exit(bad ? 1 : 0);
})();
