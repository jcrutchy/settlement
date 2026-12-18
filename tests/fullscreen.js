// The full screen map: the Land panel fills the screen (the browser's full screen where allowed, the same layout fixed over the page where not), F toggles it, Esc leaves it, the arrow keys and + / - move the view
// while it is up, a map-only window (?panels=land&full=1) stays full, and the corner shows the local time, season and position. Uses the page layer with stand-in elements.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    for (const r of ["classic", "painted"]) require("vm").runInContext(fs.readFileSync(path.join(root, `render-${r}.js`), "utf8"), ctx);
    const meta = JSON.parse(fs.readFileSync(path.join(root, "maps/earth-mercator-10km.json"), "utf8")); ctx.__meta = meta; ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); run("registerMap(__meta, __bytes)");
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "earth-mercator-10km", mapstart: "Loire" })`);
    const cls = new Set(), calls = { full: 0 }, panel = { classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle() {} }, requestFullscreen: () => { calls.full++; return Promise.resolve(); } };
    const els = { map: { closest: () => panel, clientWidth: 400, clientHeight: 300 }, "map-full": { innerHTML: "", title: "" }, "map-hud": { textContent: "" } }, oget = ctx.document.getElementById;
    ctx.document.getElementById = id => els[id] || oget(id);
    const handlers = {}; ctx.document.addEventListener = (t, f) => { handlers[t] = f; };
    run("drawMap = () => {}; requestAnimationFrame = f => {}"); run("bindMapKeys()");
    const key = (k, extra) => { let prevented = false; handlers.keydown({ key: k, target: { tagName: "DIV" }, preventDefault: () => { prevented = true; }, ...extra }); return prevented; };

    run("mapFull(true)");
    ok(cls.has("mapfs") && run("MAPFS") === true && calls.full === 1, "full screen puts the panel in the full screen layout and asks the browser for the real thing");
    ok(els["map-full"].innerHTML.includes("M6 2v4") && els["map-full"].title.includes("Leave"), "and the button turns into a leave button");
    run("mapFull(false)"); ok(!cls.has("mapfs") && run("MAPFS") === false && els["map-full"].title.includes("Full screen"), "leaving puts everything back");
    panel.requestFullscreen = () => Promise.reject(new Error("refused")); let threw = false; try { run("mapFull(true)"); } catch (e) { threw = true; }
    ok(!threw && cls.has("mapfs") && run("MAPFS"), "where the browser refuses full screen (a phone) the fixed layout stays and nothing throws");
    run("mapFull(false)");

    ok(key("f") && cls.has("mapfs"), "F goes full screen"); ok(key("F") && !cls.has("mapfs"), "and again takes you out");
    run("mapFull(true)"); ok(key("Escape") && !cls.has("mapfs"), "Esc leaves the fixed layout");
    ok(!key("f", { ctrlKey: true }) && !cls.has("mapfs"), "Ctrl-F is the browser's");
    ok(!key("f", { target: { tagName: "INPUT" } }) && !cls.has("mapfs"), "and typing in a box never toggles it");
    run("zoom = 20; cam = { x: 100, y: 100 }; mapFull(true)");
    key("ArrowRight"); key("d"); ok(run("cam.x") > 100 && run("cam.y") === 100, "while it is up the arrow keys and WASD pan the view");
    key("ArrowDown"); ok(run("cam.y") > 100, "up and down too");
    key("+"); ok(run("zoom") > 20, "+ zooms in"); key("-"); key("-"); ok(run("zoom") < 20, "and - out");
    run("mapFull(false)"); run("cam = { x: 100, y: 100 }"); ok(!key("ArrowRight") && run("cam.x") === 100, "and outside full screen the keys are left alone");

    run("MAPFULLPAGE = true; mapFull(true); mapFull(false)"); ok(cls.has("mapfs") && run("MAPFS"), "in the map's own window (?panels=land&full=1) leaving full screen keeps the map filling the window");
    key("Escape"); ok(cls.has("mapfs"), "and Esc does not take it out of the window"); run("MAPFULLPAGE = false; mapFull(false)");

    run(`SETTINGS.render.renderer = "painted"; SETTINGS.render.options.painted = { daynight: "normal", seasons: "normal" }; S.time = 180; cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }; mapFull(true); updateHud()`);
    const hud = els["map-hud"].textContent; ok(/12:\d\d/.test(hud) && /°N/.test(hud) && /(Spring|Summer|Autumn|Winter)/.test(hud), `the corner shows the local time, the season and where you are (${hud})`);
    run("S.time = 180 + 720 / 24 * 3"); run("updateHud()"); ok(els["map-hud"].textContent !== hud, "and the time moves");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
