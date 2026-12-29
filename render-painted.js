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
// Options for light and life (see the options list at the foot): hill shading (relief from the terrain heights, lit from where the sun is, with soft shadow in the valleys), shadows cast away from the sun, oaks among the pines, taller and
// more varied buildings, cottages that spread round a town as its population grows, sun glints on the water, and, from world.atmosphere() and world.seasonAt(), the season (autumn colour, winter snow; by latitude on an
// Earth map). Zoomed in close (40 pixels a tile and more) trees, buildings and the ground get another level of detail: jagged pines, leafy oaks, windows and shingles, grass, flowers and pebbles. The time of day itself
// (the tint at night, the lights), the clouds, the smoke and the villagers are not drawn here: the game lays them over the cached picture, so a day passing never repaints the map.
(window.SettlementRenderers = window.SettlementRenderers || {}).painted = (() => {
    const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const hexRGB = new Map();
    const rgb = hex => { let v = hexRGB.get(hex); if (!v) hexRGB.set(hex, v = /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) : [128, 128, 128]); return v; };
    const SH = new Map(); // shade(hex, f) strings are asked for thousands of times with a few distinct values, so they are kept
    const shade = (hex, f) => { const q = Math.round(f * 50), key = hex + q; let v = SH.get(key); if (!v) { if (SH.size > 4000) SH.clear(); const k = a => Math.max(0, Math.min(255, Math.round(a * q / 50))), [r, g, b] = rgb(hex); SH.set(key, v = `rgb(${k(r)},${k(g)},${k(b)})`); } return v; };
    const ROOF = { hut: "#b4553a", storehouse: "#3b6fb5", granary: "#c9a14a", cabin: "#9c4a2f", kiln: "#d9622b", foundry: "#555d6b", stonehouse: "#8a8f98",
        townhouse: "#a8453a", library: "#7b5ea7", loom_house: "#3aa39a", hunting_lodge: "#6b4a2f", fishing_hut: "#2f7f9f" };
    const FIELD = { farm: ["#cdae4f", "#b3943a"], flax_field: ["#7fa3d6", "#5f86bd"] };
    // what a field looks like through its year (the phase ph, 0 to 1, of the place it is in): bare soil, shoots, ripening, ripe, stubble, bare again (white under snow); flax flowers blue in early summer
    const SOIL = ["#6a4a2e", "#563a22"], CROP = {
        farm: [[0, ...SOIL], [0.1, ...SOIL], [0.2, "#86a847", "#6b8c37"], [0.34, "#a9b04a", "#8d9438"], [0.5, "#cdae4f", "#b3943a"], [0.68, "#cdae4f", "#b3943a"], [0.76, "#b9a46a", "#9d8a55"], [0.86, ...SOIL], [1, ...SOIL]],
        flax_field: [[0, ...SOIL], [0.1, ...SOIL], [0.2, "#7ea040", "#628434"], [0.32, "#7fa3d6", "#5f86bd"], [0.5, "#7fa3d6", "#5f86bd"], [0.62, "#a89860", "#8a7c4a"], [0.78, "#8a7a52", "#716444"], [0.88, ...SOIL], [1, ...SOIL]] };
    const cropColours = (kind, se) => { // [fill, rows, stage] for a field of this kind in this season; stage: 0 bare, 1 shoots, 2 ripe, 3 stubble
        const T = CROP[kind]; if (!T || !se || se.ph === undefined) return [FIELD[kind][0], FIELD[kind][1], 2];
        const p = se.warm + se.snow + se.spring < 0.06 ? 0.5 : se.ph; let i = 1; while (i < T.length - 1 && T[i][0] < p) i++;
        const A = T[i - 1], B = T[i], u = Math.max(0, Math.min(1, (p - A[0]) / (B[0] - A[0] || 1))), m = (h1, h2) => { const a = rgb(h1), b = rgb(h2), sn = se.snow * 0.8, f = (j) => Math.round(mix(mix(a[j], b[j], u), [236, 242, 247][j], sn)); return `rgb(${f(0)},${f(1)},${f(2)})`; };
        return [m(A[1], B[1]), m(A[2], B[2]), p < 0.12 || p > 0.84 ? 0 : p < 0.4 ? 1 : p < 0.72 ? 2 : 3];
    };
    const roofOf = id => ROOF[id] || (ROOF[id] = `hsl(${Math.floor(hash(id.length, id.charCodeAt(0), 9) * 360)},45%,45%)`);
    const SAND = "#d8cb9f", SANDRGB = [216, 203, 159], DEEP = [38, 84, 130];
    const SUN_LIGHT = { dx: 0.34, dy: 0.26 }; // where shadows fall when the sun does not move (see atmosphere() in ui-map.js)
    const WATER_LEVEL = [1.16, 1.02, 0.88]; // water colour at 1, 2 and 3 or more tiles from land
    const KIND = { plain: 0, claybank: 0, forest: 1, hills: 2, orebed: 2, desert: 3, ice: 3 }; // how a terrain takes the seasons (anything else counts as plain)
    const TALL = { townhouse: 1.35, library: 1.5, stonehouse: 1.25, foundry: 1.2, kiln: 1.1 }, WIDE = { storehouse: 1.25, granary: 1.25, loom_house: 1.15, stonehouse: 1.1 }, CHIM = { foundry: 1, kiln: 1, stonehouse: 1 };
    const COT = ["#b4553a", "#a8453a", "#9c4a2f", "#c9a14a", "#7a4b34", "#8a6a3a"]; // roofs of the cottages round a town
    const mix = (a, b, t) => a + (b - a) * t, c255 = v => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    const AUTUMN = [196, 112, 36], BARE = [122, 110, 96], SNOWC = [236, 241, 247];
    const LF = new Map();
    function leaf(hex, f, se, hardy) { // a leaf colour for the season: autumn turns it, winter strips it; evergreens (hardy near 1) hardly change
        if (!se) return shade(hex, f);
        const key = hex + "|" + Math.round(f * 50) + "|" + se.ss + "|" + hardy; let v = LF.get(key); if (v) return v;
        const aw = se.warm * (1 - hardy) * 0.9, bare = se.snow * (1 - hardy) * 0.8; let [r, g, b] = rgb(hex);
        r = mix(r, AUTUMN[0], aw); g = mix(g, AUTUMN[1], aw); b = mix(b, AUTUMN[2], aw); r = mix(r, BARE[0], bare); g = mix(g, BARE[1], bare); b = mix(b, BARE[2], bare);
        if (LF.size > 600) LF.clear();
        LF.set(key, v = `rgb(${c255(r * f)},${c255(g * f)},${c255(b * f)})`); return v;
    }
    function seasonRGB(out, r, g, b, kind, se) { // land colour for the season (kind: 0 plain, 1 forest, 2 hills and ore, 3 desert and ice): autumn browns the grass, spring greens it, snow whitens it
        const aw = se.warm * [0.5, 0.42, 0.15, 0.06][kind], sn = se.snow * [0.8, 0.55, 0.65, 0.15][kind], sp = se.spring * (kind < 2 ? 0.1 : 0);
        r = mix(r, AUTUMN[0] * 0.85, aw); g = mix(g, AUTUMN[1] * 0.85, aw); b = mix(b, AUTUMN[2] * 0.85, aw);
        r = mix(r, SNOWC[0], sn); g = mix(g, SNOWC[1], sn); b = mix(b, SNOWC[2], sn);
        out[0] = r * (1 - sp * 0.3); out[1] = g * (1 + sp); out[2] = b * (1 - sp * 0.3);
    }
    const ellOn = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };

    // Trees and peaks come in a few look-alike variants, so each is painted once per zoom onto a small bitmap and then stamped (one drawImage) instead of being drawn again for every one.
    const dprOf = () => (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const SPR = new Map();
    function sprite(world, key, w, h, paint) { // a w x h (logical px) bitmap with the shape painted on it by paint(g), cached; null where the page cannot make one
        let e = SPR.get(key); if (e !== undefined) return e;
        const d = dprOf(), cv = world.layer ? world.layer(Math.ceil(w * d), Math.ceil(h * d)) : null;
        if (cv) { const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); paint(g); e = { cv, w: cv.width / d, h: cv.height / d }; } else e = null;
        if (SPR.size > 700) SPR.clear();
        SPR.set(key, e); return e;
    }
    const triOn = (g, ax, ay, bx, by, cx, cy) => { g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.closePath(); g.fill(); };
    function paintPine(g, cx, by, s, f, lv, se, v) { // lv: 0 a few strokes, 1 three tiers, 2 (close up) five jagged tiers on a barked trunk
        if (lv >= 2) {
            g.fillStyle = "#4e3320"; g.fillRect(cx - s * 0.045, by - s * 0.2, s * 0.09, s * 0.2); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(cx + s * 0.01, by - s * 0.2, s * 0.035, s * 0.2);
            g.strokeStyle = "rgba(0,0,0,.3)"; g.lineWidth = Math.max(1, s * 0.008); g.beginPath(); for (let k = 0; k < 4; k++) { const yy = by - s * (0.03 + 0.045 * k); g.moveTo(cx - s * 0.04, yy); g.lineTo(cx + s * 0.03, yy - s * 0.012); } g.stroke();
            const lean = ((v || 0) - 2.5) * s * 0.006;
            for (let k = 0; k < 5; k++) {
                const ty = by - s * 0.12 - k * s * 0.17, tw = s * (0.44 - k * 0.065), th = s * 0.3, n = k < 2 ? 9 : 7, zz = s * 0.03, x0 = cx + lean * k;
                g.fillStyle = leaf("#2f6f3a", f * (0.78 + k * 0.09), se, 0.9); g.beginPath(); g.moveTo(x0, ty - th); g.lineTo(x0 + tw, ty);
                for (let i = 1; i <= n; i++) g.lineTo(x0 + tw - 2 * tw * i / n, ty + (i % 2 ? zz : -zz * 0.2));
                g.closePath(); g.fill();
                g.fillStyle = "rgba(255,255,255,.1)"; triOn(g, x0, ty - th, x0, ty, x0 - tw, ty); g.fillStyle = "rgba(0,0,0,.14)"; triOn(g, x0, ty - th, x0 + tw, ty, x0, ty);
                g.strokeStyle = "rgba(0,0,0,.16)"; g.lineWidth = Math.max(1, s * 0.007); g.beginPath(); for (let j = 1; j < 4; j++) { g.moveTo(x0, ty - th * 0.9); g.lineTo(x0 - tw * (0.3 * j - 0.3) + tw * 0.05, ty - th * 0.1 * j); } g.stroke();
                if (se && se.snow > 0.15) { g.fillStyle = `rgba(244,247,250,${(se.snow * 0.85).toFixed(2)})`; triOn(g, x0, ty - th, x0 + tw * 0.55, ty - th * 0.4, x0 - tw * 0.55, ty - th * 0.4); }
            }
        } else if (lv) {
            g.fillStyle = "#5a3c24"; g.fillRect(cx - s * 0.04, by - s * 0.16, s * 0.08, s * 0.16);
            for (let k = 0; k < 3; k++) { const ty = by - s * 0.1 - k * s * 0.22, tw = s * (0.42 - k * 0.08), th = s * 0.36; g.fillStyle = leaf("#2f6f3a", f * (0.82 + k * 0.14), se, 0.9); triOn(g, cx, ty - th, cx + tw, ty, cx - tw, ty); g.fillStyle = "rgba(255,255,255,.09)"; triOn(g, cx, ty - th, cx, ty, cx - tw, ty);
                if (se && se.snow > 0.15) { g.fillStyle = `rgba(244,247,250,${(se.snow * 0.85).toFixed(2)})`; triOn(g, cx, ty - th, cx + tw * 0.55, ty - th * 0.4, cx - tw * 0.55, ty - th * 0.4); } }
        } else { g.fillStyle = leaf("#2f6f3a", f * 0.86, se, 0.9); triOn(g, cx, by - s * 0.62, cx + s * 0.4, by - s * 0.1, cx - s * 0.4, by - s * 0.1); g.fillStyle = leaf("#2f6f3a", f * 1.04, se, 0.9); triOn(g, cx, by - s * 0.98, cx + s * 0.3, by - s * 0.42, cx - s * 0.3, by - s * 0.42);
            if (se && se.snow > 0.15) { g.fillStyle = `rgba(244,247,250,${(se.snow * 0.8).toFixed(2)})`; triOn(g, cx, by - s * 0.98, cx + s * 0.16, by - s * 0.7, cx - s * 0.16, by - s * 0.7); } }
    }
    function paintOak(g, cx, by, s, f, lv, se, v) { // a round-crowned tree: it turns in autumn and stands bare in winter; close up (lv 2) the crown is a heap of leaf clusters on a forked trunk
        const col = m => leaf("#4a8f3c", f * m, se, 0), bare = se && se.snow > 0.5, sd = (v || 0) + 7;
        if (lv >= 2) {
            g.fillStyle = "#5a3c24"; g.beginPath(); g.moveTo(cx - s * 0.075, by); g.lineTo(cx - s * 0.04, by - s * 0.34); g.lineTo(cx + s * 0.04, by - s * 0.34); g.lineTo(cx + s * 0.08, by); g.closePath(); g.fill();
            g.fillStyle = "rgba(0,0,0,.22)"; g.beginPath(); g.moveTo(cx + s * 0.015, by); g.lineTo(cx + s * 0.015, by - s * 0.34); g.lineTo(cx + s * 0.04, by - s * 0.34); g.lineTo(cx + s * 0.08, by); g.closePath(); g.fill();
            g.strokeStyle = "#5a3c24"; g.lineWidth = Math.max(1.5, s * 0.045); g.lineCap = "round"; g.beginPath(); g.moveTo(cx, by - s * 0.3); g.lineTo(cx - s * 0.2, by - s * 0.58); g.moveTo(cx, by - s * 0.3); g.lineTo(cx + s * 0.22, by - s * 0.62); g.moveTo(cx, by - s * 0.36); g.lineTo(cx + s * 0.02, by - s * 0.72); g.stroke();
            if (bare) { g.lineWidth = Math.max(1, s * 0.022); g.beginPath(); for (let i = 0; i < 9; i++) { const a = -2.6 + i * 0.65 + hash(sd, i, 3) * 0.3, r = s * (0.28 + 0.14 * hash(sd, i, 4)); g.moveTo(cx + Math.cos(a) * s * 0.1, by - s * 0.55 + Math.sin(a) * s * 0.08); g.lineTo(cx + Math.cos(a) * r, by - s * 0.58 + Math.sin(a) * r * 0.85); } g.stroke(); }
            g.lineCap = "butt";
            const N = bare ? 8 : 20; g.globalAlpha = bare ? 0.4 : 1;
            for (let i = 0; i < N; i++) { // clusters from the low, dark ones to the high, bright ones
                const t = i / (N - 1), x = cx + (hash(sd, i, 1) - 0.5) * s * (0.62 - 0.22 * t), y = by - s * (0.4 + 0.36 * t) + (hash(sd, i, 2) - 0.5) * s * 0.06, r = s * (0.1 + 0.08 * hash(sd, i, 5));
                g.fillStyle = col(0.7 + 0.5 * t); ellOn(g, x, y, r * 1.15, r); g.fillStyle = col(0.86 + 0.5 * t); ellOn(g, x - r * 0.25, y - r * 0.28, r * 0.62, r * 0.5);
            }
            if (!bare) { g.fillStyle = col(1.38); for (let i = 0; i < 16; i++) ellOn(g, cx + (hash(sd, i, 8) - 0.5) * s * 0.5, by - s * (0.46 + 0.3 * hash(sd, i, 9)), s * 0.018, s * 0.014); }
            g.globalAlpha = 1;
            if (se && se.snow > 0.15) { g.fillStyle = `rgba(244,247,250,${(se.snow * 0.8).toFixed(2)})`; ellOn(g, cx, by - s * 0.84, s * 0.24, s * 0.07); }
            return;
        }
        g.fillStyle = "#5a3c24"; g.fillRect(cx - s * 0.05, by - s * 0.32, s * 0.1, s * 0.32);
        if (bare && lv) { g.strokeStyle = "#5a3c24"; g.lineWidth = Math.max(1, s * 0.05); g.beginPath(); g.moveTo(cx, by - s * 0.3); g.lineTo(cx - s * 0.22, by - s * 0.62); g.moveTo(cx, by - s * 0.3); g.lineTo(cx + s * 0.22, by - s * 0.64); g.moveTo(cx, by - s * 0.4); g.lineTo(cx, by - s * 0.74); g.stroke(); }
        g.globalAlpha = bare ? 0.5 : 1;
        g.fillStyle = col(0.78); ellOn(g, cx - s * 0.17, by - s * 0.44, s * 0.26, s * 0.22); ellOn(g, cx + s * 0.17, by - s * 0.44, s * 0.26, s * 0.22);
        g.fillStyle = col(1); ellOn(g, cx, by - s * 0.62, s * 0.3, s * 0.27);
        if (lv) { g.fillStyle = col(1.18); ellOn(g, cx - s * 0.08, by - s * 0.7, s * 0.14, s * 0.11); }
        g.globalAlpha = 1;
        if (se && se.snow > 0.15) { g.fillStyle = `rgba(244,247,250,${(se.snow * 0.8).toFixed(2)})`; ellOn(g, cx, by - s * 0.82, s * 0.22, s * 0.07); }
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
        const detail = z >= 9, rich = z >= 16, lush = z >= 40, lv = lush ? 2 : rich ? 1 : 0, shadowsOn = opts.shadows;
        const A = world.atmosphere ? world.atmosphere() : null, se = A && A.season || null, sun = shadowsOn && opts.sunshadows !== false && A ? A.sh : null, tall = opts.tall !== false, ssk = se ? se.ss : 0, gi = opts.glint !== false && A && A.sh ? Math.min(1, (A.sunE || 0.55) * 1.3) : 0;
        // the same per-tile data on a grid with a one-tile border (stride pw), the edge tiles standing in for what lies beyond, so neighbours are index offsets
        const pw = w + 2, ph = h + 2, np = pw * ph, P = (tx, ty) => (ty + 1) * pw + tx + 1, idxp = new Uint8Array(np), wp = new Uint8Array(np), OFF8 = [-pw - 1, -pw, -pw + 1, -1, 1, pw - 1, pw, pw + 1];
        for (let ty = -1; ty <= h; ty++) { const sy = Math.min(h - 1, Math.max(0, ty)) * w, row = (ty + 1) * pw; for (let tx = -1; tx <= w; tx++) idxp[row + tx + 1] = idx[sy + Math.min(w - 1, Math.max(0, tx))]; }
        let anyWater = false; for (let p = 0; p < np; p++) if (isW[idxp[p]]) { wp[p] = 1; anyWater = true; }
        // the season on each row of tiles (it follows latitude on an Earth map; elsewhere it is one value), and the light the hill shading takes: from the sun as it stands (the way shadows fall), or from the north-west
        const seRow = new Array(h + 2); for (let ty = -1; ty <= h; ty++) seRow[ty + 1] = world.seasonAt ? world.seasonAt(y0 + ty) : se;
        const seC = world.seasonAt ? world.seasonAt(Math.round(cam.y)) : se;
        const LS = (opts.sunshadows !== false && A && A.sh) || SUN_LIGHT, lln = Math.hypot(LS.dx, LS.dy) || 1, LX = LS.dx / lln, LY = LS.dy / lln, RK = 0.7 * (0.8 + 0.4 * Math.min(2, lln / 0.45)), aoOn = opts.ao !== false;
        const RDS = opts.roads !== false && world.roads ? world.roads() : null, RT = RDS ? RDS.tiles : null; // the paths and roads (roads.js): tiles with the sides they leave by and how many routes use them
        const TC = TDs.map(t => rgb(t.color)), KD = TDs.map(t => KIND[t.id] || 0), SC = [0, 0, 0];
        const HV = TDs.map(t => t.water ? 0.42 : t.gen && t.gen.elev ? (t.gen.elev[0] + t.gen.elev[1]) / 2 : 0.5), relief = opts.relief !== false; // a height for each terrain, from its elevation range

        c.fillStyle = "#0b0d10"; c.fillRect(0, 0, W, H);

        // 1) ground
        const vary = opts.texture ? 0.12 : 0, grain = opts.texture ? 0.05 : 0;
        let S = z >= 140 ? 14 : z >= 90 ? 10 : z >= 54 ? 8 : z >= 36 ? 6 : z >= 18 ? 4 : z >= 9 ? 3 : 2; while (S > 1 && n * S * S > 2500000) S--;
        let groundDone = false;
        if (opts.soft !== false && world.layer) {
            const R = new Float32Array(np), G = new Float32Array(np), B = new Float32Array(np), landOn = new Uint8Array(np);
            for (let ty = -1; ty <= h; ty++) for (let tx = -1; tx <= w; tx++) {
                const p = P(tx, ty);
                if (wp[p]) { R[p] = SANDRGB[0]; G[p] = SANDRGB[1]; B[p] = SANDRGB[2]; continue; }
                const ii = idxp[p], c3 = TC[ii], f = 1 - vary / 2 + vary * hash(x0 + tx, y0 + ty, 1); let r = c3[0] * f, g = c3[1] * f, b = c3[2] * f;
                const sr = seRow[ty + 1]; if (sr) { seasonRGB(SC, r, g, b, KD[ii], sr); r = SC[0]; g = SC[1]; b = SC[2]; }
                if (relief && p > pw + 1 && p < np - pw - 1) { // light from the sun: ground that rises away from it faces it and is brighter, ground that falls away is darker (the slope is the Sobel gradient of the heights), and a tile lower than the average of its neighbours, a valley floor, is a little darker still
                    const hh = o => HV[idxp[p + o]];
                    const gx = ((hh(-pw + 1) + 2 * hh(1) + hh(pw + 1)) - (hh(-pw - 1) + 2 * hh(-1) + hh(pw - 1))) / 4, gy = ((hh(pw - 1) + 2 * hh(pw) + hh(pw + 1)) - (hh(-pw - 1) + 2 * hh(-pw) + hh(-pw + 1))) / 4;
                    let rf = 1 + RK * (gx * LX + gy * LY);
                    if (aoOn) { const d = (hh(-pw - 1) + hh(-pw) + hh(-pw + 1) + hh(-1) + hh(1) + hh(pw - 1) + hh(pw) + hh(pw + 1)) / 8 - HV[ii]; if (d > 0) rf *= 1 - Math.min(0.14, d * 0.45); }
                    rf = rf < 0.6 ? 0.6 : rf > 1.4 ? 1.4 : rf; r *= rf; g *= rf; b *= rf;
                }
                R[p] = r; G[p] = g; B[p] = b;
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
            if (!o.b || !FIELD[o.b]) continue; const px = PX(o.x), py = PY(o.y), [fill, rows, stage] = cropColours(o.b, seRow[o.y - y0 + 1] || seC);
            c.fillStyle = fill; c.fillRect(px + z * 0.06, py + z * 0.06, z * 0.88, z * 0.88);
            c.strokeStyle = rows; c.lineWidth = Math.max(1, z * 0.06); c.beginPath();
            for (let k = 1; k < 5; k++) { c.moveTo(px + z * 0.08, py + z * (0.06 + 0.176 * k)); c.lineTo(px + z * 0.92, py + z * (0.06 + 0.176 * k)); }
            c.stroke();
            if (rich && (stage === 1 || stage === 2 || stage === 3)) { // shoots, ripe heads or stubble along each row
                c.fillStyle = stage === 1 ? "rgba(70,120,44,.8)" : stage === 2 ? (o.b === "flax_field" ? "rgba(160,190,235,.9)" : "rgba(240,206,96,.9)") : "rgba(140,118,70,.7)"; c.beginPath();
                for (let k = 1; k < 5; k++) for (let j = 0; j < 7; j++) c.rect(px + z * (0.12 + 0.115 * j + 0.03 * hash(o.x, o.y, 20 + j + k)), py + z * (0.06 + 0.176 * k) - z * (stage === 3 ? 0.012 : 0.04), Math.max(1, z * 0.022), Math.max(1, z * (stage === 3 ? 0.02 : 0.05)));
                c.fill();
            }
            if (lush && stage === 3) { c.fillStyle = "#d8c070"; for (let q = 0; q < 2; q++) if (hash(o.x, o.y, 30 + q) < 0.6) { const bx = px + z * (0.25 + 0.5 * hash(o.x, o.y, 32 + q)), by = py + z * (0.3 + 0.45 * hash(o.x, o.y, 34 + q)); c.beginPath(); c.ellipse(bx, by, z * 0.09, z * 0.065, 0, 0, 6.2832); c.fill(); c.strokeStyle = "rgba(120,90,40,.6)"; c.lineWidth = Math.max(1, z * 0.012); c.beginPath(); c.moveTo(bx - z * 0.08, by); c.lineTo(bx + z * 0.08, by); c.stroke(); } } // hay bales after the harvest
        }

        // close up, the ground itself: grass blades, flowers in spring and summer, leaf litter under the trees, pebbles on the hills (a few strokes and dots a tile, in a handful of paths)
        if (lush && opts.groundcover !== false) {
            const per = Math.max(10, Math.min(34, Math.round(z / 6))), blades = [[], [], []], dots = [[], [], [], []], pebs = [], BC = [["#5f9140", "#4d7d34", "#74a64c"], ["#34592c", "#2d4d27", "#3f6a35"], ["#8a8a5a", "#76764a", "#9c9c6a"]], FLC = ["#f5e663", "#f08ab5", "#f4f4f0", "#b78ae8"], cold = seC && seC.snow > 0.5, bloom = !seC || (seC.warm < 0.3 && seC.snow < 0.2);
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
                const i = ty * w + tx, ii = idx[i]; if (isW[ii]) continue; const kd = KD[ii]; if (kd > 2 || ids[ii] === "claybank") continue;
                const o = O[i] || F[i]; if (o && o.b) continue; if (RT && RT.has(world.key(x0 + tx, y0 + ty))) continue; // nor on a road
                const x = x0 + tx, y = y0 + ty, px = PX(x), py = PY(y), cnt = kd === 2 ? per >> 1 : per;
                for (let q = 0; q < cnt; q++) {
                    const h1 = hash(x, y, 400 + q), h2 = hash(x, y, 500 + q), h3 = hash(x, y, 600 + q); if (cold && h3 < 0.7) continue;
                    const bx = px + z * (0.04 + 0.92 * h1), by = py + z * (0.08 + 0.88 * h2), ln = z * (0.035 + 0.05 * h3), lean = ((h1 * 7) % 1 - 0.5) * z * 0.05;
                    blades[Math.min(2, Math.floor(h3 * 3))].push(bx, by, bx + lean, by - ln);
                }
                if (kd === 0 && bloom && hash(x, y, 700) < 0.5) { const nf = 1 + (hash(x, y, 701) < 0.4 ? 1 : 0); for (let q = 0; q < nf; q++) dots[Math.floor(hash(x, y, 710 + q) * 4)].push(px + z * (0.1 + 0.8 * hash(x, y, 720 + q)), py + z * (0.15 + 0.75 * hash(x, y, 730 + q))); }
                if (kd === 2) for (let q = 0; q < 4; q++) pebs.push(px + z * (0.1 + 0.8 * hash(x, y, 740 + q)), py + z * (0.2 + 0.7 * hash(x, y, 750 + q)), z * (0.012 + 0.02 * hash(x, y, 760 + q)));
                else if (kd === 1) for (let q = 0; q < 3; q++) pebs.length < 20000 && pebs.push(px + z * (0.1 + 0.8 * hash(x, y, 770 + q)), py + z * (0.2 + 0.7 * hash(x, y, 780 + q)), -z * 0.012); // leaf litter (a negative size)
            }
            c.lineCap = "round"; c.lineWidth = Math.max(1, z * 0.011);
            for (let b = 0; b < 3; b++) { const L = blades[b]; if (!L.length) continue; c.strokeStyle = leaf(BC[0][b], 1, seC, 0.2); c.beginPath(); for (let i = 0; i < L.length; i += 4) { c.moveTo(L[i], L[i + 1]); c.lineTo(L[i + 2], L[i + 3]); } c.stroke(); }
            c.lineCap = "butt";
            for (let b = 0; b < 4; b++) { const L = dots[b]; if (!L.length) continue; c.fillStyle = FLC[b]; c.beginPath(); for (let i = 0; i < L.length; i += 2) { c.moveTo(L[i] + Math.max(1, z * 0.014), L[i + 1]); c.arc(L[i], L[i + 1], Math.max(1, z * 0.014), 0, 6.2832); } c.fill(); }
            if (pebs.length) { c.fillStyle = "rgba(120,116,108,.75)"; c.beginPath(); for (let i = 0; i < pebs.length; i += 3) if (pebs[i + 2] > 0) { c.moveTo(pebs[i] + pebs[i + 2], pebs[i + 1]); c.ellipse(pebs[i], pebs[i + 1], pebs[i + 2], pebs[i + 2] * 0.7, 0, 0, 6.2832); } c.fill();
                c.fillStyle = "rgba(92,62,34,.55)"; c.beginPath(); for (let i = 0; i < pebs.length; i += 3) if (pebs[i + 2] < 0) { const r = -pebs[i + 2]; c.moveTo(pebs[i] + r, pebs[i + 1]); c.ellipse(pebs[i], pebs[i + 1], r, r * 0.6, 0.5, 0, 6.2832); } c.fill(); }
        }

        // roads: a dark verge, the surface, and (close up) a strip of grass down the middle of a track. Each tile draws its half of every side the road leaves it by; the point on a shared side is jittered the same
        // way from both tiles, so the halves meet, and a tile with two sides is drawn as one curve through its middle, which rounds the corners. Where a tile and its neighbour differ in level, the side takes the wider.
        const rs = []; if (RT && z >= 5) for (const r of RDS.list) if (!r.br && r.x >= x0 - 1 && r.x <= x0 + w && r.y >= y0 - 1 && r.y <= y0 + h) rs.push(r);
        const ROADW = [0.14, 0.22, 0.32], lvl = r => r.t < 3 ? 0 : r.t < 8 ? 1 : 2, jt = (x, y, sd) => (hash(x, y, sd) - 0.5) * 0.24;
        const edgeP = (r, d) => d === 0 ? [PX(r.x) + z * (0.5 + jt(r.x, r.y, 803)), PY(r.y)] : d === 1 ? [PX(r.x + 1), PY(r.y) + z * (0.5 + jt(r.x + 1, r.y, 804))] : d === 2 ? [PX(r.x) + z * (0.5 + jt(r.x, r.y + 1, 803)), PY(r.y + 1)] : [PX(r.x), PY(r.y) + z * (0.5 + jt(r.x, r.y, 804))];
        const DIR4 = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
        const trace = L => {
            c.beginPath();
            for (const r of rs) {
                const ml = lvl(r), C = [PX(r.x) + z * (0.5 + 0.8 * jt(r.x, r.y, 801)), PY(r.y) + z * (0.5 + 0.8 * jt(r.x, r.y, 802))], E = [];
                for (let d = 0; d < 4; d++) if (r.m & DIR4[d][2]) { const nb = RT.get(world.key(r.x + DIR4[d][0], r.y + DIR4[d][1])); if (Math.max(ml, nb ? lvl(nb) : ml) === L) E.push(edgeP(r, d)); }
                if (E.length === 2) { c.moveTo(E[0][0], E[0][1]); c.quadraticCurveTo(C[0], C[1], E[1][0], E[1][1]); } else for (const e of E) { c.moveTo(C[0], C[1]); c.lineTo(e[0], e[1]); }
            }
        };
        if (rs.length) {
            const sn = seC ? seC.snow : 0, mix = (a, b, t) => a + (b - a) * t, tone = (r, g, b) => `rgb(${Math.round(mix(r, 236, sn * 0.85))},${Math.round(mix(g, 242, sn * 0.85))},${Math.round(mix(b, 247, sn * 0.85))})`;
            c.save(); c.lineCap = "round"; c.lineJoin = "round";
            for (let L = 0; L < 3; L++) { c.lineWidth = Math.max(1, z * ROADW[L] * 1.5); c.strokeStyle = sn > 0.5 ? "rgba(120,128,138,.35)" : "rgba(84,64,40,.36)"; trace(L); c.stroke(); }
            for (let L = 0; L < 3; L++) { c.lineWidth = Math.max(1, z * ROADW[L]); c.strokeStyle = [tone(188, 164, 122), tone(170, 140, 94), tone(156, 128, 88)][L]; trace(L); c.stroke(); }
            if (z >= 16) for (let L = 1; L < 3; L++) { c.lineWidth = Math.max(1, z * (L === 1 ? 0.045 : 0.07)); c.strokeStyle = L === 1 ? (sn > 0.4 ? "rgba(235,240,244,.7)" : "rgba(98,136,66,.6)") : "rgba(255,238,200,.2)"; trace(L); c.stroke(); }
            if (z >= 18) for (const l of RDS.lamps) if (l.x >= x0 && l.x < x0 + w && l.y >= y0 && l.y < y0 + h) { // a lamp post beside the road, its lantern lit by the night glow (drawLights)
                const px = PX(l.x + 0.5 + l.dx), py = PY(l.y + 0.5 + l.dy); c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(px, py, z * 0.06, z * 0.022, 0, 0, 6.2832); c.fill();
                c.strokeStyle = "#3a2d24"; c.lineWidth = Math.max(1, z * 0.02); c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - z * 0.3); c.stroke(); c.fillStyle = "#f2d58a"; c.fillRect(px - z * 0.03, py - z * 0.36, z * 0.06, z * 0.08);
            }
            c.restore();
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
                const sr = seRow[ty + 1]; if (sr && sr.snow > 0) { const ws = sr.snow * 0.2; WR[p] = mix(WR[p], 205, ws); WG[p] = mix(WG[p], 222, ws); WB[p] = mix(WB[p], 236, ws); } // a cold, pale sea in winter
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
            if (gi > 0.12) { // the sun's glitter on the water: a few short bright dashes on a share of the tiles, more of them the higher the sun
                c.strokeStyle = `rgba(255,248,224,${(0.55 * gi).toFixed(2)})`; c.lineWidth = Math.max(1, z * 0.022); c.lineCap = "round"; c.beginPath();
                for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) if (wp[P(tx, ty)] && hash(x0 + tx, y0 + ty, 13) < 0.5 * gi) for (let q = 0; q < 2; q++) { const cx = PX(x0 + tx) + z * (0.15 + 0.7 * hash(x0 + tx, y0 + ty, 14 + q)), cy = PY(y0 + ty) + z * (0.15 + 0.7 * hash(x0 + tx, y0 + ty, 16 + q)), ln = z * (0.05 + 0.06 * hash(x0 + tx, y0 + ty, 18 + q)); c.moveTo(cx - ln, cy); c.lineTo(cx + ln, cy); }
                c.stroke(); c.lineCap = "butt";
            }
            c.restore();
        }

        if (RT && z >= 5) { // bridges where a route crosses a river: shadow on the water, deck with planks (close up), rails
            for (const r of RDS.list) {
                if (!r.br || r.x < x0 - 1 || r.x > x0 + w || r.y < y0 - 1 || r.y > y0 + h) continue;
                const hz = ((r.m & 2) ? 1 : 0) + ((r.m & 8) ? 1 : 0) >= ((r.m & 1) ? 1 : 0) + ((r.m & 4) ? 1 : 0), px = PX(r.x), py = PY(r.y);
                const R = (a, b, ww, hh) => hz ? c.fillRect(px + z * a, py + z * b, z * ww, z * hh) : c.fillRect(px + z * b, py + z * a, z * hh, z * ww); // a rectangle across the tile or along it, whichever way the bridge runs
                c.fillStyle = "rgba(0,0,0,.22)"; R(-0.04, 0.38, 1.08, 0.4); c.fillStyle = "#8b6b44"; R(-0.04, 0.3, 1.08, 0.4);
                if (z >= 12) { c.strokeStyle = "rgba(50,34,20,.45)"; c.lineWidth = Math.max(1, z * 0.012); c.beginPath(); for (let k = 1; k < 8; k++) { const o = k / 8; if (hz) { c.moveTo(px + z * o, py + z * 0.3); c.lineTo(px + z * o, py + z * 0.7); } else { c.moveTo(px + z * 0.3, py + z * o); c.lineTo(px + z * 0.7, py + z * o); } } c.stroke(); }
                c.fillStyle = "#5b432b"; R(-0.04, 0.26, 1.08, 0.05); R(-0.04, 0.69, 1.08, 0.05);
            }
        }

        // 3) standing things, collected by row and sorted by baseline within it so nearer ones overlap farther ones; their shadows go down first, in one fill
        const rows = new Array(h).fill(null), shp = [], cast = [], small = z < 12, tb = [[], [], []], pb = []; // below zoom 12 trees and peaks are a few pixels: they are batched by shade, unsorted and without shadows
        const add = (ty, o) => { (rows[ty] || (rows[ty] = [])).push(o); };
        const shadow = (cx, by, s, hgt, wid) => { // a soft patch at the foot; with the sun on, also a shadow cast along it: a strip from the foot to where the top of an object hgt * s high would fall
            if (!shadowsOn) return;
            if (!sun || !hgt) { shp.push(cx + s * 0.1, by, s * 0.32, s * 0.1); return; }
            shp.push(cx, by, s * 0.3, s * 0.09);
            const L = s * hgt, tx = cx + sun.dx * L, ty = by + sun.dy * L, x0s = cx - wid, x1s = cx + wid, q0 = tx - wid * 0.6, q1 = tx + wid * 0.6;
            if ((x1s - x0s) * (ty - by) >= 0) cast.push(x0s, by, x1s, by, q1, ty, q0, ty); else cast.push(x1s, by, x0s, by, q0, ty, q1, ty); // every strip clockwise, so overlapping ones do not cancel out
            shp.push(tx, ty, wid * 0.85, wid * 0.55);
        };
        const lists = [ol, fl];
        for (const L of lists) for (const o of L) { // [by, kind, cx, s, extra, id, px, py]
            if (!o.b || FIELD[o.b]) continue; const px = PX(o.x), py = PY(o.y);
            // drawn to its footprint (size in gamedata, tiles). A long building is a row of parts; on a road tile it keeps to the corners, clear of the road
            const [bw, bh] = (world.building(o.b) || {}).size || (o.b === "center" ? [0.86, 0.86] : [0.5, 0.5]);
            const long = bw >= 2 * bh, ns = long && o.r && (world.tile(o.x, o.y - 1)?.r || world.tile(o.x, o.y + 1)?.r) && !(world.tile(o.x - 1, o.y)?.r || world.tile(o.x + 1, o.y)?.r);
            const fs = Math.min(long ? bh * 0.95 : bw, o.r ? 0.42 : 1) * 0.95;
            const spots = long ? (ns ? [[0.23, 0.45, fs], [0.23, 0.95, fs]] : [[0.25, o.r ? 0.42 : 0.72, fs], [0.75, o.r ? 0.42 : 0.72, fs]])
                : bw <= 0.34 && o.n > 1 ? [[0.23, 0.45, fs], [0.77, 0.95, fs], [0.77, 0.45, fs], [0.23, 0.95, fs]].slice(0, o.n)
                : o.r ? [[hash(o.x, o.y, 5) < 0.5 ? 0.23 : 0.77, 0.42, fs]]
                : [[0.5 + (hash(o.x, o.y, 6) - 0.5) * (1 - bw) * 0.6, Math.min(0.92, 0.55 + fs / 2), fs]];
            for (const [fx, fy, fs] of spots) { const s = z * fs, cx = px + z * fx, by = py + z * fy;
            if (detail && z >= 14) { shadow(cx, by, s * 1.1, 0.75 * (tall && TALL[o.b] || 1), s * 0.34 * (tall && WIDE[o.b] || 1)); add(o.y - y0, [by, 0, cx, s, 0, o.b, px, py]); } else add(o.y - y0, [by, 4, cx, s, 0, o.b, px, py]);
            }
        }
        if (detail && opts.scenery) {
            const kind = ids.map(id => id === "forest" ? 1 : id === "hills" ? 2 : id === "orebed" ? 3 : 0);
            const clear = (x, y) => { const tx = x - x0, ty = y - y0, i = ty * w + tx, o = tx >= 0 && ty >= 0 && tx < w && ty < h ? O[i] || F[i] : world.tile(x, y); return world.terrainAt(x, y) === "hills" && !(o && (o.b || o.r)) && !(RT && RT.has(world.key(x, y))); };
            const massif = (ax, ay) => hash(ax, ay, 65) < 0.75 && clear(ax, ay) && clear(ax + 1, ay) && clear(ax, ay + 1) && clear(ax + 1, ay + 1);
            for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
                const i = ty * w + tx, k = kind[idx[i]]; if (!k) continue;
                const x = x0 + tx, y = y0 + ty, px = PX(x), py = PY(y), o = O[i] || F[i], free = !(o && o.b);
                if (free && k < 3 && RT && RT.has(world.key(x, y))) continue; // the road goes through the wood
                if (k === 2) { // many 2 by 2 blocks of clear hills are drawn as one big mountain; blocks sit on even coordinates so they stay put while you pan
                    const ax = x - (x & 1), ay = y - (y & 1);
                    if (massif(ax, ay)) {
                        if (x === Math.max(ax, x0) && y === Math.max(ay, y0)) { const by = PY(ay) + z * 1.85; add(ty, [by, 2, PX(ax) + z, z * (1.9 + 0.3 * hash(ax, ay, 66)), hash(ax, ay, 12) > 0.3]); }
                        continue;
                    }
                }
                if (k === 1 && small) { const cnt = (hash(x, y, 10) > 0.55 ? 3 : 2) - (free ? 0 : 1); for (let q = 0; q < cnt; q++) { const v = hash(x, y, 20 + q), f = 0.9 + 0.2 * ((v * 47.3) % 1); tb[f < 0.97 ? 0 : f < 1.03 ? 1 : 2].push(px + z * (0.2 + 0.6 * v), py + z * (0.45 + 0.5 * ((v * 13.7) % 1)), z * (0.85 + 0.3 * ((v * 29.1) % 1))); } } // one hash a tree is enough at this size
                else if (k === 1) { const cnt = (hash(x, y, 10) > 0.55 ? 3 : 2) - (free ? 0 : 1); for (let q = 0; q < cnt; q++) { const cx = px + z * (0.2 + 0.6 * hash(x, y, 20 + q)), by = py + z * (0.45 + 0.5 * hash(x, y, 30 + q)), s = z * (0.85 + 0.3 * hash(x, y, 40 + q)), f = 0.9 + 0.2 * hash(x, y, 50 + q); const oak = tall && hash(x, y, 100 + q) < 0.4; shadow(cx, by, s, oak ? 0.85 : 1, s * (oak ? 0.24 : 0.17)); add(ty, [by, oak ? 6 : 1, cx, s, f]); } }
                else {
                    const cnt = k === 3 ? 1 : (hash(x, y, 11) > 0.6 ? 2 : 1), k0 = k === 3 ? 0.75 : 1;
                    for (let q = 0; q < cnt; q++) { const cx = px + z * (cnt === 1 ? 0.5 : 0.3 + 0.4 * q), by = py + z * (0.62 + 0.3 * hash(x, y, 60 + q)), s = z * k0 * (0.95 + 0.35 * hash(x, y, 70 + q)) * 1.12; if (small) pb.push(cx, by, s); else { shadow(cx, by, s * 1.2, 1.05, s * 0.3); add(ty, [by, 2, cx, s, s > z * 1.15 ? 1 : 0]); } }
                    if (k === 3 && !small) for (let q = 0; q < 3; q++) { const cx = px + z * (0.2 + 0.6 * hash(x, y, 80 + q)), by = py + z * (0.75 + 0.2 * hash(x, y, 90 + q)); add(ty, [by, 3, cx, z * 0.07, 0]); }
                }
            }
        }
        if (opts.village !== false && world.settlements && z >= 10) { // cottages on free, level ground round each town, thinning out with distance; how far they reach grows with the town's population (world.settlements)
            const SET = world.settlements(), ok = TDs.map(t => !t.water && t.id !== "forest" && t.id !== "hills" && t.id !== "orebed" && t.id !== "claybank" && t.id !== "ice");
            const SLOT = [[0.27, 0.56], [0.74, 0.5], [0.5, 0.94]];
            if (SET.length) for (const L of lists) for (const o of L) {
                if (o.b || !ok[idx[(o.y - y0) * w + (o.x - x0)]]) continue;
                const pid = o.pid || 0; let d = 1e9, r = 0; for (const t of SET) if (t.pid === pid) { const dd = Math.hypot(t.x - o.x, t.y - o.y); if (dd < d) { d = dd; r = t.r; } }
                const dens = 1 - d / (r + 1.5); if (dens <= 0) continue;
                const n = Math.min(3, Math.floor(3 * Math.pow(dens, 0.8) * (0.35 + 0.8 * hash(o.x, o.y, 300))));
                for (let q = 0; q < n; q++) {
                    const sl = SLOT[q], cx = PX(o.x) + z * (sl[0] + 0.08 * (hash(o.x, o.y, 310 + q) - 0.5)), by = PY(o.y) + z * sl[1], cs = z * 0.5 * (0.85 + 0.3 * hash(o.x, o.y, 320 + q));
                    if (z >= 14) shadow(cx, by, cs, 0.6, cs * 0.28);
                    add(o.y - y0, [by, 5, cx, cs, Math.floor(hash(o.x, o.y, 330 + q) * COT.length)]);
                }
            }
        }
        if (small) {
            const flush = i => { if (i % 300 === 297) { c.fill(); c.beginPath(); } }; // one path of thousands of triangles fills far slower than many short ones
            for (let b = 0; b < 3; b++) { const L = tb[b]; if (!L.length) continue; c.fillStyle = leaf("#2f6f3a", [0.82, 0.9, 0.98][b], seC, tall ? 0.5 : 0.9); c.beginPath(); for (let i = 0; i < L.length; i += 3) { const cx = L[i], by = L[i + 1], s = L[i + 2]; c.moveTo(cx, by - s * 0.95); c.lineTo(cx + s * 0.34, by - s * 0.1); c.lineTo(cx - s * 0.34, by - s * 0.1); flush(i); } c.fill(); }
            if (pb.length) {
                c.fillStyle = "#8f97a3"; c.beginPath(); for (let i = 0; i < pb.length; i += 3) { const cx = pb[i], by = pb[i + 1], s = pb[i + 2]; c.moveTo(cx, by - s * 0.9); c.lineTo(cx - s * 0.5, by); c.lineTo(cx + s * 0.06, by); flush(i); } c.fill();
                c.fillStyle = "#666e7b"; c.beginPath(); for (let i = 0; i < pb.length; i += 3) { const cx = pb[i], by = pb[i + 1], s = pb[i + 2]; c.moveTo(cx, by - s * 0.9); c.lineTo(cx + s * 0.06, by); c.lineTo(cx + s * 0.5, by); flush(i); } c.fill();
            }
        }
        if (shp.length || cast.length) { // one path and one fill, so shadows that overlap are not darkened twice
            c.fillStyle = "rgba(0,0,0,.22)"; c.beginPath();
            for (let i = 0; i < shp.length; i += 4) { c.moveTo(shp[i] + shp[i + 2], shp[i + 1]); c.ellipse(shp[i], shp[i + 1], shp[i + 2], shp[i + 3], 0, 0, 7); if (i % 400 === 396) { c.fill(); c.beginPath(); } }
            for (let i = 0; i < cast.length; i += 8) { c.moveTo(cast[i], cast[i + 1]); c.lineTo(cast[i + 2], cast[i + 3]); c.lineTo(cast[i + 4], cast[i + 5]); c.lineTo(cast[i + 6], cast[i + 7]); if (i % 800 === 792) { c.fill(); c.beginPath(); } }
            c.fill();
        }
        const tri = (ax, ay, bx, by, cx, cy) => { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(cx, cy); c.closePath(); c.fill(); };
        const ell = (x, y, rx, ry, fill) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); };
        c.imageSmoothingEnabled = true;
        for (let ty = 0; ty < h; ty++) {
            const L = rows[ty]; if (!L) continue; L.sort((a, b) => a[0] - b[0]);
            const ser = seRow[ty + 1], sk = ser ? ser.ss : 0;
            for (const o of L) {
                const by = o[0], cx = o[2], s = o[3];
                if (o[1] === 1) { // pine: a stamped variant (six shades), or drawn directly where no bitmap can be made
                    const f = o[4], v = Math.min(5, Math.max(0, Math.round((f - 0.9) / 0.2 * 5))), k = s / z, SW = z * 1.2, SH = z * 1.3;
                    const sp = sprite(world, `pine|${z}|${lv}|${v}|${dprOf()}|${sk}`, SW, SH, g => paintPine(g, SW / 2, SH - 1, z, 0.9 + v * 0.04, lv, ser, v));
                    if (sp) c.drawImage(sp.cv, cx - sp.w * k / 2, by - (SH - 1) * k, sp.w * k, sp.h * k); else paintPine(c, cx, by, s, f, lv, ser, v);
                } else if (o[1] === 6) { // oak
                    const f = o[4], v = Math.min(3, Math.max(0, Math.round((f - 0.9) / 0.2 * 3))), k = s / z, SW = z * 1.3, SH = z * 1.3;
                    const sp = sprite(world, `oak|${z}|${lv}|${v}|${dprOf()}|${sk}`, SW, SH, g => paintOak(g, SW / 2, SH - 1, z, 0.9 + v * 0.066, lv, ser, v));
                    if (sp) c.drawImage(sp.cv, cx - sp.w * k / 2, by - (SH - 1) * k, sp.w * k, sp.h * k); else paintOak(c, cx, by, s, f, lv, ser, v);
                } else if (o[1] === 5) { // a cottage
                    c.fillStyle = "#e8dcc0"; c.fillRect(cx - s * 0.3, by - s * 0.28, s * 0.6, s * 0.28); c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(cx, by - s * 0.28, s * 0.3, s * 0.28);
                    c.fillStyle = COT[o[4]]; tri(cx - s * 0.38, by - s * 0.26, cx, by - s * 0.64, cx + s * 0.38, by - s * 0.26);
                    if (rich) { c.fillStyle = "#4a3426"; c.fillRect(cx - s * 0.05, by - s * 0.15, s * 0.1, s * 0.15); }
                    if (lush) { c.fillStyle = "#5c4a40"; c.fillRect(cx + s * 0.18, by - s * 0.62, s * 0.07, s * 0.2); c.fillStyle = "#f4e9c9"; c.fillRect(cx - s * 0.235, by - s * 0.215, s * 0.13, s * 0.13); c.fillStyle = "rgba(40,52,70,.85)"; c.fillRect(cx - s * 0.22, by - s * 0.2, s * 0.1, s * 0.1); }
                } else if (o[1] === 2) { // peak
                    const snow = (o[4] && rich) || (ser && ser.snow > 0.3 && z >= 12) ? 1 : 0, k = s / z, SW = z * 1.4, SH = z * 1.3;
                    const sp = k <= 1.5 && sprite(world, `peak|${z}|${snow}|${dprOf()}`, SW, SH, g => paintPeak(g, SW / 2, SH - 1, z, snow));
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
                        const tl = tall && TALL[id] || 1, wd = tall && WIDE[id] || 1, bh = s * 0.42 * tl, ry = by - s * 0.4 * tl; // a tall building has a taller body, a wide one a wider; foundries and kilns have a chimney
                        if (tall && CHIM[id]) { c.fillStyle = "#5c4a40"; c.fillRect(cx + s * 0.22 * wd, ry - s * 0.32, s * 0.1, s * 0.3); if (rich) { c.fillStyle = "rgba(225,225,225,.5)"; ellOn(c, cx + s * 0.28 * wd, ry - s * 0.42, s * 0.07, s * 0.05); ellOn(c, cx + s * 0.33 * wd, ry - s * 0.56, s * 0.1, s * 0.07); } }
                        c.fillStyle = "#e3d4b0"; c.fillRect(cx - s * 0.36 * wd, by - bh, s * 0.72 * wd, bh); c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(cx, by - bh, s * 0.36 * wd, bh);
                        c.fillStyle = roofOf(id); tri(cx - s * 0.5 * wd, ry, cx, ry - s * 0.5, cx + s * 0.5 * wd, ry); c.fillStyle = "rgba(255,255,255,.12)"; tri(cx - s * 0.5 * wd, ry, cx, ry - s * 0.5, cx, ry);
                        c.fillStyle = "#4a3426"; c.fillRect(cx - s * 0.07, by - s * 0.22, s * 0.14, s * 0.22);
                        if (lush) { // close up: shingle courses on the roof, a stone footing, framed windows with a cross, a door handle
                            c.strokeStyle = "rgba(0,0,0,.16)"; c.lineWidth = Math.max(1, s * 0.012); c.beginPath(); for (let k = 1; k < 5; k++) { const f2 = k / 5, yy = ry - s * 0.5 * f2, hx = s * 0.5 * wd * (1 - f2); c.moveTo(cx - hx, yy); c.lineTo(cx + hx, yy); } c.stroke();
                            c.fillStyle = "rgba(96,86,76,.55)"; c.fillRect(cx - s * 0.36 * wd, by - s * 0.07, s * 0.72 * wd, s * 0.07);
                            for (const wx of [cx - s * 0.25 * wd, cx + s * 0.15 * wd]) { const wy = by - bh * 0.72, ws = s * 0.1; c.fillStyle = "#f4e9c9"; c.fillRect(wx - ws * 0.15, wy - ws * 0.15, ws * 1.3, ws * 1.3); c.fillStyle = "rgba(40,52,70,.85)"; c.fillRect(wx, wy, ws, ws); c.strokeStyle = "#f4e9c9"; c.lineWidth = Math.max(1, s * 0.012); c.beginPath(); c.moveTo(wx + ws / 2, wy); c.lineTo(wx + ws / 2, wy + ws); c.moveTo(wx, wy + ws / 2); c.lineTo(wx + ws, wy + ws / 2); c.stroke(); }
                            c.fillStyle = "#d9a21a"; c.fillRect(cx + s * 0.035, by - s * 0.12, s * 0.018, s * 0.018);
                        } else if (rich && tl > 1.1) { c.fillStyle = "rgba(40,52,70,.75)"; c.fillRect(cx - s * 0.24 * wd, by - bh * 0.78, s * 0.1, s * 0.1); c.fillRect(cx + s * 0.14 * wd, by - bh * 0.78, s * 0.1, s * 0.1); }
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
        if (moving) { c.strokeStyle = "#34d399"; c.lineWidth = 2; c.beginPath(); for (const t of ol) if (isFree(t) && world.allowed(moving, t.x, t.y)) c.rect(PX(t.x) + 1, PY(t.y) + 1, z - 2, z - 2); c.stroke(); }
        if (sel) { const p = String(sel).split(","); c.strokeStyle = "#f8fafc"; c.lineWidth = 2; c.strokeRect(PX(+p[0]) + 1, PY(+p[1]) + 1, z - 2, z - 2); }
    }

    return {
        name: "Painted", animated: false,
        options: [
            { id: "scenery", label: "Trees, mountains and ore", type: "bool", default: true, group: "Terrain" },
            { id: "relief", label: "Hill shading (lit by the sun)", type: "bool", default: true, group: "Terrain" },
            { id: "ao", label: "Soft shadow in the valleys", type: "bool", default: true, group: "Terrain" },
            { id: "groundcover", label: "Grass, flowers and pebbles when zoomed in close", type: "bool", default: true, group: "Terrain" },
            { id: "texture", label: "Ground variation", type: "bool", default: true, group: "Terrain" },
            { id: "soft", label: "Soft biome edges and water depth", type: "bool", default: true, group: "Terrain" },
            { id: "territory", label: "Territory outline", type: "bool", default: true, group: "Terrain" },
            { id: "shadows", label: "Shadows", type: "bool", default: true, group: "Light and time" },
            { id: "sunshadows", label: "Shadows are cast away from the sun", type: "bool", default: true, group: "Light and time" },
            { id: "daynight", label: "Day and night", type: "select", choices: [["off", "Off"], ["slow", "Slow (24 min day)"], ["normal", "Normal (12 min day)"], ["fast", "Fast (6 min day)"]], default: "off", group: "Light and time" },
            { id: "worldsun", label: "Day and night follow the sun across the world (Earth maps)", type: "bool", default: true, group: "Light and time" },
            { id: "lights", label: "Lights glow at night", type: "bool", default: true, group: "Light and time" },
            { id: "weather", label: "Weather from events (storms, snow, drought, fires, festivals, eclipses, comets)", type: "bool", default: true, group: "Light and time" },
            { id: "glint", label: "Sun glitter on the water", type: "bool", default: true, group: "Light and time" },
            { id: "clouds", label: "Clouds", type: "select", choices: [["off", "Off"], ["shadow", "Cloud shadows drifting over the land"], ["full", "Clouds and their shadows (clouds thin out as you zoom in)"]], default: "shadow", group: "Light and time" },
            { id: "seasons", label: "Seasons", type: "select", choices: [["off", "Off"], ["slow", "Slow (1 h year)"], ["normal", "Normal (20 min year)"], ["fast", "Fast (8 min year)"]], default: "off", group: "Life" },
            { id: "latseasons", label: "Seasons follow latitude (Earth maps)", type: "bool", default: true, group: "Life" },
            { id: "roads", label: "Paths and roads between your buildings", type: "bool", default: true, group: "Life" },
            { id: "life", label: "Smoke and villagers when zoomed in", type: "bool", default: true, group: "Life" },
            { id: "activity", label: "Work and porters (rising goods, loads carried to depots)", type: "bool", default: true, group: "Life" },
            { id: "wildlife", label: "Birds, jumping fish and fireflies", type: "bool", default: true, group: "Life" },
            { id: "tall", label: "Oaks, and taller, more varied buildings", type: "bool", default: true, group: "Life" },
            { id: "village", label: "Cottages spread round towns as they grow", type: "bool", default: true, group: "Life" }
        ],
        draw
    };
})();
