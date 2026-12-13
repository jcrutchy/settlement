"use strict";
// Painted renderer: procedurally drawn terrain, soft shorelines, trees, mountains, ore, fields and buildings. No image files.
// It knows this game's terrain ids (forest, hills, orebed, claybank) and any terrain flagged "water" in gamedata.json;
// anything else falls back to a shaded colour fill. See render-classic.js for the renderer contract.
//
// How it is drawn (the game keeps the finished picture on an offscreen canvas, so this runs when something changed, not every frame):
//   1. ground    one small bitmap of the land, several pixels a tile, each pixel blended from the four nearest tile colours, so biomes meet in soft edges and the grain has no tile grid
//   2. water     a second bitmap of the water (shallow near the coast, deep out to sea, blended the same way) shown through the outline of all water tiles, over a sandy shore band
//   3. objects   trees, peaks, ore and buildings, sorted by their base so near ones overlap far ones; fewer strokes per object when zoomed out
//   4. territory what you do not hold is dimmed; neighbours are washed with their colour; your border glows
// Everything with one fill style is gathered into a single path, so the cost follows how much is on screen, not how many tiles.
(window.SettlementRenderers = window.SettlementRenderers || {}).painted = (() => {
    const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const hexRGB = new Map();
    const rgb = hex => { let v = hexRGB.get(hex); if (!v) hexRGB.set(hex, v = /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) : [128, 128, 128]); return v; };
    const SH = new Map(); // shade(hex, f) strings are asked for thousands of times with a few distinct values, so they are kept
    const shade = (hex, f) => { const q = Math.round(f * 50), key = hex + q; let v = SH.get(key); if (!v) { if (SH.size > 4000) SH.clear(); const k = a => Math.max(0, Math.min(255, Math.round(a * q / 50))), [r, g, b] = rgb(hex); SH.set(key, v = `rgb(${k(r)},${k(g)},${k(b)})`); } return v; };
    const ROOF = { hut: "#b4553a", storehouse: "#3b6fb5", granary: "#c9a14a", cabin: "#9c4a2f", kiln: "#d9622b", foundry: "#555d6b", stonehouse: "#8a8f98",
        townhouse: "#a8453a", library: "#7b5ea7", loom_house: "#3aa39a", hunting_lodge: "#6b4a2f", fishing_hut: "#2f7f9f" };
    const FIELD = { farm: ["#cdae4f", "#b3943a"], flax_field: ["#7fa3d6", "#5f86bd"] };
    const roofOf = id => ROOF[id] || (ROOF[id] = `hsl(${Math.floor(hash(id.length, id.charCodeAt(0), 9) * 360)},45%,45%)`);
    const SAND = "#d8cb9f", SANDRGB = [216, 203, 159], DEEP = [38, 84, 130];
    const WATER_LEVEL = [1.16, 1.02, 0.88]; // water colour at 1, 2 and 3 or more tiles from land

    // Trees and peaks come in a few look-alike variants, so each is painted once per zoom onto a small bitmap and then stamped (one drawImage) instead of being drawn again for every one.
    const dprOf = () => (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const SPR = new Map();
    function sprite(world, key, w, h, paint) { // a w x h (logical px) bitmap with the shape painted on it by paint(g), cached; null where the page cannot make one
        let e = SPR.get(key); if (e !== undefined) return e;
        const d = dprOf(), cv = world.layer ? world.layer(Math.ceil(w * d), Math.ceil(h * d)) : null;
        if (cv) { const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); paint(g); e = { cv, w: cv.width / d, h: cv.height / d }; } else e = null;
        if (SPR.size > 120) SPR.clear();
        SPR.set(key, e); return e;
    }
    const triOn = (g, ax, ay, bx, by, cx, cy) => { g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.closePath(); g.fill(); };
    function paintPine(g, cx, by, s, f, rich) {
        if (rich) {
            g.fillStyle = "#5a3c24"; g.fillRect(cx - s * 0.04, by - s * 0.16, s * 0.08, s * 0.16);
            for (let k = 0; k < 3; k++) { const ty = by - s * 0.1 - k * s * 0.22, tw = s * (0.42 - k * 0.08), th = s * 0.36; g.fillStyle = shade("#2f6f3a", f * (0.82 + k * 0.14)); triOn(g, cx, ty - th, cx + tw, ty, cx - tw, ty); g.fillStyle = "rgba(255,255,255,.09)"; triOn(g, cx, ty - th, cx, ty, cx - tw, ty); }
        } else { g.fillStyle = shade("#2f6f3a", f * 0.86); triOn(g, cx, by - s * 0.62, cx + s * 0.4, by - s * 0.1, cx - s * 0.4, by - s * 0.1); g.fillStyle = shade("#2f6f3a", f * 1.04); triOn(g, cx, by - s * 0.98, cx + s * 0.3, by - s * 0.42, cx - s * 0.3, by - s * 0.42); }
    }
    function paintPeak(g, cx, by, s, snow) {
        const ay = by - s * 0.9;
        g.fillStyle = "#8f97a3"; triOn(g, cx, ay, cx - s * 0.5, by, cx + s * 0.06, by); g.fillStyle = "#666e7b"; triOn(g, cx, ay, cx + s * 0.06, by, cx + s * 0.5, by);
        if (snow) { g.fillStyle = "rgba(255,255,255,.88)"; g.beginPath(); g.moveTo(cx, ay); g.lineTo(cx - s * 0.13, ay + s * 0.23); g.lineTo(cx - s * 0.03, ay + s * 0.19); g.lineTo(cx + s * 0.05, ay + s * 0.26); g.lineTo(cx + s * 0.13, ay + s * 0.22); g.closePath(); g.fill(); }
    }

    const NZ = (() => { const t = new Float32Array(65536); for (let i = 0; i < 65536; i++) t[i] = hash(i & 255, i >> 8, 77) - 0.5; return t; })(); // a tile of fine grain, looked up instead of hashing every pixel

    // A w x h tile area as a bitmap of S x S pixels a tile. R, G, B hold each tile's colour on a grid with a one-tile border all round (stride w + 2, so the neighbours of any tile are plain
    // index offsets); a tile that is not active is skipped (left clear). Each pixel is the blend of its own tile and the neighbours its position leans towards, the blend eased so the middle of a tile stays its own colour.
    function blendBitmap(world, S, w, h, x0, y0, R, G, B, active, grain) {
        const cw = w * S, ch = h * S, cv = world.layer(cw, ch); if (!cv) return null;
        const g = cv.getContext("2d"), img = g.createImageData(cw, ch), px = new Uint32Array(img.data.buffer), pw = w + 2;
        const dir = new Int8Array(S), wt = new Float32Array(S);
        for (let s = 0; s < S; s++) { const f = (s + 0.5) / S - 0.5, d = Math.abs(f) * 2, t = Math.max(0, (d - 0.35) / 0.65); dir[s] = f < 0 ? -1 : 1; wt[s] = 0.5 * t * t * (3 - 2 * t); }
        for (let ty = 0; ty < h; ty++) for (let sy = 0; sy < S; sy++) {
            const dyo = dir[sy] * pw, wy = wt[sy], row = (ty * S + sy) * cw, gy = ((((y0 + ty) * S + sy) & 255) << 8);
            for (let tx = 0; tx < w; tx++) {
                const a = (ty + 1) * pw + tx + 1; if (!active[a]) continue;
                const c2 = a + dyo;
                for (let sx = 0; sx < S; sx++) {
                    const dxo = dir[sx], wx = wt[sx], b = a + dxo, d = c2 + dxo;
                    const wa = (1 - wx) * (1 - wy), wb = wx * (1 - wy), wc = (1 - wx) * wy, wd = wx * wy;
                    let r = R[a] * wa + R[b] * wb + R[c2] * wc + R[d] * wd, gr = G[a] * wa + G[b] * wb + G[c2] * wc + G[d] * wd, bl = B[a] * wa + B[b] * wb + B[c2] * wc + B[d] * wd;
                    if (grain) { const q = 1 + NZ[gy | ((((x0 + tx) * S + sx) & 255))] * grain; r *= q; gr *= q; bl *= q; }
                    px[row + tx * S + sx] = 0xff000000 | ((bl > 255 ? 255 : bl) << 16) | ((gr > 255 ? 255 : gr) << 8) | (r > 255 ? 255 : r);
                }
            }
        }
        g.putImageData(img, 0, 0);
        return cv;
    }

    function draw({ ctx: c, W, H, cam, zoom: z, world, opts }) {
        const x0 = Math.floor(cam.x - W / 2 / z) - 1, x1 = Math.ceil(cam.x + W / 2 / z) + 1, y0 = Math.floor(cam.y - H / 2 / z) - 1, y1 = Math.ceil(cam.y + H / 2 / z) + 1;
        const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
        const PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2;
        const inR = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

        // what is where: terrain per tile (as indexes into ids), your tiles and other settlements' tiles by index (found from their lists, not tile by tile)
        let ids, idx;
        if (world.terrainGrid) { const g = world.terrainGrid(x0, y0, w, h); ids = g.ids; idx = g.idx; }
        else { ids = []; idx = new Uint8Array(n); const seen = {}; for (let i = 0; i < n; i++) { const t = world.terrainAt(x0 + i % w, y0 + ((i / w) | 0)); if (seen[t] === undefined) { seen[t] = ids.length; ids.push(t); } idx[i] = seen[t]; } }
        const TDs = ids.map(id => world.terrain(id)), isW = TDs.map(t => !!t.water), O = new Array(n).fill(null), F = new Array(n).fill(null), ol = [], fl = [];
        if (world.owned) { for (const t of world.owned()) if (inR(t.x, t.y)) { O[(t.y - y0) * w + (t.x - x0)] = t; ol.push(t); } }
        else for (let i = 0; i < n; i++) { const t = world.tile(x0 + i % w, y0 + ((i / w) | 0)); if (t) { O[i] = t; ol.push(t); } }
        if (world.foreignList) { for (const f of world.foreignList()) if (inR(f.x, f.y)) { const i = (f.y - y0) * w + (f.x - x0); if (!O[i]) { F[i] = f; fl.push(f); } } }
        else if (world.foreign) for (let i = 0; i < n; i++) if (!O[i]) { const f = world.foreign(x0 + i % w, y0 + ((i / w) | 0)); if (f) { F[i] = f; fl.push(Object.assign({ x: x0 + i % w, y: y0 + ((i / w) | 0) }, f)); } }
        const own = (x, y) => !!(inR(x, y) ? O[(y - y0) * w + (x - x0)] : world.tile(x, y));
        const detail = z >= 9, rich = z >= 16, shadowsOn = opts.shadows;
        // the same per-tile data on a grid with a one-tile border (stride pw), the edge tiles standing in for what lies beyond, so neighbours are index offsets
        const pw = w + 2, ph = h + 2, np = pw * ph, P = (tx, ty) => (ty + 1) * pw + tx + 1, idxp = new Uint8Array(np), wp = new Uint8Array(np), OFF8 = [-pw - 1, -pw, -pw + 1, -1, 1, pw - 1, pw, pw + 1];
        for (let ty = -1; ty <= h; ty++) { const sy = Math.min(h - 1, Math.max(0, ty)) * w, row = (ty + 1) * pw; for (let tx = -1; tx <= w; tx++) idxp[row + tx + 1] = idx[sy + Math.min(w - 1, Math.max(0, tx))]; }
        let anyWater = false; for (let p = 0; p < np; p++) if (isW[idxp[p]]) { wp[p] = 1; anyWater = true; }
        const TC = TDs.map(t => rgb(t.color));

        c.fillStyle = "#0b0d10"; c.fillRect(0, 0, W, H);

        // 1) ground
        const vary = opts.texture ? 0.12 : 0, grain = opts.texture ? 0.05 : 0;
        let S = z >= 36 ? 6 : z >= 18 ? 4 : z >= 9 ? 3 : 2; while (S > 1 && n * S * S > 2500000) S--;
        let groundDone = false;
        if (opts.soft !== false && world.layer) {
            const R = new Float32Array(np), G = new Float32Array(np), B = new Float32Array(np), landOn = new Uint8Array(np);
            for (let ty = -1; ty <= h; ty++) for (let tx = -1; tx <= w; tx++) {
                const p = P(tx, ty);
                if (wp[p]) { R[p] = SANDRGB[0]; G[p] = SANDRGB[1]; B[p] = SANDRGB[2]; continue; }
                const c3 = TC[idxp[p]], f = 1 - vary / 2 + vary * hash(x0 + tx, y0 + ty, 1); R[p] = c3[0] * f; G[p] = c3[1] * f; B[p] = c3[2] * f;
            }
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
                const p = P(tx, ty); if (!wp[p]) { landOn[p] = 1; continue; }
                let r = 0, g = 0, b = 0, k = 0; // water beside land takes on the average of that land, so the water's blue never bleeds into the shore
                for (let q = 0; q < 8; q++) { const j = p + OFF8[q]; if (!wp[j]) { r += R[j]; g += G[j]; b += B[j]; k++; } }
                if (k) { landOn[p] = 1; R[p] = r / k; G[p] = g / k; B[p] = b / k; }
            }
            const cv = blendBitmap(world, S, w, h, x0, y0, R, G, B, landOn, grain);
            if (cv) { c.imageSmoothingEnabled = true; if (c.imageSmoothingQuality !== undefined) c.imageSmoothingQuality = "medium"; c.drawImage(cv, PX(x0), PY(y0), w * z, h * z); groundDone = true; }
        }
        if (!groundDone) { // no bitmap available: one colour per tile
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) { const p = P(tx, ty); if (wp[p]) continue; c.fillStyle = shade(TDs[idxp[p]].color, 1 - vary / 2 + vary * hash(x0 + tx, y0 + ty, 1)); c.fillRect(PX(x0 + tx), PY(y0 + ty), z + 0.6, z + 0.6); }
        }

        // clay banks and plowed fields sit on the ground
        if (detail) {
            const clay = ids.map(id => id === "claybank");
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
                const i = ty * w + tx; if (!clay[idx[i]]) continue; const px = PX(x0 + tx), py = PY(y0 + ty);
                c.fillStyle = shade("#a0623a", 0.85); c.beginPath(); c.ellipse(px + z * 0.5, py + z * 0.55, z * 0.42, z * 0.28, 0, 0, 7); c.fill();
                c.fillStyle = shade("#b8764a", 1); c.beginPath(); c.ellipse(px + z * 0.45, py + z * 0.5, z * 0.3, z * 0.18, 0, 0, 7); c.fill();
                if (z >= 18) { c.strokeStyle = "rgba(60,30,10,.35)"; c.lineWidth = 1; c.beginPath(); c.moveTo(px + z * 0.3, py + z * 0.45); c.lineTo(px + z * 0.5, py + z * 0.55); c.lineTo(px + z * 0.62, py + z * 0.5); c.stroke(); }
            }
        }
        for (const o of ol.concat(fl)) { // plowed rows
            if (!o.b || !FIELD[o.b]) continue; const px = PX(o.x), py = PY(o.y);
            c.fillStyle = FIELD[o.b][0]; c.fillRect(px + z * 0.06, py + z * 0.06, z * 0.88, z * 0.88);
            c.strokeStyle = FIELD[o.b][1]; c.lineWidth = Math.max(1, z * 0.06); c.beginPath();
            for (let k = 1; k < 5; k++) { c.moveTo(px + z * 0.08, py + z * (0.06 + 0.176 * k)); c.lineTo(px + z * 0.92, py + z * (0.06 + 0.176 * k)); }
            c.stroke();
        }

        // 2) water: a sandy shore band, then the water's own bitmap seen through the rounded outline of all water tiles, so coastlines read as smooth curves
        if (anyWater) {
            const rpath = (x, y, sz, rr) => { c.moveTo(x + rr[0], y); c.arcTo(x + sz, y, x + sz, y + sz, rr[1]); c.arcTo(x + sz, y + sz, x, y + sz, rr[2]); c.arcTo(x, y + sz, x, y, rr[3]); c.arcTo(x, y, x + sz, y, rr[0]); c.closePath(); };
            const R = z * 0.5, pad = z * 0.14, rr = [0, 0, 0, 0];
            const radii = (tx, ty) => { const p = P(tx, ty), N = wp[p - pw], E = wp[p + 1], Sx = wp[p + pw], Wt = wp[p - 1]; rr[0] = !N && !Wt ? R : 0; rr[1] = !N && !E ? R : 0; rr[2] = !Sx && !E ? R : 0; rr[3] = !Sx && !Wt ? R : 0; return rr; };
            // the outline of the water: its tiles (runs of interior tiles are single rectangles), each convex corner rounded off, and each concave one (a bank poking into the water) rounded by a small
            // fillet cut from the land tile's corner. The sand band is that outline stroked, so it follows every curve; the water is then drawn clipped to the outline.
            const fillet = (vx, vy, sx, sy) => { const r = R, cx = vx + sx * r, cy = vy + sy * r, p2x = vx, p2y = vy + sy * r, p1x = vx + sx * r, p1y = vy; c.moveTo(vx, vy); c.lineTo(p2x, p2y); c.arc(cx, cy, r, Math.atan2(p2y - cy, p2x - cx), Math.atan2(p1y - cy, p1x - cx), (p2x - cx) * (p1y - cy) - (p2y - cy) * (p1x - cx) < 0); c.closePath(); };
            c.save(); c.beginPath();
            for (let ty = 0; ty < h; ty++) {
                let run = -1;
                const flush = tx => { if (run >= 0) { c.rect(PX(x0 + run) - 0.3, PY(y0 + ty) - 0.3, (tx - run) * z + 0.6, z + 0.6); run = -1; } };
                for (let tx = 0; tx < w; tx++) {
                    const p = P(tx, ty);
                    if (!wp[p]) { // land: round any corner where water lies on both sides and on the diagonal
                        flush(tx); const px = PX(x0 + tx), py = PY(y0 + ty), N = wp[p - pw], Sx = wp[p + pw], E = wp[p + 1], Wt = wp[p - 1];
                        if (N && E && wp[p - pw + 1]) fillet(px + z, py, -1, 1); if (N && Wt && wp[p - pw - 1]) fillet(px, py, 1, 1);
                        if (Sx && E && wp[p + pw + 1]) fillet(px + z, py + z, -1, -1); if (Sx && Wt && wp[p + pw - 1]) fillet(px, py + z, 1, -1);
                        continue;
                    }
                    const q = radii(tx, ty);
                    if (q[0] || q[1] || q[2] || q[3]) { flush(tx); rpath(PX(x0 + tx) - 0.3, PY(y0 + ty) - 0.3, z + 0.6, q); } else if (run < 0) run = tx;
                }
                flush(w);
            }
            c.globalAlpha = 0.9; c.strokeStyle = SAND; c.lineWidth = pad * 2; c.lineJoin = "round"; c.stroke(); c.globalAlpha = 1; c.lineJoin = "miter";
            c.clip();
            // depth: 1 beside land, 2 one tile further out, 3 beyond; the colour deepens with it
            const dep = new Uint8Array(np), WR = new Float32Array(np), WG = new Float32Array(np), WB = new Float32Array(np), wOn = new Uint8Array(np);
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) { const p = P(tx, ty); if (!wp[p]) continue; for (let q = 0; q < 8; q++) if (!wp[p + OFF8[q]]) { dep[p] = 1; break; } }
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) { const p = P(tx, ty); if (!wp[p] || dep[p]) continue; let d = 3; for (let q = 0; q < 8; q++) if (dep[p + OFF8[q]] === 1) { d = 2; break; } dep[p] = d; }
            for (let ty = -1; ty <= h; ty++) for (let tx = -1; tx <= w; tx++) {
                const p = P(tx, ty); if (!wp[p]) continue; const c3 = TC[idxp[p]], f = WATER_LEVEL[(dep[p] || 3) - 1] * (0.97 + 0.06 * hash(x0 + tx, y0 + ty, 12));
                WR[p] = c3[0] * f; WG[p] = c3[1] * f; WB[p] = c3[2] * f; wOn[p] = 1;
            }
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) { // land beside water takes the water's colour, so the shore does not pull the water towards green
                const p = P(tx, ty); if (wp[p]) continue; let r = 0, g = 0, b = 0, k = 0;
                for (let q = 0; q < 8; q++) { const j = p + OFF8[q]; if (wp[j]) { r += WR[j]; g += WG[j]; b += WB[j]; k++; } }
                if (k) { WR[p] = r / k; WG[p] = g / k; WB[p] = b / k; wOn[p] = 1; }
            }
            const wcv = world.layer && opts.soft !== false ? blendBitmap(world, Math.min(S, 3), w, h, x0, y0, WR, WG, WB, wOn, opts.texture ? 0.03 : 0) : null;
            if (wcv) { c.imageSmoothingEnabled = true; c.drawImage(wcv, PX(x0), PY(y0), w * z, h * z); }
            else for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) { const p = P(tx, ty); if (!wp[p]) continue; c.fillStyle = shade(TDs[idxp[p]].color, WATER_LEVEL[dep[p] - 1]); c.fillRect(PX(x0 + tx) - 0.3, PY(y0 + ty) - 0.3, z + 0.6, z + 0.6); }
            if (rich) { // a few ripples, all in one stroke
                c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 1; c.beginPath();
                for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) if (wp[P(tx, ty)] && hash(x0 + tx, y0 + ty, 6) < 0.3) { const cx = PX(x0 + tx) + z * (0.3 + 0.4 * hash(x0 + tx, y0 + ty, 7)), cy = PY(y0 + ty) + z * (0.3 + 0.4 * hash(x0 + tx, y0 + ty, 8)); c.moveTo(cx + z * 0.12 * Math.cos(Math.PI * 1.1), cy + z * 0.12 * Math.sin(Math.PI * 1.1)); c.arc(cx, cy, z * 0.12, Math.PI * 1.1, Math.PI * 1.9); }
                c.stroke();
            }
            c.restore();
        }

        // 3) standing things, collected by row and sorted by baseline within it so nearer ones overlap farther ones; their shadows go down first, in one fill
        const rows = new Array(h).fill(null), shp = [], small = z < 12, tb = [[], [], []], pb = []; // below zoom 12 trees and peaks are a few pixels: they are batched by shade, unsorted and without shadows
        const add = (ty, o) => { (rows[ty] || (rows[ty] = [])).push(o); };
        const shadow = (cx, by, s) => { if (shadowsOn) shp.push(cx + s * 0.1, by, s * 0.32, s * 0.1); };
        const lists = [ol, fl];
        for (const L of lists) for (const o of L) { // [by, kind, cx, s, extra, id, px, py]
            if (!o.b || FIELD[o.b]) continue; const px = PX(o.x), py = PY(o.y), s = z * 0.82, cx = px + z * 0.5, by = py + z * 0.88;
            if (detail && z >= 14) { shadow(cx, by, s * 1.1); add(o.y - y0, [by, 0, cx, s, 0, o.b, px, py]); } else add(o.y - y0, [by, 4, cx, s, 0, o.b, px, py]);
        }
        if (detail && opts.scenery) {
            const kind = ids.map(id => id === "forest" ? 1 : id === "hills" ? 2 : id === "orebed" ? 3 : 0);
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
                const i = ty * w + tx, k = kind[idx[i]]; if (!k) continue;
                const x = x0 + tx, y = y0 + ty, px = PX(x), py = PY(y), o = O[i] || F[i], free = !(o && o.b);
                if (k === 1 && small) { const cnt = (hash(x, y, 10) > 0.55 ? 3 : 2) - (free ? 0 : 1); for (let q = 0; q < cnt; q++) { const v = hash(x, y, 20 + q), f = 0.9 + 0.2 * ((v * 47.3) % 1); tb[f < 0.97 ? 0 : f < 1.03 ? 1 : 2].push(px + z * (0.2 + 0.6 * v), py + z * (0.45 + 0.5 * ((v * 13.7) % 1)), z * (0.85 + 0.3 * ((v * 29.1) % 1))); } } // one hash a tree is enough at this size
                else if (k === 1) { const cnt = (hash(x, y, 10) > 0.55 ? 3 : 2) - (free ? 0 : 1); for (let q = 0; q < cnt; q++) { const cx = px + z * (0.2 + 0.6 * hash(x, y, 20 + q)), by = py + z * (0.45 + 0.5 * hash(x, y, 30 + q)), s = z * (0.85 + 0.3 * hash(x, y, 40 + q)), f = 0.9 + 0.2 * hash(x, y, 50 + q); shadow(cx, by, s); add(ty, [by, 1, cx, s, f]); } }
                else {
                    const cnt = k === 3 ? 1 : (hash(x, y, 11) > 0.6 ? 2 : 1), k0 = k === 3 ? 0.75 : 1;
                    for (let q = 0; q < cnt; q++) { const cx = px + z * (cnt === 1 ? 0.5 : 0.3 + 0.4 * q), by = py + z * (0.62 + 0.3 * hash(x, y, 60 + q)), s = z * k0 * (0.95 + 0.35 * hash(x, y, 70 + q)); if (small) pb.push(cx, by, s); else { shadow(cx, by, s * 1.2); add(ty, [by, 2, cx, s, s > z * 1.15 ? 1 : 0]); } }
                    if (k === 3 && !small) for (let q = 0; q < 3; q++) { const cx = px + z * (0.2 + 0.6 * hash(x, y, 80 + q)), by = py + z * (0.75 + 0.2 * hash(x, y, 90 + q)); add(ty, [by, 3, cx, z * 0.07, 0]); }
                }
            }
        }
        if (small) {
            for (let b = 0; b < 3; b++) { const L = tb[b]; if (!L.length) continue; c.fillStyle = shade("#2f6f3a", [0.82, 0.9, 0.98][b]); c.beginPath(); for (let i = 0; i < L.length; i += 3) { const cx = L[i], by = L[i + 1], s = L[i + 2]; c.moveTo(cx, by - s * 0.95); c.lineTo(cx + s * 0.34, by - s * 0.1); c.lineTo(cx - s * 0.34, by - s * 0.1); c.closePath(); } c.fill(); }
            if (pb.length) {
                c.fillStyle = "#8f97a3"; c.beginPath(); for (let i = 0; i < pb.length; i += 3) { const cx = pb[i], by = pb[i + 1], s = pb[i + 2]; c.moveTo(cx, by - s * 0.9); c.lineTo(cx - s * 0.5, by); c.lineTo(cx + s * 0.06, by); c.closePath(); } c.fill();
                c.fillStyle = "#666e7b"; c.beginPath(); for (let i = 0; i < pb.length; i += 3) { const cx = pb[i], by = pb[i + 1], s = pb[i + 2]; c.moveTo(cx, by - s * 0.9); c.lineTo(cx + s * 0.06, by); c.lineTo(cx + s * 0.5, by); c.closePath(); } c.fill();
            }
        }
        if (shp.length) { c.fillStyle = "rgba(0,0,0,.22)"; c.beginPath(); for (let i = 0; i < shp.length; i += 4) { c.moveTo(shp[i] + shp[i + 2], shp[i + 1]); c.ellipse(shp[i], shp[i + 1], shp[i + 2], shp[i + 3], 0, 0, 7); c.closePath(); } c.fill(); }
        const tri = (ax, ay, bx, by, cx, cy) => { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(cx, cy); c.closePath(); c.fill(); };
        const ell = (x, y, rx, ry, fill) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); };
        c.imageSmoothingEnabled = true;
        for (let ty = 0; ty < h; ty++) {
            const L = rows[ty]; if (!L) continue; L.sort((a, b) => a[0] - b[0]);
            for (const o of L) {
                const by = o[0], cx = o[2], s = o[3];
                if (o[1] === 1) { // pine: a stamped variant (six shades), or drawn directly where no bitmap can be made
                    const f = o[4], v = Math.min(5, Math.max(0, Math.round((f - 0.9) / 0.2 * 5))), k = s / z, SW = z * 1.2, SH = z * 1.3;
                    const sp = sprite(world, `pine|${z}|${rich ? 1 : 0}|${v}|${dprOf()}`, SW, SH, g => paintPine(g, SW / 2, SH - 1, z, 0.9 + v * 0.04, rich));
                    if (sp) c.drawImage(sp.cv, cx - sp.w * k / 2, by - (SH - 1) * k, sp.w * k, sp.h * k); else paintPine(c, cx, by, s, f, rich);
                } else if (o[1] === 2) { // peak
                    const snow = o[4] && rich ? 1 : 0, k = s / z, SW = z * 1.4, SH = z * 1.3;
                    const sp = sprite(world, `peak|${z}|${snow}|${dprOf()}`, SW, SH, g => paintPeak(g, SW / 2, SH - 1, z, snow));
                    if (sp) c.drawImage(sp.cv, cx - sp.w * k / 2, by - (SH - 1) * k, sp.w * k, sp.h * k); else paintPeak(c, cx, by, s, snow);
                } else if (o[1] === 3) { ell(cx, by, s, s * 0.75, "#c2703a"); if (rich) ell(cx - s * 0.3, by - s * 0.25, s * 0.4, s * 0.28, "#e7a66a"); }
                else if (o[1] === 4) { c.fillStyle = o[5] === "center" ? "#efe6cf" : roofOf(o[5]); c.fillRect(o[6] + z * 0.2, o[7] + z * 0.2, z * 0.6, z * 0.6); }
                else { // building
                    const id = o[5];
                    if (id === "center") { // town centre: striped tent with a flag
                        c.fillStyle = "#efe6cf"; tri(cx, by - s * 0.95, cx + s * 0.55, by, cx - s * 0.55, by); c.fillStyle = "#b9412f"; tri(cx, by - s * 0.95, cx + s * 0.18, by, cx - s * 0.18, by);
                        c.strokeStyle = "#4a3426"; c.lineWidth = Math.max(1, s * 0.04); c.beginPath(); c.moveTo(cx, by - s * 0.95); c.lineTo(cx, by - s * 1.2); c.stroke();
                        c.fillStyle = "#d9a21a"; c.fillRect(cx, by - s * 1.2, s * 0.22, s * 0.13);
                    } else {
                        c.fillStyle = "#e3d4b0"; c.fillRect(cx - s * 0.36, by - s * 0.42, s * 0.72, s * 0.42); c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(cx, by - s * 0.42, s * 0.36, s * 0.42);
                        c.fillStyle = roofOf(id); tri(cx - s * 0.5, by - s * 0.4, cx, by - s * 0.9, cx + s * 0.5, by - s * 0.4); c.fillStyle = "rgba(255,255,255,.12)"; tri(cx - s * 0.5, by - s * 0.4, cx, by - s * 0.9, cx, by - s * 0.4);
                        c.fillStyle = "#4a3426"; c.fillRect(cx - s * 0.07, by - s * 0.22, s * 0.14, s * 0.22);
                    }
                }
            }
        }

        // 4) territory: dim what nobody holds, glow along the border of what you do. Each is one path, so overlapping pixels are never darkened twice.
        c.fillStyle = "rgba(8,12,20,.36)"; c.beginPath(); c.rect(0, 0, W, H); // the whole picture, less the land someone holds (even-odd), so the cost follows the land held and not the land on screen
        for (let ty = 0; ty < h; ty++) {
            let run = -1;
            for (let tx = 0; tx <= w; tx++) {
                const held = tx < w && (O[ty * w + tx] || F[ty * w + tx]);
                if (held && run < 0) run = tx; else if (!held && run >= 0) { c.rect(PX(x0 + run), PY(y0 + ty), (tx - run) * z, z); run = -1; }
            }
        }
        c.fill("evenodd");
        const byPid = {}; for (const f of fl) (byPid[f.pid] || (byPid[f.pid] = [])).push(f); // neighbours: a wash of their colour, and a border where their land ends
        const fp = (x, y) => { const f = inR(x, y) ? F[(y - y0) * w + (x - x0)] : (world.foreign ? world.foreign(x, y) : null); return f ? f.pid : 0; };
        for (const pid in byPid) {
            const L = byPid[pid], col = L[0].color, [r, g, b] = rgb(col);
            c.fillStyle = `rgba(${r},${g},${b},.24)`; c.beginPath(); for (const f of L) c.rect(PX(f.x), PY(f.y), z + 0.6, z + 0.6); c.fill();
            c.beginPath();
            for (const f of L) { const px = PX(f.x), py = PY(f.y), x = f.x, y = f.y;
                if (fp(x, y - 1) !== f.pid) { c.moveTo(px, py); c.lineTo(px + z, py); } if (fp(x, y + 1) !== f.pid) { c.moveTo(px, py + z); c.lineTo(px + z, py + z); }
                if (fp(x - 1, y) !== f.pid) { c.moveTo(px, py); c.lineTo(px, py + z); } if (fp(x + 1, y) !== f.pid) { c.moveTo(px + z, py); c.lineTo(px + z, py + z); } }
            c.strokeStyle = col; c.lineWidth = 2; c.stroke();
        }
        if (opts.territory) {
            c.beginPath();
            for (const t of ol) { const x = t.x, y = t.y, px = PX(x), py = PY(y);
                if (!own(x, y - 1)) { c.moveTo(px, py); c.lineTo(px + z, py); } if (!own(x, y + 1)) { c.moveTo(px, py + z); c.lineTo(px + z, py + z); }
                if (!own(x - 1, y)) { c.moveTo(px, py); c.lineTo(px, py + z); } if (!own(x + 1, y)) { c.moveTo(px + z, py); c.lineTo(px + z, py + z); } }
            c.lineCap = "round"; c.strokeStyle = "rgba(134,239,172,.28)"; c.lineWidth = 6; c.stroke(); c.strokeStyle = "#bbf7d0"; c.lineWidth = 2; c.stroke(); c.lineCap = "butt";
        }

        // 5) interaction highlights: tiles you could claim are only ever next to your land, so look there rather than at every tile
        const moving = world.moving(), sel = world.selected();
        if (world.owned) {
            const seen = new Set(), dash = [];
            for (const t of ol) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const x = t.x + dx, y = t.y + dy; if (!inR(x, y)) continue; const i = (y - y0) * w + (x - x0); if (O[i] || seen.has(i)) continue; seen.add(i);
                if (world.claimable(x, y)) dash.push(PX(x), PY(y));
            }
            if (dash.length) { c.setLineDash([3, 3]); c.strokeStyle = "#f59e0b"; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < dash.length; i += 2) c.rect(dash[i] + 1, dash[i + 1] + 1, z - 2, z - 2); c.stroke(); c.setLineDash([]); }
        }
        if (moving) { c.strokeStyle = "#34d399"; c.lineWidth = 2; c.beginPath(); for (const t of ol) if (!t.b && world.allowed(moving, t.x, t.y)) c.rect(PX(t.x) + 1, PY(t.y) + 1, z - 2, z - 2); c.stroke(); }
        if (sel) { const p = String(sel).split(","); c.strokeStyle = "#f8fafc"; c.lineWidth = 2; c.strokeRect(PX(+p[0]) + 1, PY(+p[1]) + 1, z - 2, z - 2); }
    }

    return {
        name: "Painted", animated: false,
        options: [
            { id: "scenery", label: "Trees, mountains and ore", type: "bool", default: true },
            { id: "shadows", label: "Soft shadows", type: "bool", default: true },
            { id: "texture", label: "Ground variation", type: "bool", default: true },
            { id: "soft", label: "Soft biome edges and water depth", type: "bool", default: true },
            { id: "territory", label: "Territory outline", type: "bool", default: true }
        ],
        draw
    };
})();
