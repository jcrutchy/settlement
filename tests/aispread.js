// AI spread (ai.spreads in gamedata.json): how far from the others a new neighbour settles. The default stores nothing, the spreads scale the distance,
// "scattered" puts neighbours on other continents on a real-world map, and the setting survives a save and load.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root), names = JSON.parse(A.run("JSON.stringify(aiSpreads().map(s => s.name))")), def = A.run("aiSpreadDefault()"), idx = n => names.indexOf(n);
    ok(["Close", "Normal", "Far", "Remote", "Scattered"].every(n => idx(n) >= 0) && names[def] === "Normal", `there are ${names.length} spreads (${names.join(", ")}) and the default is ${names[def]}`);

    const first = async i => { await A.newGame(26, "relaxed"); A.run(`setAiSpread(__S, ${i}); addRival(__S)`); return A.run("Math.max(Math.abs(__S.rivals[0].st.center.x - __S.center.x), Math.abs(__S.rivals[0].st.center.y - __S.center.y))"); };
    const d = {}; for (const n of ["Close", "Normal", "Far", "Remote"]) d[n] = await first(idx(n));
    ok(d.Close <= d.Normal && d.Normal < d.Far && d.Far < d.Remote, `the first neighbour settles further out as the spread widens (${Object.entries(d).map(([n, v]) => n + " " + v).join(", ")} tiles)`);

    await A.newGame(26, "relaxed"); A.run("addRival(__S)");
    ok(A.run("__S.aiSpread === undefined"), "the default spread stores nothing");
    A.run(`setAiSpread(__S, ${idx("Far")})`); A.reload();
    ok(A.run(`__S.aiSpread === ${idx("Far")}`), "the spread survives a save and load");
    A.run(`__S = startNew(26, __S, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, aiSpread: ${idx("Remote")} })`);
    ok(A.run(`__S.aiSpread === ${idx("Remote")}`), "the New Game option sets the spread");

    const id = "earth-mercator-10km", meta = JSON.parse(fs.readFileSync(path.join(root, "maps", id + ".json"), "utf8"));
    A.ctx.__meta = meta; A.ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); A.run("registerMap(__meta, __bytes)");
    A.run(`__S = startNew(26, __S, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "${id}", mapstart: "Loire", aiSpread: ${idx("Scattered")} }); addRival(__S); addRival(__S); addRival(__S)`);
    const far = JSON.parse(A.run("JSON.stringify(__S.rivals.map(r => Math.max(dxw(r.st.center.x, __S.center.x), Math.abs(r.st.center.y - __S.center.y))))")),
          apart = A.run("(() => { const c = [__S.center, ...__S.rivals.map(r => r.st.center)]; let m = Infinity; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) m = Math.min(m, Math.max(dxw(c[i].x, c[j].x), Math.abs(c[i].y - c[j].y))); return m; })()");
    ok(far.length === 3 && far.every(v => v > 500), `scattered neighbours settle on other continents (${far.join(", ")} tiles from you)`);
    ok(apart > 300, `and well away from each other (closest pair ${apart} tiles apart)`);
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
