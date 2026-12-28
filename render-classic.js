"use strict";
// Classic renderer: flat terrain colours with emoji icons.
// A renderer is an object registered on window.SettlementRenderers. The game calls draw() whenever the map needs repainting
// (or every animation frame if animated is true). Tile (x, y) occupies the square whose top-left corner is at
//   px = (x - cam.x) * zoom + W / 2,  py = (y - cam.y) * zoom + H / 2,  size zoom x zoom
// so clicks, panning and zooming (handled by the game) always line up with whatever a renderer draws.
// The game keeps a renderer's picture on an offscreen canvas and only moves it while you drag, so draw() runs when something changed, not every frame: it does not draw the selection box
// (world.selected() is null while the picture is made; the game draws the box over it), and it must not depend on time unless it sets animated: true.
(window.SettlementRenderers = window.SettlementRenderers || {}).classic = (() => {
    const BG = [11, 13, 16]; // the page behind the map (#0b0d10): land you do not hold is drawn half-faded into it
    const hexRGB = new Map();
    const rgb = hex => { let v = hexRGB.get(hex); if (!v) hexRGB.set(hex, v = /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) : null); return v; };
    const faded = new Map(); // terrain colour -> the same colour half-faded into the background, which is what 50% alpha over the background gives
    const fade = hex => { let f = faded.get(hex); if (f === undefined) { const v = rgb(hex); faded.set(hex, f = v ? `rgb(${v.map((a, i) => Math.round((a + BG[i]) / 2)).join(",")})` : null); } return f; };
    const dpr = () => (typeof window !== "undefined" && window.devicePixelRatio) || 1;

    function text(c, world, str, cx, cy, size) { // an emoji centred on (cx, cy): from the bitmap cache where there is one (far quicker than drawing text), else as text
        const g = world.glyph ? world.glyph(str, size) : null;
        if (g) { const d = dpr(); c.drawImage(g.cv, Math.round((cx - g.w / 2) * d) / d, Math.round((cy - g.h / 2) * d) / d, g.w, g.h); return; }
        c.font = Math.floor(size) + "px sans-serif"; c.fillText(str, cx, cy);
    }

    // v = { ctx, W, H, cam, zoom, time, world, opts }; world is the game's read-only view of the map (see ui-map.js, WORLD)
    function draw({ ctx: c, W, H, cam, zoom: z, world, opts }) {
        c.fillStyle = "#0b0d10"; c.fillRect(0, 0, W, H);
        const x0 = Math.floor(cam.x - W / 2 / z), x1 = Math.ceil(cam.x + W / 2 / z), y0 = Math.floor(cam.y - H / 2 / z), y1 = Math.ceil(cam.y + H / 2 / z), w = x1 - x0 + 1, h = y1 - y0 + 1;
        const moving = world.moving(), sel = world.selected(), plain = world.fallbackTerrain();
        c.textAlign = "center"; c.textBaseline = "middle";
        const PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2;

        // what is where: terrain per tile, your tiles and other settlements' tiles by index (found from their lists, not looked up tile by tile)
        let ids, idx;
        if (world.terrainGrid) { const g = world.terrainGrid(x0, y0, w, h); ids = g.ids; idx = g.idx; }
        else { ids = []; idx = new Uint8Array(w * h); const seen = {}; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = world.terrainAt(x0 + x, y0 + y); if (seen[t] === undefined) { seen[t] = ids.length; ids.push(t); } idx[y * w + x] = seen[t]; } }
        const TDs = ids.map(id => world.terrain(id)), O = new Array(w * h).fill(null), F = new Array(w * h).fill(null);
        if (world.owned) { for (const t of world.owned()) if (t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1) O[(t.y - y0) * w + (t.x - x0)] = t; }
        else for (let i = 0; i < w * h; i++) O[i] = world.tile(x0 + i % w, y0 + ((i / w) | 0));
        if (world.foreignList) for (const f of world.foreignList()) { if (f.x >= x0 && f.x <= x1 && f.y >= y0 && f.y <= y1) { const i = (f.y - y0) * w + (f.x - x0); if (!O[i]) F[i] = f; } }
        else if (world.foreign) for (let i = 0; i < w * h; i++) if (!O[i]) F[i] = world.foreign(x0 + i % w, y0 + ((i / w) | 0));

        // 1) ground: one rectangle per run of equal colour along a row
        for (let y = 0; y < h; y++) {
            const py = PY(y0 + y); let runFill = null, runX = 0;
            const flush = n => { if (runFill !== null && n > runX) { c.fillStyle = runFill; c.fillRect(PX(x0 + runX), py, (n - runX) * z + 0.5, z + 0.5); } };
            for (let x = 0; x < w; x++) {
                const i = y * w + x, td = TDs[idx[i]], fill = O[i] ? td.color : (fade(td.color) || td.color);
                if (fill !== runFill) { flush(x); runFill = fill; runX = x; }
            }
            flush(w);
        }

        // 2) the marks on each tile
        const dash = [], movable = [];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = y * w + x, o = O[i], f = F[i], td = TDs[idx[i]], tid = ids[idx[i]];
            if (!o && !f && !(z >= 20 && opts.icons && tid !== plain)) continue; // nothing to draw on this tile
            const px = PX(x0 + x), py = PY(y0 + y);
            if (opts.outlines && o && z >= 12) { c.strokeStyle = "#cbd5e1"; c.globalAlpha = 0.35; c.lineWidth = 1; c.strokeRect(px + 0.5, py + 0.5, z - 1, z - 1); c.globalAlpha = 1; }
            if (z >= 20) {
                if (o && o.b) {
                    text(c, world, o.b === "center" ? world.centerIcon() : world.building(o.b).icon || "🏗️", px + z / 2, py + z / 2 + 1, Math.floor(z * 0.62));
                    if (opts.icons && z >= 30) text(c, world, td.icon, px + z * 0.2, py + z * 0.2, Math.floor(z * 0.3));
                } else if (opts.icons && tid !== plain) { c.globalAlpha = o ? 1 : 0.8; text(c, world, td.icon, px + z / 2, py + z / 2 + 1, Math.floor(z * 0.5)); c.globalAlpha = 1; }
            }
            if (f) { // another settlement's tile: tint, outline and building
                c.globalAlpha = 0.32; c.fillStyle = f.color; c.fillRect(px, py, z + 0.5, z + 0.5); c.globalAlpha = 0.9; c.strokeStyle = f.color; c.lineWidth = 1; c.strokeRect(px + 0.5, py + 0.5, z - 1, z - 1); c.globalAlpha = 1;
                if (f.b && z >= 20) text(c, world, f.b === "center" ? f.icon : world.building(f.b).icon || "🏗️", px + z / 2, py + z / 2 + 1, Math.floor(z * 0.62));
            }
            if (moving && o && isFree(o) && world.allowed(moving, x0 + x, y0 + y)) movable.push(px, py);
            if (sel === world.key(x0 + x, y0 + y)) { c.strokeStyle = "#e2e8f0"; c.lineWidth = 2; c.strokeRect(px + 1, py + 1, z - 2, z - 2); }
        }

        // 3) tiles you could claim: only tiles next to your land can be, so look there instead of at every tile
        if (world.owned) {
            const seen = new Set();
            for (const t of world.owned()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const x = t.x + dx, y = t.y + dy; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
                const i = (y - y0) * w + (x - x0); if (O[i] || seen.has(i)) continue; seen.add(i);
                if (world.claimable(x, y)) dash.push(PX(x), PY(y));
            }
        } else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!O[y * w + x] && world.claimable(x0 + x, y0 + y)) dash.push(PX(x0 + x), PY(y0 + y));
        if (dash.length) { c.setLineDash([3, 3]); c.strokeStyle = "#d97706"; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < dash.length; i += 2) c.rect(dash[i] + 1, dash[i + 1] + 1, z - 2, z - 2); c.stroke(); c.setLineDash([]); }
        if (movable.length) { c.strokeStyle = "#34d399"; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < movable.length; i += 2) c.rect(movable[i] + 1, movable[i + 1] + 1, z - 2, z - 2); c.stroke(); }
    }

    return {
        name: "Classic",
        animated: false,
        options: [
            { id: "icons", label: "Terrain icons", type: "bool", default: true },
            { id: "outlines", label: "Outline owned tiles", type: "bool", default: true }
        ],
        draw
    };
})();
