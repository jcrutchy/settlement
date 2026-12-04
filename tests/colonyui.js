// The colony UI: the Colonies panel shows once you have a port, the tile panel offers Settle by sea only for shore in reach (disabled until a boat is free
// and the price is affordable), tapping it sends the boat, and shore in reach is ringed on the map. Page layer with plain stand-ins for the elements.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, ["kernel.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js", "pools.js", "colony.js", "ui.js", "save.js"], { ui: true });
    const W = 390, H = 520, id = "earth-mercator-10km", meta = JSON.parse(fs.readFileSync(path.join(root, "maps", id + ".json"), "utf8"));
    ctx.__meta = meta; ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); run("registerMap(__meta, __bytes)");
    let strokes = 0; const c = new Proxy({}, { get: (t, k) => k === "stroke" ? () => strokes++ : () => {}, set: () => true });
    const els = {}, el = id => els[id] = els[id] || { id, style: {}, textContent: "", disabled: false, hidden: null, clientWidth: W, clientHeight: H, getContext: () => c, classList: { toggle(cl, f) { els[id].hidden = !!f; }, add() {}, remove() {} }, append() {}, replaceChildren() {}, addEventListener() {} };
    ctx.document.getElementById = id => el(id);
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "${id}", mapstart: "Rhine delta" })`);
    run("updateColony()"); ok(els["colony-panel"].hidden === true, "the Colonies panel is hidden until you have a port");

    const pk = JSON.parse(run(`(() => { const c = S.center; for (let r = 1; r < 60; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = c.x + dx, y = c.y + dy, td = TD[terrainAt(x, y)];
        if (!td.water && td.buildable !== false && !WS.owner.has(K(x, y)) && nb4.some(([ax, ay]) => TD[terrainAt(x + ax, y + ay)].naval)) return JSON.stringify([x, y]); } return "null"; })()`));
    run(`S.own[K(${pk[0]}, ${pk[1]})] = { x: ${pk[0]}, y: ${pk[1]}, b: "landing" }; S.bld.landing = 1; rebuildWorld(S); RUN(S).sea = null; ["planks", "wood", "stone", "rope", "food"].forEach(r => S.res[r] = capOf(S, r) / 2)`);
    run("updateColony()"); ok(els["colony-panel"].hidden === false && /0 free of 0/.test(els["col-boats"].textContent || "") && /1 berth/.test(els["col-boats"].textContent || ""), `the panel appears with a port ("${els["col-boats"].textContent}")`);

    const tg = JSON.parse(run("JSON.stringify([...seaReach(S).values()].sort((a, b) => a.dist - b.dist)[0])"));
    run(`selTile = K(${tg.x}, ${tg.y}); renderMap()`);
    ok(els["sea-btn"].style.display === "" && /Settle by sea/.test(els["sea-btn"].textContent) && els["sea-btn"].disabled === true, `a shore tile in reach offers Settle by sea, disabled with no boat ("${els["sea-btn"].textContent}")`);
    ok(/shore in reach of your ports/.test(els["tile-info"].textContent), "and the tile info says so");
    run(`selTile = K(${pk[0] + 40}, ${pk[1] - 40}); renderMap()`); ok(els["sea-btn"].style.display === "none", "a tile out of reach does not");

    run("buildBoat(S); S.time = S.pools.boats.q[0]; Settlement.emit('tick', S, 1, false); updateColony()");
    run(`selTile = K(${tg.x}, ${tg.y}); renderMap()`); ok(els["sea-btn"].disabled === false, "with a boat free and the price affordable the button is enabled");
    run("seaTile()"); ok(run("S.pools.boats.trips.length === 1") && run("selTile") === null, "pressing it sends the boat");
    run("updateColony()"); ok(/lands in/.test(els["col-trips"].textContent), `the panel shows the expedition ("${els["col-trips"].textContent}")`);

    ctx.__c = c; const rings = () => { strokes = 0; run(`drawSea(__c, ${W}, ${H})`); return strokes; };
    run(`zoom = 20; cam = { x: ${pk[0] + 0.5}, y: ${pk[1] + 0.5} }; RUN(S).sea = null`);
    const inView = run(`[...seaReach(S).values()].filter(e => { const px = (e.x + 0.5 - cam.x) * zoom + ${W} / 2, py = (e.y + 0.5 - cam.y) * zoom + ${H} / 2; return px >= -zoom && py >= -zoom && px <= ${W} + zoom && py <= ${H} + zoom; }).length`);
    ok(inView > 0 && rings() === inView, `every shore tile in reach and in view is ringed (${inView} rings)`);
    run("zoom = 4"); ok(rings() === 0, "no rings in the far view");
    run(`zoom = 20; S.bld.landing = 0; S.own[K(${pk[0]}, ${pk[1]})].b = null; RUN(S).sea = null`); ok(rings() === 0, "and none once there is no port");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
