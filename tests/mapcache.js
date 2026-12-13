// The map's cached picture and the overlay on it: a renderer's picture is drawn once and then only moved, repainted when the zoom settles, the margin runs out or something it shows changes;
// the selection box, flow lines and sea rings are drawn over it. Also the far view's block bitmap, the chunked terrain grid, and the fallbacks where no offscreen canvas exists.
// Uses the page layer with a counting renderer and a fake canvas that records calls.
const path = require("path"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    const W = 400, H = 300;
    // a canvas that counts what is done to it; image data is real memory so bitmaps can be read back
    const made = []; const fake = (w, h) => {
        const calls = {}, cv = { width: w, height: h, clientWidth: w, clientHeight: h, calls, last: {} };
        const g = new Proxy({}, {
            get: (t, k) => k === "canvas" ? cv : k === "createImageData" ? (a, b) => ({ width: a, height: b, data: new Uint8ClampedArray(a * b * 4) }) : k === "putImageData" ? img => { calls.putImageData = (calls.putImageData || 0) + 1; cv.last.img = img; } : typeof k === "string" ? (...a) => { calls[k] = (calls[k] || 0) + 1; cv.last[k] = a; } : undefined,
            set: () => true
        });
        cv.getContext = () => g; made.push(cv); return cv;
    };
    const main = fake(W, H); let layers = true; const origEl = ctx.document.createElement;
    ctx.document.getElementById = (orig => id => id === "map" ? main : orig(id))(ctx.document.getElementById);
    ctx.document.createElement = tag => tag === "canvas" && layers ? fake(1, 1) : origEl(tag);
    const timers = []; ctx.setTimeout = f => { timers.push(f); return timers.length; }; ctx.clearTimeout = id => { if (id) timers[id - 1] = null; };
    const flush = () => timers.splice(0).forEach(f => f && f());
    ctx.__draws = 0;
    run(`RENDERERS.counting = { name: "Counting", animated: false, options: [], draw(v) { __draws++; __last = { W: v.W, H: v.H, cam: { x: v.cam.x, y: v.cam.y } }; } }; RENDERERS.moving = { name: "Moving", animated: true, options: [], draw() { __draws++; } };`);
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values }); SETTINGS.render.renderer = "counting"; SETTINGS.layout.flows = false; zoom = 20; cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }; selTile = null; placing = null;`);
    const draws = () => ctx.__draws, blits = () => main.calls.drawImage || 0;

    // ---- the cached picture
    run("drawMap()"); ok(draws() === 1 && blits() === 1, "the first draw paints the renderer's picture once and puts it on screen");
    run("drawMap()"); run("drawMap()"); ok(draws() === 1 && blits() === 3, "drawing again with nothing changed reuses the picture (the renderer is not called)");
    const margin = W * 0.25 / 20; // tiles of margin to the left and right at zoom 20
    run(`cam.x += ${margin * 0.4}; drawMap()`); ok(draws() === 1, "dragging less than half the margin only moves the picture");
    const full = { W: run("BASE.Wp"), H: run("BASE.Hp") };
    run(`cam.x += ${margin * 0.5}; drawMap()`); ok(draws() === 2 && ctx.__last.W < full.W / 2 && ctx.__last.H >= full.H, "dragging further slides the picture and repaints only the strip that came into view");
    ok(Math.abs(run("BASE.cam.x") - run("cam.x")) < 1 / 20, "after the slide the picture is centred on the camera again");
    run(`cam.y += 0.3; cam.x -= 0.2; drawMap()`); ok(draws() === 2, "small drags after that are free again");
    const d0 = draws(); run(`cam.x += ${W * 3 / 20}; drawMap()`); ok(draws() === d0 + 1 && ctx.__last.W === full.W, "a jump of most of a screen repaints the whole picture instead");
    run("cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }; drawMap()"); const dj = draws();

    // ---- the selection and other things drawn over it
    const strokes = main.calls.strokeRect || 0; run(`selTile = K(S.center.x + 1, S.center.y); drawMap()`);
    ok(draws() === dj && (main.calls.strokeRect || 0) === strokes + 1, "selecting a tile draws the box over the picture without repainting it");
    run("selTile = null; drawMap()");
    run("SETTINGS.layout.flows = undefined"); const dr = draws(); for (let i = 0; i < 5; i++) run("drawMap()");
    ok(draws() === dr, "frames of a flow-line animation reuse the picture");

    // ---- what makes it repaint
    run("owned(S).find(t => !t.b && Math.abs(t.x - cam.x) < 4 && Math.abs(t.y - cam.y) < 4).b = \"hut\"; invalidateMap(); drawMap()"); ok(draws() === dr + 1 && ctx.__last.W * ctx.__last.H < full.W * full.H * 0.3, "a building appearing repaints just the area around it");
    run("drawMap()"); ok(draws() === dr + 1, "and only once");
    { const before = main.calls.fillRect || 0, n = draws(); run("zoom = 21; drawMap()"); ok(main.calls.fillRect > before, "a scaled picture is drawn over a cleared screen (older frames cannot show through at its edges)"); run("zoom = 20; drawMap()"); flush(); }
    const s1 = run("mapSig(true)"); run("owned(S).find(t => !t.b).b = \"farm\""); ok(run("mapSig(true)") !== s1, "the change signature moves when a building is added");
    run("drawMap()");
    run(`placing = "move:hut"; drawMap()`); ok(draws() === dr + 3 && ctx.__last.W === full.W, "starting to move a building repaints the whole picture (its target highlights are part of it)"); run("placing = null; drawMap()");
    const d2 = draws(); run(`SETTINGS.render.renderer = "moving"; drawMap(); drawMap()`); ok(draws() === d2 + 2, "an animated renderer is never cached"); run(`SETTINGS.render.renderer = "counting"`);
    run("drawMap()");
    const d3 = draws(); run("zoom = 21; drawMap()"); ok(draws() === d3 && timers.some(f => f), "a small zoom change scales the picture for now and schedules a repaint");
    run("zoom = 22; drawMap()"); ok(draws() === d3, "while the zoom is still changing nothing is repainted");
    flush(); ok(draws() === d3 + 1 && run("BASE.zoom") === 22, "once the zoom settles the picture is repainted at the new zoom");
    const d4 = draws(); run("zoom = 60; drawMap()"); ok(draws() === d4 + 1, "a big zoom jump repaints at once (scaling that far would look wrong)");
    run("zoom = 20; drawMap()"); flush();

    // ---- no offscreen canvas: drawn live every time
    layers = false; run("BASE.cv = null"); const d5 = draws(); run("drawMap(); drawMap()"); ok(draws() === d5 + 2, "where no offscreen canvas can be made the renderer is drawn live, as it always was");
    layers = true; run("BASE.cv = null; drawMap()");

    // ---- the far view's block bitmap
    run("SETTINGS.render.renderer = \"counting\"; zoom = 4; cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }");
    const imgs = () => made.reduce((a, c) => a + (c.calls.putImageData || 0), 0);
    const i0 = imgs(); run(`drawFar(__c = new Proxy({}, { get: () => () => {}, set: () => true }), ${W}, ${H})`); const i1 = imgs();
    ok(i1 === i0 + 1, "the far view builds its block bitmap once");
    run("cam.x += 5; cam.y += 3"); run(`drawFar(__c, ${W}, ${H})`); run("zoom = 4.5"); run(`drawFar(__c, ${W}, ${H})`);
    ok(imgs() === i1, "and reuses it when you pan a little or the zoom changes");
    const first = made.find(c => c.last.img && c.last.img.width > 50); ok(new Uint32Array(first.last.img.data.buffer).every(v => (v >>> 24) === 0xff), "every block in it is opaque");
    run("cam.x += 5000"); run(`drawFar(__c, ${W}, ${H})`); ok(imgs() === i1 + 1, "a far pan builds a new one");
    // a block's pixel is the colour of the terrain at the block's centre tile (zoom 4 means one block a tile, centre = the tile itself)
    const wordOf = id => { const m = /^#(..)(..)(..)$/.exec(run(`TD["${id}"].color`)); return (0xff000000 | (parseInt(m[3], 16) << 16) | (parseInt(m[2], 16) << 8) | parseInt(m[1], 16)) >>> 0; };
    run("cam.x -= 5000; zoom = 4"); run(`drawFar(__c, ${W}, ${H})`);
    const bm2 = made.filter(c => c.last.img && c.last.img.width > 50).pop(), w2 = new Uint32Array(bm2.last.img.data.buffer), A = run("FAR.a0"), B = run("FAR.b0"), C = run("FAR.cols"), S0 = run("Math.max(1, Math.ceil(4 / zoom))"); let bad = 0, tested = 0;
    for (let j = 5; j < 40; j += 7) for (let i = 5; i < 60; i += 9) { const x = A + i * S0, y = B + j * S0; tested++; if (w2[j * C + i] !== wordOf(run(`terrainAt(${x + (S0 >> 1)}, ${y + (S0 >> 1)})`))) bad++; }
    ok(tested > 20 && bad === 0, `block colours match the terrain under them (${tested} sampled)`);

    // ---- the chunked terrain grid
    let diff = 0; const g = run("terrainGrid(-45, -37, 90, 80)"); const ids = run("terrainGrid(0, 0, 1, 1).ids");
    for (let y = 0; y < 80; y++) for (let x = 0; x < 90; x++) if (ids[g.idx[y * 90 + x]] !== run(`terrainAt(${x - 45}, ${y - 37})`)) diff++;
    ok(diff === 0 && g.idx.length === 7200, "terrainGrid agrees with terrainAt tile for tile, across chunk borders and negative coordinates");
    // a wrapping Earth map reads across the seam the same way
    const fs = require("fs"), zlib = require("zlib"), meta = JSON.parse(fs.readFileSync(path.join(root, "maps/earth-mercator-10km.json"), "utf8"));
    ctx.__meta = meta; ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); run("registerMap(__meta, __bytes)");
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "earth-mercator-10km", mapstart: "Loire", wrap: true })`);
    const wx = -20; let diff2 = 0; const idx2 = run(`terrainGrid(${wx}, 100, 50, 20).idx`), ids2 = run("terrainGrid(0, 0, 1, 1).ids");
    for (let y = 0; y < 20; y++) for (let x = 0; x < 50; x++) if (ids2[idx2[y * 50 + x]] !== run(`terrainAt(${wx + x}, ${100 + y})`)) diff2++;
    ok(diff2 === 0, "the terrain grid also agrees across the seam of a wrapping world");

    // ---- glyphs
    run("S = startNew(26, null, {})");
    ok(run("glyph('x', 20)") === run("glyph('x', 20)") && run("glyph('x', 20)").w >= 20, "emoji bitmaps are made once and kept");
    layers = false; run("GLY.clear()"); ok(run("glyph('x', 20)") === null, "and are null where no offscreen canvas exists, so renderers fall back to text");

    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
