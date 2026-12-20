// The two built-in renderers (Classic, Painted): they draw at every zoom, with neighbours on the map, on a generated and a real-Earth map, with their options on and off, and with and without
// offscreen canvases, and never hand the canvas a NaN or an infinite number. Painted makes its ground and water bitmaps when it can. Uses the page layer with a recording canvas.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    for (const r of ["classic", "painted"]) require("vm").runInContext(fs.readFileSync(path.join(root, `render-${r}.js`), "utf8"), ctx);
    const W = 360, H = 260; let layers = true, bad = 0, calls = 0, images = 0, clips = 0; const origEl = ctx.document.createElement;
    const fake = (w, h) => { const cv = { width: w, height: h }, g = new Proxy({}, { get: (t, k) => k === "canvas" ? cv : k === "createImageData" ? (a, b) => ({ width: a, height: b, data: new Uint8ClampedArray(a * b * 4) }) : k === "putImageData" ? () => { images++; } : k === "clip" ? () => { clips++; } : typeof k === "string" ? (...a) => { calls++; for (const v of a) if (typeof v === "number" && !isFinite(v)) bad++; } : undefined, set: () => true }); cv.getContext = () => g; return cv; };
    ctx.document.createElement = tag => tag === "canvas" && layers ? fake(1, 1) : origEl(tag);
    const world = () => run("WORLD"), draw = (rid, z, o) => { ctx.__c = fake(W, H).getContext("2d"); run(`(() => { const rd = RENDERERS.${rid}; rd.draw({ ctx: __c, W: ${W}, H: ${H}, cam: { x: S.center.x + 0.5, y: S.center.y + 0.5 }, zoom: ${z}, time: 0, world: WORLD, opts: Object.assign(optsOf(rd), ${JSON.stringify(o || {})}) }); })()`); };
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "neighbours").values })`);
    for (const rid of ["classic", "painted"]) {
        bad = 0; calls = 0; images = 0; for (const z of [6, 9, 12, 16, 24, 44, 96]) draw(rid, z);
        ok(bad === 0 && calls > 500, `${rid}: draws at every zoom with neighbours on the map, no NaN or infinite coordinates (${calls} calls)`);
        if (rid === "painted") ok(images >= 6, `painted: makes its ground bitmap (${images} bitmaps over 7 zooms)`);
    }
    for (const o of [{ scenery: false }, { shadows: false }, { texture: false }, { soft: false }, { territory: false }, { icons: false, outlines: false }]) { bad = 0; draw("painted", 20, o); draw("classic", 24, o); if (bad) break; }
    ok(bad === 0, "every option, on and off, draws cleanly");
    // light and life: hill shading, shadows cast from the sun, oaks, taller buildings, cottages round a town, and the sun and season arriving from world.atmosphere()
    for (const o of [{ relief: false }, { sunshadows: false }, { tall: false }, { village: false }, { lights: false }, { daynight: "fast", seasons: "fast" }]) { bad = 0; draw("painted", 12, o); draw("painted", 20, o); draw("painted", 40, o); if (bad) break; }
    ok(bad === 0, "the new light and life options, on and off, draw cleanly");
    const atmo = (o, t) => run(`S.time = ${t}; ATMO = atmosphere(${JSON.stringify(o)})`), both = { daynight: "normal", seasons: "normal" };
    bad = 0; for (const t of [0, 180, 360, 540, 700, 1000]) { atmo(both, t); for (const z of [10, 16, 30]) draw("painted", z, both); }
    ok(bad === 0, "draws cleanly at every hour of the day and season of the year, with the sun, autumn colour and snow in");
    const calcs = (o, t) => { atmo(o, t); calls = 0; draw("painted", 30, o); return calls; };
    run("S.time = 0"); const flat = calcs({ sunshadows: false }, 0), cast = calcs({ sunshadows: true }, 0);
    ok(cast > flat, `shadows cast from the sun add shapes the flat ones do not (${flat} -> ${cast} calls)`);
    const noon = calcs({ daynight: "normal" }, 180), night = calcs({ daynight: "normal" }, 540);
    ok(noon > night, `no shadows are cast at night (${noon} -> ${night} calls)`);
    run("S.pop = 0"); const bare = calcs({ village: true }, 0); run("S.pop = 600"); const built = calcs({ village: true }, 0), none = calcs({ village: false }, 0);
    ok(built > bare && built > none, `cottages appear round the town as its population grows and not when switched off (${bare} -> ${built}, off ${none})`);
    run("S.pop = 20");
    const winter = calcs({ seasons: "normal" }, 1000), summer = calcs({ seasons: "normal" }, 300);
    ok(winter > 0 && summer > 0, "winter and summer both draw");
    layers = false; bad = 0; images = 0; calls = 0; atmo(both, 540); draw("painted", 20, both); draw("painted", 20); draw("painted", 8); draw("classic", 24);
    ok(bad === 0 && calls > 200 && images === 0, "with no offscreen canvas both renderers still draw (flat colours, text for emoji)");
    layers = true;
    // a selected tile and a pending move are drawn by the renderer when it is drawn live (the cached path draws the box itself)
    run("selTile = K(S.center.x + 1, S.center.y)"); bad = 0; draw("painted", 24); draw("classic", 24); ok(bad === 0, "a selected tile is drawn without trouble when the renderer is called live");
    run("selTile = null");
    // real Earth: coasts, ice, desert, and a view that straddles the seam of a wrapping world
    const meta = JSON.parse(fs.readFileSync(path.join(root, "maps/earth-mercator-10km.json"), "utf8")); ctx.__meta = meta; ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); run("registerMap(__meta, __bytes)");
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "earth-mercator-10km", mapstart: "Loire", wrap: true })`);
    bad = 0; for (const rid of ["classic", "painted"]) for (const z of [8, 20]) draw(rid, z);
    ok(bad === 0, "both draw on the real Earth map");
    run("cam = { x: 0, y: 0 }"); ctx.__c = fake(W, H).getContext("2d"); let threw = false; try { run(`RENDERERS.painted.draw({ ctx: __c, W: ${W}, H: ${H}, cam: { x: -3, y: 100 }, zoom: 14, time: 0, world: WORLD, opts: optsOf(RENDERERS.painted) })`); } catch (e) { threw = true; }
    ok(!threw && bad === 0, "a view that crosses the seam of a wrapping world draws");
    // close up (40 pixels a tile and more get another level of detail), the deepest zoom, and the newer light, sky and life options, on the Earth map
    for (const o of [{}, { ao: false }, { groundcover: false }, { glint: false }, { clouds: "off" }, { clouds: "full" }, { life: false }, { worldsun: false, latseasons: false }, { daynight: "fast", seasons: "fast", clouds: "full", life: true }]) { bad = 0; for (const z of [12, 40, 90, 224]) draw("painted", z, o); if (bad) break; }
    ok(bad === 0, "every new option draws cleanly at every zoom up to the deepest, on the Earth map");
    bad = 0; for (const t of [0, 180, 360, 540, 1000]) { run(`S.time = ${t}; ATMO = atmosphere(${JSON.stringify({ daynight: "normal", seasons: "normal" })})`); for (const z of [20, 60, 140]) draw("painted", z, { daynight: "normal", seasons: "normal" }); }
    ok(bad === 0, "and with the sun, the seasons by latitude and the close-up detail together, through a day and a year");
    const cc = (o, z) => { run("S.time = 0; ATMO = atmosphere({})"); calls = 0; draw("painted", z, o); return calls; };
    ok(cc({ groundcover: true }, 80) > cc({ groundcover: false }, 80), "close up there is grass, flowers and pebbles, and they can be switched off");
    ok(cc({ groundcover: true }, 30) === cc({ groundcover: false }, 30), "but not at a zoom where they would be specks");
    ok(cc({ glint: true }, 24) >= cc({ glint: false }, 24), "the sun's glitter is drawn on water");
    layers = false; bad = 0; draw("painted", 90, { clouds: "full", life: true, groundcover: true }); ok(bad === 0, "close-up detail draws where no offscreen canvas can be made");
    layers = true;
    // weather and seasonal fields, in the renderer's own options
    for (const o of [{ weather: false }, { weather: true, seasons: "fast" }]) { bad = 0; for (const z of [12, 40, 120]) { run("S.sky = { id: 'storm', kind: 'rain', t: S.time - 20, dur: 100, seed: 3 }"); draw("painted", z, o); } run("S.sky = null"); if (bad) break; }
    ok(bad === 0, "Painted draws with the weather on or off and seasonal fields");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
