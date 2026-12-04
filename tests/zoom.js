// World view: on a real-world map you can zoom out until the whole world is as wide as the screen, drawn as coarse blocks; on a wrapping map
// what you hold is drawn in whichever copy of the world is on screen. Uses the page layer with a recording canvas.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, ["kernel.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js", "pools.js", "colony.js", "ui.js", "save.js"], { ui: true });
    const meta = JSON.parse(fs.readFileSync(path.join(root, "maps/earth-mercator-10km.json"), "utf8"));
    ctx.__meta = meta; ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); run("registerMap(__meta, __bytes)");
    const W = 390, H = 520, orig = ctx.document.getElementById; ctx.document.getElementById = id => id === "map" ? { clientWidth: W, clientHeight: H } : orig(id);
    const rec = () => { const calls = []; let fill = ""; ctx.__c = new Proxy({}, { get: (t, k) => k === "fillRect" ? (x, y, w, h) => calls.push({ fill, x, y, w, h }) : k === "fillText" ? (t2, x, y) => calls.push({ text: t2, x, y }) : () => {}, set: (t, k, v) => { if (k === "fillStyle") fill = v; return true; } }); return calls; };

    run("S = startNew(26, null, {})");
    ok(run("zmin()") === 2, "on the generated map the zoom limit is unchanged (2 pixels per tile)");
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "earth-mercator-10km", mapstart: "Loire" })`);
    const zmin = run("zmin()");
    ok(Math.abs(zmin - W / meta.w) < 1e-9, `on Earth the whole world fits the screen width at ${zmin.toFixed(3)} px per tile`);
    ok(run("clampZoom(1e-6)") === zmin && run("clampZoom(1e6)") === 96, "zoom is clamped between the world view and 96 px per tile");

    let calls = rec(); run(`zoom = ${zmin}; cam = { x: 0, y: -300 }; drawFar(__c, ${W}, ${H})`);
    const blocks = calls.filter(c => c.w !== undefined).length;
    ok(blocks > 1000 && calls.every(c => c.text !== undefined || (isFinite(c.x) && isFinite(c.y) && c.w > 0)), `the world view draws ${blocks} blocks, all sane`);
    ok(calls.some(c => c.text !== undefined), "your town is marked in the world view");

    run(`zoom = ${zmin}; cam = { x: 3000, y: -300 }`); calls = rec(); run(`drawFar(__c, ${W}, ${H})`);
    ok(!calls.some(c => c.text !== undefined), "without wrap-around, a town one world's width from the view is not drawn");
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "earth-mercator-10km", mapstart: "Loire", wrap: true })`);
    run(`zoom = ${zmin}; cam = { x: 3000, y: -300 }`); calls = rec(); run(`drawFar(__c, ${W}, ${H})`);
    ok(calls.some(c => c.text !== undefined && c.x >= 0 && c.x <= W), "with wrap-around, the town shows up in the copy of the world that is on screen");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
