"use strict";
// The map: camera and input, the renderers (graphics plugins), resource flow lines, shore rings, and the Land and Deposits panels.

let animOn = false; // a repaint loop is running (animated renderers, or flow lines in view)

function recenter() { cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }; }

const FLOW_MS = 30, SKY_MS = 80; // repaint interval for the flow lines alone, and for drifting clouds and villagers alone
const ZMIN = 2, ZMAX = 448, ZFAR = 6; // zoom range (pixels per tile); below ZFAR the renderer plugins are bypassed for a fast flat view
const zmin = () => { const w = $("map") ? $("map").clientWidth : 0; return WMAP && w ? Math.max(0.02, Math.min(ZMIN, w / WMAP.w)) : ZMIN; }; // on a real-world map you can zoom out until the whole world is as wide as the screen
const clampZoom = z => Math.max(zmin(), Math.min(ZMAX, z));

function tapTile(k) { // placing = key of the tile whose building is being moved
    const t = S.own[k];
    if (placing !== null && t && isFree(t)) {
        const src = S.own[placing], b = bOf(src.b), c = moveCost(S, b);
        if (!allowed(b, t.x, t.y)) { renderMap(); $("tile-info").textContent = `${b.name} can't go on that tile.`; return; }
        if (!afford(S, c)) { placing = null; return renderMap(); }
        const from = placing; placing = null; selTile = k; act("moveBuilding", from, k); return LINK.sat ? renderMap() : renderAll(); // placing is cleared first: act() redraws at once, and the source tile is empty by then
    }
    placing = null; selTile = selTile === k ? null : k; renderMap(); renderDynamic();
}

function startMove() {
    const t = selTile && S.own[selTile];
    if (!t || !t.b || t.b === "center" || !afford(S, moveCost(S, bOf(t.b)))) return;
    placing = selTile; renderMap();
}

function roadTile() {
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    act("buildRoad", x, y); renderAll();
}

function claimTile() {
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    if (act("claimAt", x, y) || LINK.sat || HOST.on) { selTile = null; renderAll(); } // a second screen cannot know the result: the new state it is sent shows it
}

function seaTile() { // send a colony boat to the selected shore tile
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    if (act("expedition", x, y, false) || LINK.sat || HOST.on) { selTile = null; renderAll(); }
}

function seaTown() { // send a colony boat to found a town on the selected shore tile
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    if (act("expedition", x, y, true) || LINK.sat || HOST.on) { selTile = null; renderAll(); }
}

function renderMap() { // info line and buttons, then the canvas
    invalidateMap(); // whatever just changed (a claim, a building, a tap) is picked up by the cached picture
    const cb = $("claim-tile-btn"), mb = $("move-btn"), db = $("demolish-btn"), mv = placing !== null;
    const xy = selTile ? selTile.split(",").map(Number) : null, t = selTile ? S.own[selTile] : null;
    const canEdit = !mv && t && t.b && t.b !== "center";
    let msg = mv ? `Tap one of your empty tiles to move ${bOf(S.own[placing].b).name} (costs ${costStr(moveCost(S, bOf(S.own[placing].b)))}).` : "Drag to pan, pinch or use +/- to zoom. Tap a tile to inspect it; claim tiles next to your land.";
    if (!mv && xy) {
        const tid = terrainAt(xy[0], xy[1]), ds = G.deposits.filter(q => dterr(q).includes(tid));
        const ll = tileLL(xy[0], xy[1]);
        msg = `${tid} (${xy[0]}, ${xy[1]})${ll ? " · " + fmtLL(ll) : ""}${ds.map(d => ` · ${tileCap(d, xy[0], xy[1])} ${d.name.toLowerCase()}`).join("")} · ${t ? (t.b ? (t.b === "center" ? "town centre" : bOf(t.b).name + (t.n ? ` ×${t.n}` : "")) : "yours, empty") : foreignAt(S, xy[0], xy[1]) ? "held by " + foreignAt(S, xy[0], xy[1]).name : claimable(S, xy[0], xy[1]) ? "next to your land" : seaTarget(S, xy[0], xy[1]) ? "shore in reach of your ports" : TD[tid].water && nb4.some(([dx, dy]) => S.own[K(xy[0] + dx, xy[1] + dy)]) ? `too far out to claim on foot (${waterMax(S)} water tiles at most)` : "out of reach"}`;
    }
    const ce = t && !mv && commuteNet(S).at.get(selTile);
    $("tile-info").textContent = ce !== undefined && ce !== false && ce !== null ? `${msg} · commute ${Math.round(ce * 100)}%` : msg;
    cb.style.display = !mv && xy && !t && claimable(S, xy[0], xy[1]) ? "" : "none";
    const rb = $("road-btn"), rp = !mv && t ? roadRoute(S, xy[0], xy[1]) : null;
    rb.style.display = rp ? "" : "none";
    if (rp) { rb.textContent = `Road to here (${costStr(rp.cost)})`; rb.disabled = !afford(S, rp.cost); }
    cb.textContent = `Claim (${costStr(claimCost(S))})`;
    const sb = $("sea-btn"), tg = !mv && xy && !t && !claimable(S, xy[0], xy[1]) ? seaTarget(S, xy[0], xy[1]) : null; // a shore tile in reach of a port: settle it by boat
    sb.style.display = tg ? "" : "none";
    const tb = $("town-btn"), tt = !mv && xy && !t && !claimable(S, xy[0], xy[1]) ? seaTarget(S, xy[0], xy[1], true) : null; // and, with the tech and room, found a town there
    tb.style.display = tt ? "" : "none";
    if (tt) { tb.textContent = `Found a town by sea (${costStr(tt.cost)}, ${dur(tt.secs)} out)`; tb.disabled = boatsFree(S) < 1 || !afford(S, tt.cost); }
    if (tg) { sb.textContent = `Settle by sea (${costStr(tg.cost)}, ${dur(tg.secs)} out)`; sb.disabled = boatsFree(S) < 1 || !afford(S, tg.cost); }
    mb.style.display = db.style.display = canEdit ? "" : "none";
    if (canEdit) { mb.textContent = `Move (${costStr(moveCost(S, bOf(t.b)))})`; if (!(armedBtn === db && armedCtx === selTile)) { if (armedBtn === db) armedBtn = null; db.textContent = "Demolish"; } } // a pending confirm survives re-renders
    else if (armedBtn === db) { armedBtn = null; db.textContent = "Demolish"; }
    if (!animOn) drawMap(); // (while the repaint loop is running it draws the next frame anyway)
}

const WORLD = { // the read-only view of the game that renderers draw from
    terrainAt: (x, y) => terrainAt(x, y), terrain: id => TD[id], fallbackTerrain: () => G.map.terrain[G.map.terrain.length - 1].id,
    tile: (x, y) => S.own[K(x, y)] || null, key: K, claimable: (x, y) => claimable(S, x, y), allowed: (b, x, y) => allowed(b, x, y),
    building: id => bOf(id), centerIcon: () => G.map.centerIcon, selected: () => selTile, moving: () => placing !== null ? bOf(S.own[placing].b) : null,
    foreign: (x, y) => foreignAt(S, x, y), // another settlement's tile: { name, color, icon, b } or null (renderers may ignore it)
    owned: () => owned(S), isDepot: id => isDepot(id), deposits: () => G.deposits, depositsAt: (x, y) => G.deposits.filter(d => dterr(d).includes(terrainAt(x, y))),
    // for fast renderers (all optional to use; a renderer may keep to terrainAt / tile / foreign):
    terrainGrid: (x0, y0, w, h) => terrainGrid(x0, y0, w, h), // { ids, idx }: terrain ids in index order and a Uint8Array of indexes, row-major from (x0, y0)
    foreignList: () => { const out = []; (S.rivals || []).forEach((r, i) => owned(r.st).forEach(t => out.push({ x: t.x, y: t.y, b: t.b, pid: i + 1, name: r.name, color: r.color, icon: r.icon }))); return out; }, // every tile another settlement holds
    layer: (w, h) => mkLayer(w, h), // an offscreen canvas of w x h device pixels, or null where the page cannot make one
    glyph: (text, size) => glyph(text, size), // a small cached bitmap { cv, w, h } of an emoji or letter (drawing text is much slower than drawing a bitmap), or null
    atmosphere: () => ATMO, // { sh: { dx, dy } | null (where a shadow of unit height falls, in tiles; null at night), sunE (height of the sun, 0 to 1), season: { ss, warm, snow, spring } | null, night, hour, ... }: see atmosphere() below
    settlements: () => settlementList(), // every town, with how far its cottages reach, in tiles
    sky: () => skyNow(), // what the sky is doing because of an event ({ kind, id, age, dur, k: how strongly, 0 to 1 }) or null: see skyNow()
    roads: () => roadsAll(S), // the paths and roads of every settlement, worked out from where the buildings are (see roads.js): { tiles: Map, list: [{ x, y, m, t, br }], lamps: [...] }
    seasonAt: y => seasonAtRow(y) // the season on a row of tiles ({ ss, warm, snow, spring }, or null with seasons off): by latitude on a real-world map, the same everywhere on a made-up one
};

const GLY = new Map();
function glyph(text, size) {
    size = Math.max(6, Math.round(size)); const dpr = window.devicePixelRatio || 1, k = text + "|" + size + "|" + dpr;
    let g = GLY.get(k); if (g !== undefined) return g;
    const w = Math.ceil(size * 1.5), h = Math.ceil(size * 1.5), cv = mkLayer(Math.round(w * dpr), Math.round(h * dpr));
    if (cv) { const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.font = size + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, w / 2, h / 2); g = { cv, w, h }; } else g = null;
    if (GLY.size > 600) GLY.clear();
    GLY.set(k, g); return g;
}

const curRenderer = () => RENDERERS[SETTINGS.render.renderer];

const optsOf = rd => Object.fromEntries((rd.options || []).map(o => { // a saved choice that is no longer on offer (an option that changed from a checkbox to a list, say) falls back to the default
    let v = (SETTINGS.render.options[SETTINGS.render.renderer] || {})[o.id];
    if (o.type === "select" && !(o.choices || []).some(c => c[0] === v)) v = undefined;
    return [o.id, v ?? o.default];
}));

// --- ATMOSPHERE: the sun, the time of day and the season ---
// Renderers that offer the options daynight (off | slow | normal | fast: how many real minutes a day lasts), seasons (off | slow | normal | fast: how long a year lasts), village and lights get
// this from world.atmosphere(). Everything is read from the game clock (S.time), so a saved game, a second screen and the catch-up after being away all agree, and nothing is stored.
// The sun and season are quantised (an hour of sun, a twelfth of a year, a step of town radius) so the cached picture is repainted only when one of them moves a step; the tint and the
// lights, which change smoothly, are drawn over the cached picture (drawAtmosphere) and cost one fill.
const DAYLEN = { off: 0, slow: 1440, normal: 720, fast: 360 }, YEARLEN = { off: 0, slow: 3600, normal: 1200, fast: 480 }; // seconds of game time
const SUN_STILL = { dx: 0.34, dy: 0.26 }; // where shadows fall (per unit of height, in tiles) when the sun does not move: to the south-east, as maps are usually lit
let ATMO = null; // the atmosphere the map was last drawn with
const smooth01 = v => { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };
const bump = (f, c, r) => { const d = Math.abs(f - c), e = Math.min(d, 1 - d); return smooth01(1 - e / r); }; // 1 at c, 0 at r away, round the year
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const qRadius = v => v < 6 ? Math.round(v * 2) / 2 : v < 12 ? Math.round(v) : Math.min(16, Math.round(v / 2) * 2); // how far a town's cottages reach: steps of half a tile, then a tile, then two, and never past 16 (beyond that every free tile near the town has its cottages already)

// Where the towns are, kept until the tiles or buildings change (towns() looks at every owned tile, and a late game has thousands, for nine settlements), and how far each one's cottages reach.
// A reach only ever grows: settlers dying and being born would otherwise carry a town back and forth over a step, and every crossing changes the cached picture's key and repaints the whole map.
let SETL = { S: null, sig: "", list: [] }, VR = new Map(), VRS = null;
function settlementList() {
    const sig = mapSig();
    if (SETL.S !== S || SETL.sig !== sig) {
        const list = [], add = (st, pid) => towns(st).forEach((t, i) => list.push({ x: t.x, y: t.y, pid, i }));
        add(S, 0); (S.rivals || []).forEach((r, i) => add(r.st, i + 1)); SETL = { S, sig, list };
    }
    if (VRS !== S) { VR.clear(); VRS = S; }
    return SETL.list.map(t => {
        const st = t.pid ? (S.rivals[t.pid - 1] || {}).st : S, k = t.pid + ":" + t.i;
        const r = Math.max(VR.get(k) || 0, st ? qRadius(Math.sqrt(Math.max(0, st.pop || 0)) / 3 * (t.i ? 0.7 : 1)) : 0); VR.set(k, r);
        return { x: t.x, y: t.y, pid: t.pid, r };
    });
}

// --- THE SUN OVER THE WORLD (real-world maps) ---
// On an Earth map the time of day is not one number for everybody. The game clock still gives the hour at your town centre (so the day you play is the day you always had), but from that the sub-solar longitude
// follows: the sun is overhead at the longitude where it is noon, and every place has its own height of the sun from its latitude, its longitude and the sun's declination (which moves with the year when seasons are
// on, and sits at the equinox when they are off). So zoomed out you see the terminator, day on one side and night on the other, with long dusks and short tropical ones, and polar day and night; zoomed in the
// light across a screen differs by a few minutes at most. Shadows and hill shading follow the sun as it is at the middle of the view. Maps that are not the real world keep the single hour of the old model.
const RAD = Math.PI / 180;
const sunDecl = y => -23.44 * RAD * Math.cos(2 * Math.PI * (y - 0.85)); // the sun's declination for a year fraction y (the year starts in early spring, as the seasons do): lowest in deep winter, highest at midsummer
const sinElev = (lat, lon, w) => Math.sin(lat * RAD) * w.sd + Math.cos(lat * RAD) * w.cd * Math.cos((lon - w.sl) * RAD); // the sine of the sun's height above the horizon (w: sl sub-solar longitude, sd and cd sine and cosine of the declination)
function dayRGB(e, out) { // what a place with the sun at height e (a sine) is multiplied by: orange at dusk, blue at night. Fills out with the colour and returns how dark the night is, 0 to 1
    const night = smooth01((0.12 - e) / 0.37), dusk = Math.max(0, 1 - Math.abs(e) / 0.3) * (1 - 0.6 * night), g = 1 - 0.24 * dusk, b = 1 - 0.42 * dusk;
    out[0] = 1 + (0.36 - 1) * night; out[1] = g + (0.43 - g) * night; out[2] = b + (0.7 - b) * night; return night;
}
function seasonTintRGB(warm, snow) { return lerp3(lerp3([1, 1, 1], [1, 0.93, 0.84], warm * 0.7), [0.88, 0.94, 1], snow * 0.8); }
const earthMap = () => typeof WMAP !== "undefined" && !!WMAP && typeof tileLL === "function";
const centreLL = () => typeof cam !== "undefined" && cam && Number.isFinite(cam.x) ? tileLL(Math.floor(cam.x), Math.floor(cam.y)) : null; // latitude and longitude of the middle of the view
const homeLL = () => (typeof S !== "undefined" && S && S.center && tileLL(S.center.x, S.center.y)) || { lat: 0, lon: 0 };
function worldSun(t, dl, yl, hour) { // where the sun is over the world at game time t (hour: the local time at your town centre)
    const d = sunDecl(yl ? (t / yl + 0.04) % 1 : 0.1); // with seasons off the sun stays at the equinox
    return { sl: homeLL().lon - (hour - 12) * 15, sd: Math.sin(d), cd: Math.cos(d), d };
}
function shadowVec(lat, H, w, e) { // which way, and how far, a shadow of unit height falls for the sun at hour angle H (degrees, 0 at local noon, positive in the afternoon): away from the sun, longer the lower it is
    const p = lat * RAD, h = H * RAD, E = -w.cd * Math.sin(h), N = w.sd * Math.cos(p) - w.cd * Math.sin(p) * Math.cos(h), n = Math.hypot(E, N) || 1, L = Math.min(1.8, Math.max(0.35, 0.45 / (e + 0.08)));
    return { dx: -E / n * L, dy: N / n * L };
}

// Seasons follow latitude on a real-world map: the southern hemisphere is half a year out, the tropics hardly change, and snow needs cold (it comes from about 30 degrees and the poles keep some all year).
const SEAS = new Map(), q8 = v => Math.round(v * 8) / 8;
function seasonAtLat(f, ss, lat) { // f the year fraction at the middle of step ss; the answer is kept per step and two-degree band, and its ss is a string naming exactly these numbers (the renderers key their caches on it)
    const al = Math.abs(lat), key = ss + (lat < 0 ? "s" : "n") + Math.round(al / 2); let v = SEAS.get(key); if (v) return v;
    const fl = lat < 0 ? (f + 0.5) % 1 : f, cold = smooth01((al - 26) / 40), mild = smooth01((al - 6) / 24);
    const warm = q8(bump(fl, 0.64, 0.17) * mild), snow = q8(Math.max(bump(fl, 0.91, 0.16) * cold, 0.6 * smooth01((al - 58) / 16))), spring = q8(bump(fl, 0.12, 0.12) * mild);
    if (SEAS.size > 3000) SEAS.clear();
    SEAS.set(key, v = { ss: [ss, lat < 0 ? "s" : "n", warm, snow, spring].join("|"), warm, snow, spring, ph: fl }); return v; // ph: how far through its own year this place is (0 to 1; fields follow it)
}
const rowLat = y => { const p = tileLL(0, y); return p ? p.lat : y < 0 ? 90 : -90; }; // latitude depends on the row alone, in both projections
function seasonAtRow(y) { // the season on a row of tiles (world.seasonAt): the same everywhere on a made-up map, by latitude on Earth
    const A = ATMO; if (!A || !A.season) return null;
    return A.latseason ? seasonAtLat(A.sf, A.sstep, rowLat(y)) : A.season;
}

function atmosphere(opts) {
    const o = opts || {}, dl = DAYLEN[o.daynight] || 0, yl = YEARLEN[o.seasons] || 0, t = (typeof S !== "undefined" && S && S.time) || 0, earth = earthMap(), cp = earth ? centreLL() : null;
    const a = { on: false, night: 0, glow: 0, tint: [1, 1, 1], sh: SUN_STILL, season: null, hour: -1, bkey: "", tkey: "", world: null, latseason: false, sunE: 0.55, sf: 0, sstep: 0, lights: o.lights !== false, clouds: o.clouds || "off", life: !!o.life, wildlife: !!o.wildlife, activity: !!o.activity, glint: o.glint !== false, roads: o.roads !== false, sky: o.weather !== false ? skyNow() : null };
    let bk = [], dayTint = [1, 1, 1];
    if (dl) {
        const hour = (6 + 24 * t / dl) % 24; a.on = true; a.hour = hour;
        if (cp && o.worldsun !== false) {
            const w = a.world = worldSun(t, dl, yl, hour), e = sinElev(cp.lat, cp.lon, w);
            a.night = dayRGB(e, dayTint); a.glow = a.lights ? a.night : 0;
            const lh = (((12 + (cp.lon - w.sl) / 15) % 24) + 24) % 24, step = Math.floor(lh), latq = Math.round(cp.lat / 5) * 5, dq = Math.round(w.d / (3 * RAD)); // shadows follow the sun an hour, five degrees of latitude and a few degrees of declination at a time
            const wq = { sl: 0, sd: Math.sin(dq * 3 * RAD), cd: Math.cos(dq * 3 * RAD) }, Hq = (step + 0.5 - 12) * 15, eq = sinElev(latq, Hq, wq);
            if (eq > 0.05) { a.sh = shadowVec(latq, Hq, wq, eq); a.sunE = eq; bk.push("d" + step + "." + latq + "." + dq); } else { a.sh = null; a.sunE = 0; bk.push("dn"); }
        } else {
            const e = Math.sin(Math.PI * (hour - 6) / 12); // the sun rises at 6, is highest at 12 and sets at 18; e is its height (negative below the horizon)
            a.night = dayRGB(e, dayTint); a.glow = a.lights ? a.night : 0;
            const step = Math.floor(hour), em = Math.sin(Math.PI * (step + 0.5 - 6) / 12); // shadows follow the sun an hour at a time
            if (step >= 6 && step < 18 && em > 0.05) { const az = (90 + 180 * (step + 0.5 - 6) / 12) * Math.PI / 180, L = Math.min(1.8, Math.max(0.35, 0.45 / (em + 0.08))); a.sh = { dx: -Math.sin(az) * L, dy: Math.cos(az) * L }; a.sunE = em; bk.push("d" + step); }
            else { a.sh = null; a.sunE = 0; bk.push("dn"); }
        }
    }
    let seasonTint = [1, 1, 1];
    if (yl) {
        const ss = Math.floor(((t / yl + 0.04) % 1) * 12), f = (ss + 0.5) / 12; // a twelfth of a year at a time; the year starts in early spring
        a.sstep = ss; a.sf = f; a.latseason = !!(cp && o.latseasons !== false);
        a.season = a.latseason ? seasonAtLat(f, ss, cp.lat) : { ss, warm: bump(f, 0.64, 0.17), snow: bump(f, 0.91, 0.16), spring: bump(f, 0.12, 0.12), ph: f };
        a.on = true; bk.push("s" + ss);
        seasonTint = seasonTintRGB(a.season.warm, a.season.snow);
    }
    a.tint = [dayTint[0] * seasonTint[0], dayTint[1] * seasonTint[1], dayTint[2] * seasonTint[2]];
    if (o.village !== false && typeof WORLD !== "undefined" && WORLD.settlements) bk.push("v" + WORLD.settlements().map(s => s.r).join(","));
    if (!dl) bk.push("fixed");
    a.bkey = bk.join("|");
    a.tkey = a.on ? (a.world ? "w" + Math.round(a.world.sl * 3) + "|" + Math.round(a.world.d / RAD) + "|" + a.sstep : a.tint.map(v => Math.round(v * 60)).join(",") + "|" + Math.round(a.glow * 20)) : "off";
    return a;
}

// The tint across the screen on a world map: one colour per cell of a coarse grid (a cell is about twelve pixels, at most 96 columns), worked out from the latitude and longitude at that cell and stretched over the
// picture in one multiplied drawImage. It is kept until the sun, the camera or the screen changes.
const TINT = { cv: null, key: "" };
function drawWorldTint(c, W, H, a) {
    const w = a.world, z = zoom, cols = Math.max(2, Math.min(96, Math.ceil(W / 12))), cw = W / cols, rows = Math.max(2, Math.ceil(H / cw)), ch = H / rows;
    const key = [a.tkey, cols, rows, cam.x.toFixed(1), cam.y.toFixed(1), z.toFixed(3), a.sf].join("|");
    let cv = TINT.cv; if (!cv || cv.width !== cols || cv.height !== rows) { cv = TINT.cv = mkLayer(cols, rows); TINT.key = ""; }
    if (!cv) return false;
    if (TINT.key !== key) {
        const g = cv.getContext("2d"), img = g.createImageData(cols, rows), px = new Uint32Array(img.data.buffer), rgb = [1, 1, 1];
        for (let j = 0; j < rows; j++) {
            const y = cam.y + ((j + 0.5) * ch - H / 2) / z;
            for (let i = 0; i < cols; i++) {
                const x = cam.x + ((i + 0.5) * cw - W / 2) / z, p = tileLL(Math.floor(x), Math.floor(y));
                let r = 1, gg = 1, b = 1;
                if (p) {
                    dayRGB(sinElev(p.lat, p.lon, w), rgb); r = rgb[0]; gg = rgb[1]; b = rgb[2];
                    if (a.season) { const s = a.latseason ? seasonAtLat(a.sf, a.sstep, p.lat) : a.season, st = seasonTintRGB(s.warm, s.snow); r *= st[0]; gg *= st[1]; b *= st[2]; }
                }
                px[j * cols + i] = 0xff000000 | (Math.round(b * 255) << 16) | (Math.round(gg * 255) << 8) | Math.round(r * 255);
            }
        }
        g.putImageData(img, 0, 0); TINT.key = key;
    }
    c.save(); c.globalCompositeOperation = "multiply"; c.imageSmoothingEnabled = true; if (c.imageSmoothingQuality !== undefined) c.imageSmoothingQuality = "high"; c.drawImage(cv, 0, 0, cols, rows, 0, 0, W, H); c.restore();
    return true;
}

// --- DRIFTING CLOUDS ---
// One small tileable noise bitmap, made once, in two versions (a dark, soft one for the shadows clouds cast and a white one for the clouds themselves). They are laid over the picture as repeating patterns at two scales
// and two speeds, so the pattern does not seem to repeat, and drift with the wind; the shadows are shifted away from the sun. Clouds fade out as you zoom in (what you play on stays clear); their shadows stay.
const CLD = { tex: undefined, ph: [0, 0], last: 0 };
function cloudTex() {
    if (CLD.tex !== undefined) return CLD.tex;
    const N = 256, a = mkLayer(N, N), b = mkLayer(N, N); if (!a || !b) return (CLD.tex = null);
    const ga = a.getContext("2d"), gb = b.getContext("2d"), ia = ga.createImageData(N, N), ib = gb.createImageData(N, N), pa = new Uint32Array(ia.data.buffer), pb = new Uint32Array(ib.data.buffer);
    const at = (x, y, P, s) => hash(((x % P) + P) % P, ((y % P) + P) % P, s); // a lattice that wraps after P cells, so the bitmap tiles
    const vn = (x, y, P, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), p = at(xi, yi, P, s), q = at(xi + 1, yi, P, s), r = at(xi, yi + 1, P, s), u = at(xi + 1, yi + 1, P, s); return p + (q - p) * ux + (r - p) * uy + (p - q - r + u) * ux * uy; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let v = 0, amp = 0.5, f = 4, tot = 0; for (let o = 0; o < 5; o++) { v += amp * vn(x / N * f, y / N * f, f, 31 + o); tot += amp; amp /= 2; f *= 2; }
        const al = smooth01((v / tot - 0.5) / 0.22); // clear sky below the middle of the noise, cloud above it, with a soft edge
        pa[y * N + x] = (Math.round(al * 0.36 * 255) << 24) | (30 << 16) | (16 << 8) | 10; pb[y * N + x] = (Math.round(al * 0.8 * 255) << 24) | 0xffffff;
    }
    ga.putImageData(ia, 0, 0); gb.putImageData(ib, 0, 0);
    return (CLD.tex = { shadow: a, cloud: b });
}
function drawClouds(c, W, H, a) {
    const tx = cloudTex(); if (!tx || typeof c.createPattern !== "function" || a.night > 0.97) return;
    const z = zoom, per = Math.max(160, 560 / z), now = performance.now() / 1000, dt = Math.min(0.25, Math.max(0, now - CLD.last)), v = Math.max(0.45, 3 / z), sh = a.sh || SUN_STILL; CLD.last = now;
    CLD.ph[0] += v * dt; CLD.ph[1] += v * 0.27 * dt; // the wind blows to the east and a little south; clouds are kept moving at a speed that shows whatever the zoom
    const lay = (cv, k, sp, off, ox, oy, alpha) => {
        const pxPer = per * k * z, kk = pxPer / 256; if (!(kk > 0) || !isFinite(kk)) return;
        let x = (CLD.ph[0] * sp + off + ox - cam.x) * z + W / 2, y = (CLD.ph[1] * sp + off * 0.6 + oy - cam.y) * z + H / 2;
        x = ((x % pxPer) + pxPer) % pxPer - pxPer; y = ((y % pxPer) + pxPer) % pxPer - pxPer;
        if (cv.__ctx !== c) { cv.__pat = c.createPattern(cv, "repeat"); cv.__ctx = c; }
        c.save(); c.globalAlpha = alpha; c.translate(x, y); c.scale(kk, kk); c.fillStyle = cv.__pat; c.fillRect(-x / kk, -y / kk, W / kk + 1, H / kk + 1); c.restore();
    };
    const sk = a.sky, mul = sk ? (sk.kind === "rain" ? 1 + 0.9 * sk.k : sk.kind === "dry" ? 1 - sk.k : 1) : 1, mist = sk && sk.kind === "mist" ? sk.k : 0, day = 1 - a.night, hgt = 7; // a cloud is about seven tiles up: its shadow lands that far from it, away from the sun
    if (a.clouds !== "off") { lay(tx.shadow, 1, 1, 0, sh.dx * hgt, sh.dy * hgt, Math.min(1, 0.62 * day * mul)); lay(tx.shadow, 0.62, 0.7, 37, sh.dx * hgt, sh.dy * hgt, Math.min(1, 0.42 * day * mul)); }
    if (a.clouds === "full" || mist) { const cw = a.clouds === "full" ? Math.min(1, Math.max(0, (12 - z) / 10)) * (1 - 0.8 * (sk && sk.kind === "dry" ? sk.k : 0)) : 0, cm = Math.max(cw, mist * 0.9); if (cm > 0.02) { lay(tx.cloud, 1, 1, 0, 0, 0, 0.6 * cm); lay(tx.cloud, 0.62, 0.7, 37, 0, 0, 0.4 * cm); } }
}

// --- SMOKE AND VILLAGERS (zoomed in close) ---
// Drawn live over the cached picture: smoke rising from chimneys and the town fire, and a few villagers walking between your town centre and the buildings near it (they sleep at night). At most a few dozen of each.
const SMOKY = { foundry: [0.74, 0.2], kiln: [0.74, 0.2], stonehouse: [0.78, 0.22], center: [0.5, 0.1] }, COATS = ["#a8453a", "#3b6fb5", "#c9a14a", "#7b5ea7", "#3aa39a", "#8a6a3a", "#b4553a", "#5f7f4a"];
function drawLife(c, W, H, a) {
    const z = zoom; if (z < 18 || !S) return;
    const now = performance.now() / 1000, vx0 = cam.x - W / 2 / z - 1, vx1 = cam.x + W / 2 / z + 1, vy0 = cam.y - H / 2 / z - 1, vy1 = cam.y + H / 2 / z + 1, PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2;
    const home = WORLD.settlements().filter(s => !s.pid), smoke = [], walk = [], RN = a.roads ? WORLD.roads() : null, shelter = !!(a.sky && ["rain", "snow", "dust", "fire", "eclipse"].includes(a.sky.kind)); // nobody is out in a storm, a snowfall, a fire or an eclipse
    for (const t of owned(S)) {
        if (t.x < vx0 || t.x > vx1 || t.y < vy0 || t.y > vy1 || !t.b) continue;
        if (SMOKY[t.b] && smoke.length < 48) smoke.push(t);
        if (t.b === "center" || walk.length >= 48) continue;
        const rt = RN && RN.routes.get(K(t.x, t.y)); if (rt && rt.pts.length > 1) { walk.push({ t, rt }); continue; } // along its own road when it has one
        let best = null, bd = 6.5; for (const h of home) { const d = Math.hypot(h.x - t.x, h.y - t.y); if (d < bd) { bd = d; best = h; } }
        if (best && bd > 0.9) walk.push({ t, h: best });
    }
    c.save();
    for (const t of smoke) { // four puffs a source, each rising, widening and fading as it goes, leaning with the wind
        const sp = SMOKY[t.b], bx = PX(t.x + sp[0]), by = PY(t.y + sp[1]), seed = hash(t.x, t.y, 55);
        for (let k = 0; k < 4; k++) {
            const p = (now * 0.26 + seed + k / 4) % 1, x = bx + (p * 0.55 + Math.sin(p * 6 + seed * 9) * 0.05) * z, y = by - p * z * 1.05, al = 0.4 * (1 - p) * Math.min(1, p * 6);
            c.fillStyle = `rgba(228,228,234,${al.toFixed(3)})`; c.beginPath(); c.arc(x, y, z * (0.045 + 0.13 * p), 0, 6.2832); c.fill();
        }
    }
    const along = (pts, p) => { const n = pts.length - 1, q = p * n, i = Math.min(n - 1, Math.floor(q)), f = q - i, A = pts[i], B = pts[i + 1]; return [A[0] + (B[0] - A[0]) * f + 0.5, A[1] + (B[1] - A[1]) * f + 0.52]; }; // a point p (0 to 1) of the way along a road of tile coordinates
    if (a.night < 0.55 && !shelter) for (const { t, h, rt } of walk) {
        const sd = hash(t.x, t.y, 62), tri = ((now * (0.07 + 0.05 * hash(t.x, t.y, 61)) * (rt ? 3 / Math.max(3, rt.pts.length) : 1) + sd * 2) % 2), tr = tri < 1 ? tri : 2 - tri, p = smooth01((tr - 0.12) / 0.76), moving = tr > 0.12 && tr < 0.88;
        let x, y; if (rt) { const q = along(rt.pts, p); x = q[0]; y = q[1]; } else { x = h.x + 0.5 + (t.x - h.x) * p; y = h.y + 0.85 + (t.y - h.y) * p + 0.05; }
        const px = PX(x), py = PY(y); if (px < -z || py < -z || px > W + z || py > H + z) continue;
        const s = z * 0.34, sw = moving ? Math.sin(now * 9 + sd * 20) : 0;
        c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(px, py, s * 0.2, s * 0.07, 0, 0, 6.2832); c.fill();
        c.strokeStyle = "#3a2d24"; c.lineWidth = Math.max(1, s * 0.07); c.beginPath(); c.moveTo(px - s * 0.05, py - s * 0.24); c.lineTo(px - s * 0.05 + sw * s * 0.09, py); c.moveTo(px + s * 0.05, py - s * 0.24); c.lineTo(px + s * 0.05 - sw * s * 0.09, py); c.stroke();
        c.fillStyle = COATS[Math.floor(hash(t.x, t.y, 63) * COATS.length)]; c.fillRect(px - s * 0.12, py - s * 0.62, s * 0.24, s * 0.42);
        c.fillStyle = "#e7c9a5"; c.beginPath(); c.arc(px, py - s * 0.72, s * 0.11, 0, 6.2832); c.fill();
    }
    if (RN && a.night < 0.55 && !shelter) { // carts with an ox on the busy roads: back and forth along the route of a building that a lot of traffic passes
        let nc = 0;
        for (const [, rt] of RN.routes) {
            if (nc >= 24) break; const s0 = rt.pts[0]; if (rt.t < 4 || rt.pts.length < 3 || s0[0] < vx0 || s0[0] > vx1 || s0[1] < vy0 || s0[1] > vy1) continue; nc++;
            const n = rt.pts.length - 1, ph = ((now * 0.55 / n + hash(s0[0], s0[1], 64) * 2) % 2), fwd = ph < 1, q = along(rt.pts, fwd ? ph : 2 - ph), px = PX(q[0]), py = PY(q[1]), s = z * 0.5, dir = fwd ? 1 : -1, sw = Math.sin(now * 8 + n);
            const A = rt.pts[Math.min(n - 1, Math.floor((fwd ? ph : 2 - ph) * n))], B = rt.pts[Math.min(n, Math.floor((fwd ? ph : 2 - ph) * n) + 1)], vert = A[0] === B[0] && A[1] !== B[1]; // heading up or down the screen rather than across it
            c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(px, py + s * 0.02, s * 0.3, s * 0.07, 0, 0, 6.2832); c.fill();
            c.fillStyle = "#8a5a2b"; c.fillRect(px - s * (vert ? 0.13 : 0.22), py - s * 0.22, s * (vert ? 0.26 : 0.44), s * 0.17); c.fillStyle = "#d8c28a"; c.fillRect(px - s * 0.1, py - s * 0.3, s * 0.2, s * 0.09); // the cart and its load
            c.fillStyle = "#3a2a1a"; for (const o of vert ? [0] : [-0.13, 0.13]) { c.beginPath(); c.arc(px + o * s, py - s * 0.03, s * 0.065, 0, 6.2832); c.fill(); }
            if (!vert) { c.fillStyle = "#6e4a2a"; c.beginPath(); c.ellipse(px + dir * s * 0.42, py - s * 0.1 + sw * s * 0.006, s * 0.15, s * 0.08, 0, 0, 6.2832); c.fill(); c.beginPath(); c.arc(px + dir * s * 0.55, py - s * 0.17, s * 0.05, 0, 6.2832); c.fill(); }
        }
    }
    c.restore();
}

// --- WEATHER FROM EVENTS ---
// An event in the data can carry sky: { kind, dur } (see gamedata.json); when it fires the engine records S.sky = { id, kind, t, dur, seed } and this draws it for dur seconds, easing in over the first eighth and out
// over the last third. Drawn live over the cached picture (nothing is repainted for it), from time alone, so there is nothing to keep: rain streaks, snowflakes, sparks and smoke are all worked out from their index and
// the clock. Kinds: rain (a storm or a flood: a dark wash, rain, and lightning in a storm), snow (a hard winter), mist (a mild one), dry (drought: a yellow haze and no clouds), fire (flames and smoke on a few of your
// buildings), dust (an earthquake), eclipse, comet, festive (bunting between buildings, warm lanterns, sparks over the towns).
function skyNow() {
    const k = typeof S !== "undefined" && S && S.sky; if (!k) return null;
    const age = S.time - k.t; if (!(age >= 0) || age >= k.dur) return null;
    return { id: k.id, kind: k.kind, age, dur: k.dur, seed: k.seed || 0, k: Math.max(0, Math.min(1, age / (k.dur * 0.125), (k.dur - age) / (k.dur * 0.33))) };
}
const FIRES = { key: "", list: [] };
function skyFires(a) { // the buildings that burn: the few whose hash with the fire's seed is smallest (so the same ones all through it)
    const s = a.sky; if (!s || s.kind !== "fire") return [];
    const key = s.seed + "|" + S.rev + "|" + owned(S).length; if (FIRES.key === key) return FIRES.list;
    const bs = owned(S).filter(t => t.b && t.b !== "center").map(t => [hash(t.x, t.y, s.seed), t]).sort((p, q) => p[0] - q[0]);
    FIRES.key = key; FIRES.list = bs.slice(0, Math.max(1, Math.min(5, Math.ceil(bs.length * 0.06)))).map(p => p[1]); return FIRES.list;
}
function drawSky(c, W, H, a) {
    const s = a.sky, k = s.k, t = performance.now() / 1000, z = zoom, sd = s.seed;
    const wash = (r, g, b, w) => { const m = v => Math.round(255 * (1 - (1 - v) * w * k)); c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = `rgb(${m(r)},${m(g)},${m(b)})`; c.fillRect(0, 0, W, H); c.restore(); };
    const veil = (col, al) => { c.save(); c.fillStyle = col.replace("A", (al * k).toFixed(3)); c.fillRect(0, 0, W, H); c.restore(); };
    const P = (i, q) => hash(i, q, sd); // a number from 0 to 1 for particle i
    if (s.kind === "rain") {
        wash(0.7, 0.76, 0.86, 1);
        const n = Math.min(900, Math.round(W * H / 2600 * k)); c.save(); c.strokeStyle = "rgba(205,220,240,.5)"; c.lineWidth = 1; c.beginPath();
        for (let i = 0; i < n; i++) { const sp = 700 + 500 * P(i, 3), x = ((P(i, 1) * (W + 300) + t * sp * 0.25) % (W + 300)) - 100, y = (P(i, 2) * (H + 40) + t * sp) % (H + 40) - 20, ln = 12 + 14 * P(i, 4); c.moveTo(x, y); c.lineTo(x - ln * 0.25, y - ln); }
        c.stroke(); c.restore();
        if (s.id === "storm") { const b = Math.floor(t / 9), ph = t - b * 9; if (hash(b, 7, sd) < 0.75 && ph < 0.4) { const f = Math.max(0, Math.abs(Math.sin(ph * 26)) * (1 - ph / 0.4)); c.save(); c.fillStyle = `rgba(235,240,255,${(0.5 * f * k).toFixed(3)})`; c.fillRect(0, 0, W, H); c.restore(); } } // a flash, two quick beats
    } else if (s.kind === "snow") {
        veil("rgba(225,235,248,A)", 0.12); wash(0.9, 0.94, 1, 0.6);
        const n = Math.min(520, Math.round(W * H / 4200 * k)); c.save(); c.fillStyle = "rgba(255,255,255,.88)";
        for (let i = 0; i < n; i++) { const r = 1 + 1.7 * P(i, 5), x = ((P(i, 1) * (W + 60) + t * 9 + Math.sin(t * 0.9 + i) * 16) % (W + 60)) - 30, y = (P(i, 2) * (H + 20) + t * (22 + 34 * P(i, 3))) % (H + 20) - 10; c.fillRect(x, y, r, r); }
        c.restore();
    } else if (s.kind === "mist") {
        veil("rgba(226,232,238,A)", 0.2);
    } else if (s.kind === "dry") {
        wash(1, 0.92, 0.76, 0.9); veil("rgba(222,190,120,A)", 0.07);
    } else if (s.kind === "dust") {
        veil("rgba(150,120,86,A)", 0.22); const n = Math.min(260, Math.round(W * H / 9000 * k)); c.save(); c.fillStyle = "rgba(176,146,106,.5)";
        for (let i = 0; i < n; i++) { const x = ((P(i, 1) * W + t * 60 * (0.4 + P(i, 3))) % W), y = (P(i, 2) * H + Math.sin(t * 2 + i) * 6 + H) % H; c.fillRect(x, y, 2, 2); }
        c.restore();
    } else if (s.kind === "eclipse") {
        const d = Math.pow(Math.sin(Math.PI * Math.min(1, s.age / s.dur)), 0.7); c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = `rgb(${Math.round(255 * (1 - 0.62 * d))},${Math.round(255 * (1 - 0.6 * d))},${Math.round(255 * (1 - 0.42 * d))})`; c.fillRect(0, 0, W, H); c.restore();
    } else if (s.kind === "comet") {
        const p = s.age / s.dur, hx = W * (1.08 - 1.16 * p), hy = H * (0.1 + 0.3 * p), al = (0.3 + 0.7 * a.night) * k, tx = hx + 230, ty = hy - 70; // from the top right across to the left, tail away from the sun
        c.save(); const g = c.createLinearGradient(hx, hy, tx, ty); g.addColorStop(0, `rgba(230,240,255,${(0.85 * al).toFixed(3)})`); g.addColorStop(1, "rgba(230,240,255,0)");
        c.strokeStyle = g; c.lineCap = "round"; c.lineWidth = 7; c.beginPath(); c.moveTo(hx, hy); c.quadraticCurveTo((hx + tx) / 2, (hy + ty) / 2 - 14, tx, ty); c.stroke(); c.lineWidth = 2.5; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + 150, hy - 55); c.stroke();
        const hg = c.createRadialGradient(hx, hy, 0, hx, hy, 16); hg.addColorStop(0, `rgba(255,255,255,${al.toFixed(3)})`); hg.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = hg; c.fillRect(hx - 16, hy - 16, 32, 32); c.restore();
    } else if (s.kind === "fire") {
        veil("rgba(120,86,60,A)", 0.14);
        if (zoom >= 10) {
            const PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2; c.save();
            for (const f of skyFires(a)) {
                const bx = PX(f.x + 0.5), by = PY(f.y + 0.8); if (bx < -z * 2 || by < -z * 3 || bx > W + z * 2 || by > H + z * 2) continue;
                for (let q = 0; q < 6; q++) { const p = (t * 0.22 + hash(f.x, f.y, 50 + q)) % 1, x = bx + (p * 0.5 + Math.sin(p * 5 + q) * 0.06) * z, y = by - z * (0.5 + p * 1.5); c.fillStyle = `rgba(52,48,46,${(0.5 * (1 - p) * k).toFixed(3)})`; c.beginPath(); c.arc(x, y, z * (0.1 + 0.22 * p), 0, 6.2832); c.fill(); } // the smoke
                for (let q = 0; q < 5; q++) { // tongues of flame, each flickering on its own beat
                    const fx = bx + (q - 2) * z * 0.15, fl = 0.55 + 0.45 * Math.sin(t * (9 + q * 2.3) + q * 1.7), hh = z * (0.28 + 0.2 * fl) * (1 - Math.abs(q - 2) * 0.17) * Math.min(1, k * 2);
                    c.fillStyle = "rgba(255,120,30,.85)"; c.beginPath(); c.moveTo(fx - z * 0.09, by - z * 0.35); c.quadraticCurveTo(fx - z * 0.05, by - z * 0.35 - hh * 0.6, fx, by - z * 0.35 - hh); c.quadraticCurveTo(fx + z * 0.05, by - z * 0.35 - hh * 0.6, fx + z * 0.09, by - z * 0.35); c.closePath(); c.fill();
                    c.fillStyle = "rgba(255,214,90,.9)"; c.beginPath(); c.moveTo(fx - z * 0.045, by - z * 0.35); c.quadraticCurveTo(fx, by - z * 0.35 - hh * 0.55, fx + z * 0.045, by - z * 0.35); c.closePath(); c.fill();
                }
            }
            c.restore();
        }
    } else if (s.kind === "festive") {
        const sm = a.near !== false && z >= 14;
        if (sm) { // bunting strung between neighbouring buildings, coloured flags on a sagging line
            const PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2, own = owned(S).filter(q => q.b && q.x > cam.x - W / 2 / z - 2 && q.x < cam.x + W / 2 / z + 2 && q.y > cam.y - H / 2 / z - 2 && q.y < cam.y + H / 2 / z + 2), at = new Map(own.map(q => [K(q.x, q.y), q])), FL = ["#e0503f", "#f2c744", "#3f8fd6", "#f2f2ea", "#58b368"];
            c.save(); c.globalAlpha = Math.min(1, k * 1.6); let n = 0;
            for (const q of own) { const r = at.get(K(q.x + 1, q.y)); if (!r || n++ > 70) continue; const x1 = PX(q.x + 0.5), y1 = PY(q.y + 0.4), x2 = PX(q.x + 1.5), y2 = PY(q.y + 0.4), sag = z * 0.14;
                c.strokeStyle = "rgba(60,44,30,.8)"; c.lineWidth = Math.max(1, z * 0.012); c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo((x1 + x2) / 2, y1 + sag * 2, x2, y2); c.stroke();
                for (let f = 1; f < 6; f++) { const u = f / 6, x = x1 + (x2 - x1) * u, y = y1 + sag * 4 * u * (1 - u) + Math.sin(t * 3 + f + q.x) * z * 0.004; c.fillStyle = FL[(f + q.x + q.y) % 5]; c.beginPath(); c.moveTo(x - z * 0.035, y); c.lineTo(x + z * 0.035, y); c.lineTo(x, y + z * 0.09); c.closePath(); c.fill(); } }
            c.restore();
        }
        const PXs = x => (x - cam.x) * z + W / 2, PYs = y => (y - cam.y) * z + H / 2; c.save(); // sparks and confetti rising over each town
        for (const tw of WORLD.settlements().filter(q => !q.pid)) { const cx = PXs(tw.x + 0.5), cy = PYs(tw.y + 0.5), rr = z * (1.2 + tw.r); if (cx < -rr || cy < -rr || cx > W + rr || cy > H + rr) continue;
            for (let i = 0; i < 26; i++) { const p = (t * 0.18 + P(i, 1)) % 1, x = cx + (P(i, 2) - 0.5) * rr * 1.6 + Math.sin(t * 2 + i) * z * 0.12, y = cy + rr * 0.3 - p * rr * 1.3; c.fillStyle = ["#f2c744", "#e0503f", "#7fd0ff", "#fff3c4"][i & 3]; c.globalAlpha = Math.min(1, (1 - p) * 2) * Math.min(1, k * 2); c.fillRect(x, y, Math.max(1.5, z * 0.03), Math.max(1.5, z * 0.03)); } }
        c.restore();
    }
}

// --- WILDLIFE ---
// Birds in loose flocks with their shadows (by day), fish jumping in the water (zoomed in) and fireflies in the woods (close up, at night). All worked out from tile positions and the clock: nothing is kept or saved.
function drawBirds(c, W, H, a) {
    const z = zoom, t = performance.now() / 1000; if (z < 8 || a.night > 0.5 || (a.sky && ["rain", "snow", "dust", "fire"].includes(a.sky.kind))) return;
    const sh = a.sh || SUN_STILL, L = 30, wrap = (v, c0) => ((((v - c0 + L / 2) % L) + L) % L) - L / 2; // flocks repeat every L tiles, so there is usually one near the view
    c.save(); c.lineCap = "round"; c.lineWidth = Math.max(1, z * 0.045);
    for (let f = 0; f < 3; f++) {
        const dir = f % 2 ? -1 : 1, x = cam.x + wrap(hash(f, 1, 81) * L + t * dir * (1.1 + 0.4 * hash(f, 2, 81)), cam.x), y = cam.y + wrap(hash(f, 3, 81) * L + t * 0.25 + Math.sin(t * 0.2 + f * 2) * 2, cam.y);
        for (let i = 0, n = 4 + Math.floor(hash(f, 4, 81) * 4); i < n; i++) {
            const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, px = (x - dir * row * 0.45 - cam.x) * z + W / 2, py = (y + side * row * 0.3 + Math.sin(t * 1.7 + i) * 0.06 - cam.y) * z + H / 2, s = z * 0.24, flap = Math.sin(t * 7 + i * 1.3 + f) * s * 0.6;
            if (px < -z * 3 || py < -z * 3 || px > W + z * 3 || py > H + z * 3) continue;
            c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.ellipse(px + sh.dx * z * 1.4, py + sh.dy * z * 1.4, s * 0.7, s * 0.25, 0, 0, 6.2832); c.fill();
            c.strokeStyle = "#2f2a26"; c.beginPath(); c.moveTo(px - s, py - flap); c.quadraticCurveTo(px - s * 0.4, py - s * 0.25, px, py); c.quadraticCurveTo(px + s * 0.4, py - s * 0.25, px + s, py - flap); c.stroke();
        }
    }
    c.restore();
}
function eachVisibleTile(W, H, chance, seed, fn) { // a fixed random few of the tiles in view
    const z = zoom, x0 = Math.floor(cam.x - W / 2 / z), x1 = Math.ceil(cam.x + W / 2 / z), y0 = Math.floor(cam.y - H / 2 / z), y1 = Math.ceil(cam.y + H / 2 / z);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (hash(x, y, seed) < chance) fn(x, y, (x - cam.x) * z + W / 2, (y - cam.y) * z + H / 2);
}
function drawFish(c, W, H, a) {
    const z = zoom, t = performance.now() / 1000; if (z < 14) return;
    c.save(); c.lineWidth = Math.max(1, z * 0.025);
    eachVisibleTile(W, H, 0.12, 82, (x, y, px, py) => {
        const age = (t + hash(x, y, 83) * 11) % 11; if (age > 1.6 || !TD[terrainAt(x, y)].water) return;
        const cx = px + z * 0.5, cy = py + z * 0.55;
        c.strokeStyle = `rgba(235,248,255,${(0.7 * (1 - age / 1.6)).toFixed(3)})`; c.beginPath(); c.ellipse(cx, cy, z * (0.08 + age * 0.22), z * (0.04 + age * 0.1), 0, 0, 6.2832); c.stroke();
        if (age < 0.6) { const p = age / 0.6; c.save(); c.translate(cx + (p - 0.5) * z * 0.4, cy - Math.sin(p * Math.PI) * z * 0.35); c.rotate((p - 0.5) * 2); c.fillStyle = "#b9cbd6"; c.beginPath(); c.ellipse(0, 0, z * 0.11, z * 0.04, 0, 0, 6.2832); c.moveTo(-z * 0.09, 0); c.lineTo(-z * 0.17, -z * 0.05); c.lineTo(-z * 0.17, z * 0.05); c.fill(); c.restore(); }
    });
    c.restore();
}
function drawFireflies(c, W, H, a) { // after the night wash, so that they shine
    const z = zoom, t = performance.now() / 1000; if (z < 18 || a.night < 0.45 || (a.season && a.season.snow > 0.1) || (a.sky && ["rain", "snow"].includes(a.sky.kind))) return;
    c.save(); c.globalCompositeOperation = "lighter";
    eachVisibleTile(W, H, 0.3, 84, (x, y, px, py) => {
        if (terrainAt(x, y) !== "forest") return;
        for (let i = 0; i < 3; i++) {
            const s = hash(x, y, 85 + i) * 20, on = Math.max(0, Math.sin(t * 1.9 + s * 7)); if (on < 0.1) continue;
            const fx = px + z * (0.5 + 0.4 * Math.sin(t * 0.5 + s)), fy = py + z * (0.5 + 0.35 * Math.sin(t * 0.8 + s * 2)), r = Math.max(1.2, z * 0.028);
            c.fillStyle = `rgba(210,255,110,${(0.22 * on).toFixed(3)})`; c.beginPath(); c.arc(fx, fy, r * 3, 0, 6.2832); c.fill();
            c.fillStyle = `rgba(245,255,190,${(0.95 * on).toFixed(3)})`; c.beginPath(); c.arc(fx, fy, r, 0, 6.2832); c.fill();
        }
    });
    c.restore();
}

// --- ACTIVITY ---
// What the settlement is doing: at each worked deposit the goods rise from the ground, chips and dust fly, and porters carry loads to the nearest depot. Only for show: nothing here changes the game.
let ACT = { at: -1e9, S: null, list: [] };
function activityList() {
    const now = performance.now(); if (ACT.S === S && now - ACT.at < 2000) return ACT.list;
    const ts = Object.values(S.own), mines = minesOf(ts), depots = ts.filter(t => isDepot(t.b)), list = [];
    G.jobs.forEach(j => {
        const n = S.jobs[j.id] || 0, i = G.deposits.findIndex(d => d.id === j.deposit); if (!n || i < 0 || !mines[i].length) return;
        const res = G.resources.find(r => r.id === Object.keys(j.outputs)[0]); if (!res) return;
        const spots = mines[i].slice().sort((p, q) => hash(p.x, p.y, 90 + i) - hash(q.x, q.y, 90 + i)).slice(0, Math.min(14, Math.ceil(Math.sqrt(n) * 2))); // more hands, more places at work
        for (const t of spots) { let to = null, m = Infinity; for (const d of depots) { const v = dist(t, d); if (v < m) { m = v; to = d; } } list.push({ x: t.x, y: t.y, to, far: m, icon: res.icon || "\u2022", s: hash(t.x, t.y, 91 + i) }); }
    });
    ACT = { at: now, S, list }; return list;
}
function drawActivity(c, W, H) {
    const z = zoom, t = performance.now() / 1000; if (z < 16) return;
    const X = x => (x + 0.5 - cam.x) * z + W / 2, Y = y => (y + 0.5 - cam.y) * z + H / 2;
    c.save(); c.textAlign = "center"; c.textBaseline = "middle";
    for (const a of activityList()) {
        const x = X(a.x), y = Y(a.y);
        if (a.to && a.far > 0 && a.far < 40) { // a porter: out empty, back to the depot laden
            const u = (t * 0.9 / a.far + a.s * 2) % 2, laden = u < 1, p = laden ? u : 2 - u, px = x + (X(a.to.x) - x) * p, py = y + (Y(a.to.y) - y) * p + z * 0.2 - Math.abs(Math.sin(t * 9 + a.s * 9)) * z * 0.05;
            if (px > -z && py > -z && px < W + z && py < H + z) {
                c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.ellipse(px, py + z * 0.13, z * 0.1, z * 0.045, 0, 0, 6.2832); c.fill();
                c.fillStyle = "#c8673a"; c.fillRect(px - z * 0.055, py - z * 0.05, z * 0.11, z * 0.16); c.fillStyle = "#f1c9a0"; c.beginPath(); c.arc(px, py - z * 0.1, z * 0.055, 0, 6.2832); c.fill();
                if (laden) { c.font = `${z * 0.24}px sans-serif`; c.fillStyle = "#fff"; c.fillText(a.icon, px, py - z * 0.27); }
            }
        }
        if (x < -z || y < -z || x > W + z || y > H + z) continue;
        const beat = (t * 1.6 + a.s * 7) % 1; // chips at each stroke of the work
        c.fillStyle = `rgba(255,226,160,${(1 - beat).toFixed(2)})`;
        for (let k = 0; k < 4; k++) { const an = -0.4 - k * 0.75; c.fillRect(x + Math.cos(an) * beat * z * 0.32, y + Math.sin(an) * beat * z * 0.32 + beat * beat * z * 0.22, Math.max(1.5, z * 0.035), Math.max(1.5, z * 0.035)); }
        const rise = (t * 0.33 + a.s) % 1;
        c.globalAlpha = Math.min(1, (1 - rise) * 2.2); c.font = `${z * 0.36}px sans-serif`; c.fillStyle = "#fff"; c.fillText(a.icon, x, y - rise * z * 0.85); c.globalAlpha = 1;
    }
    c.restore();
}

// The network views (the drop and bolt buttons on the map): what each source reaches, the flow along its lines to those it serves, and whoever is left out.
let NETVIEW = null;
const NETS = {
    water: { icon: "\uD83D\uDCA7", net: () => waterNet(S), radius: waterRadius, rgb: "60,220,220", dark: "rgba(30,120,130,.9)", light: "#b8fff4", text: n => `Water: ${Math.round(n.cover * 100)}% of ${n.homes} homes` },
    commute: { icon: "\uD83D\uDEB6", net: () => commuteNet(S), radius: () => 0, rgb: "150,230,140", dark: "rgba(50,110,50,.9)", light: "#d6ffcc", text: n => `Commute: ${Math.round(n.cover * 100)}% of ${n.shops} workplaces near a home` },
    power: { icon: "\u26A1", net: () => powerNet(S), radius: powerRadius, rgb: "255,200,60", dark: "rgba(150,100,20,.9)", light: "#fff3b0", text: n => `Power: ${Math.round(n.cover * 100)}% of ${n.shops} workshops` },
};
function drawAtmosphere(c, W, H, a, near) {
    drawSkyAll(c, W, H, a, near);
    drawMills(c, W, H);
    const bar = document.querySelector && document.querySelector(".mapbtns");
    if (bar && !bar.querySelector("[data-net]")) for (const id in NETS) {
        const b = document.createElement("button"); b.dataset.net = id; b.textContent = NETS[id].icon; b.title = id + " view";
        b.onclick = () => { NETVIEW = NETVIEW === id ? null : id; bar.querySelectorAll("[data-net]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.net === NETVIEW))); drawMap(); };
        bar.append(b);
    }
    if (NETVIEW) drawNet(c, W, H, NETS[NETVIEW]);
}
function drawMills(c, W, H) { // turning sails and wheels
    const z = zoom, t = performance.now() / 1000; if (z < 16) return;
    c.save(); c.lineCap = "round";
    for (const p of powerNet(S).sources) {
        const x = (p.x + 0.5 - cam.x) * z + W / 2, y = (p.y + 0.4 - cam.y) * z + H / 2, wheel = p.b === "waterwheel", r = z * (wheel ? 0.3 : 0.45);
        if (x < -z || y < -z || x > W + z || y > H + z) continue;
        c.strokeStyle = wheel ? "#6b4524" : "#f4ead2"; c.lineWidth = Math.max(1.5, z * 0.07);
        for (let i = 0, n = wheel ? 8 : 4; i < n; i++) { const an = t * (wheel ? 1.1 : 1.8) + i * 6.2832 / n; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); c.stroke(); }
        if (wheel) { c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.stroke(); }
    }
    c.restore();
}
function drawNet(c, W, H, k) {
    const z = zoom, t = performance.now() / 1000, net = k.net(), X = p => (p.x + 0.5 - cam.x) * z + W / 2, Y = p => (p.y + 0.5 - cam.y) * z + H / 2;
    c.save(); c.fillStyle = "rgba(8,10,20,.55)"; c.fillRect(0, 0, W, H);
    for (const p of net.sources) {
        const r = k.radius(p.b) * z, x = X(p), y = Y(p), wave = (((t * 0.5 + p.x * 0.13) % 1) + 1) % 1; // kept in 0..1: west of the origin % is negative, and arc() throws on a negative radius
        c.fillStyle = `rgba(${k.rgb},.025)`; c.strokeStyle = `rgba(${k.rgb},.4)`; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill(); c.stroke();
        c.strokeStyle = `rgba(${k.rgb},${(0.5 * (1 - wave)).toFixed(2)})`; c.beginPath(); c.arc(x, y, r * wave, 0, 6.2832); c.stroke();
    }
    const lines = () => { c.beginPath(); for (const [h, p] of net.links) { c.moveTo(X(p), Y(p)); c.lineTo(X(h), Y(p)); c.lineTo(X(h), Y(h)); } c.stroke(); };
    c.strokeStyle = k.dark; c.lineWidth = Math.max(1.5, z * 0.12); c.lineJoin = "round"; lines();
    c.strokeStyle = k.light; c.lineWidth = Math.max(1, z * 0.05); c.setLineDash([z * 0.12, z * 0.28]); c.lineDashOffset = -t * z * 0.9; lines(); c.setLineDash([]);
    c.textAlign = "center"; c.textBaseline = "middle"; c.font = `${Math.max(9, z * 0.55)}px sans-serif`; c.fillStyle = "#fff";
    for (const p of net.sources) c.fillText(p.b === "center" ? "\u26F2" : bOf(p.b).icon, X(p), Y(p));
    const beat = 0.5 + 0.5 * Math.sin(t * 4);
    for (const h of net.dry) { c.fillStyle = `rgba(255,90,70,${(0.35 + 0.4 * beat).toFixed(2)})`; c.beginPath(); c.arc(X(h), Y(h), z * (0.25 + 0.08 * beat), 0, 6.2832); c.fill(); }
    const label = k.text(net);
    c.font = "600 13px sans-serif"; c.fillStyle = "rgba(10,14,24,.85)"; c.fillRect(10, 10, c.measureText(label).width + 20, 26); c.fillStyle = k.light; c.textAlign = "left"; c.fillText(label, 20, 23);
    c.restore();
}

function drawSkyAll(c, W, H, a, near) { // sky and life, then the time of day and the season as one multiplied wash over the picture, then the glow of the towns and windows at night (near: the renderer's own picture is showing, not the far view)
    if (!a) return;
    if (near && a.life) safely("villagers", () => drawLife(c, W, H, a));
    if (near && a.activity) safely("activity", () => drawActivity(c, W, H));
    const wild = near && a.wildlife;
    if (wild) safely("wildlife", () => { drawFish(c, W, H, a); drawBirds(c, W, H, a); });
    if (a.clouds !== "off" || (a.sky && a.sky.kind === "mist")) safely("clouds", () => drawClouds(c, W, H, a));
    if (a.sky) { a.near = near; safely("weather", () => drawSky(c, W, H, a)); }
    if (!a.on) { if (near && a.sky && (a.sky.kind === "fire" || a.sky.kind === "festive")) safely("lights", () => drawLights(c, W, H, a)); return; }
    let done = false; if (a.world) { safely("world tint", () => { done = drawWorldTint(c, W, H, a); }); }
    const t = a.tint;
    if (!done && (t[0] < 0.995 || t[1] < 0.995 || t[2] < 0.995)) { c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = `rgb(${Math.round(t[0] * 255)},${Math.round(t[1] * 255)},${Math.round(t[2] * 255)})`; c.fillRect(0, 0, W, H); c.restore(); }
    if (near && ((a.world ? a.lights : a.glow > 0.05) || (a.sky && (a.sky.kind === "fire" || a.sky.kind === "festive")))) safely("lights", () => drawLights(c, W, H, a));
    if (wild) safely("fireflies", () => drawFireflies(c, W, H, a));
}
const FXOFF = {};
function safely(name, fn) { // an effect that throws is switched off for the session (and says so once) rather than breaking the map
    if (FXOFF[name]) return;
    try { fn(); } catch (e) { FXOFF[name] = true; if (typeof console !== "undefined") console.warn("Settlement: the " + name + " effect failed and is switched off for this session", e); }
}

const GLOW = new Map();
function glowSprite(size, warm) { // a soft round light, kept per size
    const k = Math.round(size / 4) * 4 + "|" + warm; let g = GLOW.get(k);
    if (g !== undefined) return g;
    const dpr = window.devicePixelRatio || 1, px = Math.max(8, Math.round(size * dpr)), cv = mkLayer(px, px);
    if (cv) { const x = cv.getContext("2d"), r = px / 2, gr = x.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, warm ? "rgba(255,214,140,.6)" : "rgba(255,226,170,.42)"); gr.addColorStop(0.45, warm ? "rgba(255,170,70,.24)" : "rgba(255,190,100,.16)"); gr.addColorStop(1, "rgba(255,150,50,0)"); x.fillStyle = gr; x.fillRect(0, 0, px, px); g = cv; } else g = null;
    if (GLOW.size > 40) GLOW.clear();
    GLOW.set(k, g); return g;
}
function drawLights(c, W, H, a) { // on a world map each light has its own night (it is dark where the sun is down, not everywhere at once)
    const z = zoom, ww = W / 2, hh = H / 2, nightAt = (x, y) => { if (!a.world) return a.glow; const p = tileLL(Math.floor(x), Math.floor(y)); return p ? smooth01((0.12 - sinElev(p.lat, p.lon, a.world)) / 0.37) : a.glow; };
    c.save(); c.globalCompositeOperation = "lighter";
    const sk = a.sky, force = sk && sk.kind === "festive" ? 0.5 * sk.k : 0;
    const put = (x, y, size, warm, k, only) => { // only: a glow that does not wait for night (flames, festival lanterns)
        const px = (x - cam.x) * z + ww, py = (y - cam.y) * z + hh; if (px < -size || py < -size || px > W + size || py > H + size) return;
        const n = only !== undefined ? only : Math.max(nightAt(x, y) * k, force * (k >= 1 ? 1 : 0)); if (n < 0.04) return; const g = glowSprite(size, warm); if (g) { c.globalAlpha = Math.min(1, n); c.drawImage(g, px - size / 2, py - size / 2, size, size); }
    };
    if (z >= 9) {
        const lit = st => { for (const t of owned(st)) if (t.b && !/farm|field/.test(t.b)) put(t.x + 0.5, t.y + 0.55, z * (t.b === "center" ? 2.4 : 1.2), t.b === "center" ? 1 : 0, 1); };
        lit(S); (S.rivals || []).forEach(r => lit(r.st));
    }
    for (const s of WORLD.settlements()) put(s.x + 0.5, s.y + 0.5, z * (3 + s.r * 2), 0, 0.6); // the glow of a whole town, which grows with it
    if (sk && sk.kind === "fire") for (const f of skyFires(a)) put(f.x + 0.5, f.y + 0.6, z * 2.4, 1, 1, 0.85 * sk.k); // the burning buildings light the night and the day alike
    if (a.roads && z >= 12) for (const l of WORLD.roads().lamps) put(l.x + 0.5 + l.dx, l.y + 0.5 + l.dy - 0.33, z * 0.9, 1, 0.55); // the lamps along the roads
    c.restore();
}

let ATMOK = "";
function atmoTick() { // once a second: when the time of day or the season has moved enough to show, redraw the map (the cached picture is repainted only if the sun or season stepped)
    const rd = curRenderer(); if (!rd || typeof document === "undefined" || document.hidden) return;
    const a = atmosphere(optsOf(rd)), k = a.bkey + "#" + a.tkey;
    if (k !== ATMOK) { ATMOK = k; drawMap(); }
}

async function useRenderer() { // load the selected renderer script on first use; fall back to classic if it can't be loaded
    const id = SETTINGS.render.renderer;
    if (!RENDERERS[id]) {
        try {
            const r = await fetchFresh(`render-${id}.js`);
            if (r.ok) { const sc = document.createElement("script"); sc.textContent = (await r.text()) + `\n//# sourceURL=render-${id}.js`; document.body.append(sc); }
        } catch (e) { /* offline or missing */ }
        if (!RENDERERS[id] && id !== "classic") { SETTINGS.render.renderer = "classic"; return useRenderer(); }
    }
    syncAnim(); drawMap();
}

const skyOn = () => { // drifting clouds are showing, or villagers and smoke are (they need a close zoom)
    const r = curRenderer(); if (!r || !S || !r.options) return false; const o = optsOf(r); return !!NETVIEW || (o.weather !== false && !!skyNow() && !FXOFF.weather) || (!!o.clouds && o.clouds !== "off" && !FXOFF.clouds) || (!!o.life && zoom >= 18 && !FXOFF.villagers) || (!!o.wildlife && zoom >= 8 && zoom >= ZFAR && !FXOFF.wildlife) || (!!o.activity && zoom >= 16 && !FXOFF.activity && activityList().length > 0);
};

const cartsMoving = () => typeof cartsOn === "function" && cartsOn();
function syncAnim() { // renderers with animated: true, and the resource flow lines when they are showing, get a repaint every frame while the tab is visible
    if (animOn) return;
    const want = () => { const r = curRenderer(); return !!((r && r.animated) || flowsOn() || skyOn() || cartsMoving()); };
    if (!want()) return;
    animOn = true;
    let last = 0, cost = 0, failed = false;
    const tick = (now) => { // flow lines alone repaint at about 30 frames a second (the dashes move slowly), clouds and villagers at about 12; an animated renderer at the full rate
        try {
            if (!want()) { animOn = false; return; }
            const r = curRenderer();
            if (!document.hidden && ((r && r.animated) || now - last >= (flowsOn() || cartsMoving() ? FLOW_MS : skyNow() ? 40 : SKY_MS)) && now - last >= cost * 3) {
                last = now; const t0 = performance.now(); drawMap(); cost += (Math.min(performance.now() - t0, 250) - cost) * 0.3;
            }
        } catch (e) { if (!failed) console.error("Settlement: a map animation frame failed", e); failed = true; } // one bad frame must not stop the animation for good
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

// --- RESOURCE FLOW LINES ---
// Zoomed in (FLOWZ pixels per tile or more), every tile you work for a deposit gets a line to its nearest depot, with pulses running along it: the line
// shows how far that resource has to travel (white up to the free hauling radius, then yellow to red as the distance costs more and more efficiency, using
// the game's own distancePenalty) and the pulse speed how much is moving; each resource has its own pulse colour. It mirrors the hauling model (haul() in map.js), which is a mean distance per deposit type, so every tile of a worked type is drawn with its share.
const FLOWZ = 12, FX = { key: "", routes: [] };
const resHue = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }; // resources have icons but no colour, so each gets a stable hue of its own
const flowsOn = () => !!S && SETTINGS.layout.flows !== false && zoom >= Math.max(FLOWZ, ZFAR);
function flowRoutes() {
    const key = S.rev + "|" + Object.keys(S.own).length + "|" + Math.floor(S.time / 2); // refreshed every couple of seconds, not every frame
    if (FX.key === key) return FX.routes;
    FX.key = key; FX.routes = [];
    const ts = owned(S), depots = ts.filter(t => isDepot(t.b)); if (!depots.length) return FX.routes;
    const H = flows(S, 1).harvest, M = G.map, free = M.freeRadius;
    G.deposits.forEach(d => {
        const rate = H[d.id] || 0; if (rate <= 0) return;
        const mine = ts.filter(t => !isDepot(t.b) && dterr(d).includes(terrainAt(t.x, t.y))); if (!mine.length) return;
        const color = `hsl(${resHue(d.resource)}, 75%, 62%)`;
        mine.forEach(t => {
            let p = depots[0], m = Infinity; for (const q of depots) { const e = dist(t, q); if (e < m) { m = e; p = q; } }
            const loss = Math.max(0, Math.min(1, M.distancePenalty * (m - free) / (1 - M.minEfficiency))); // 0 at the free radius, 1 once efficiency hits its floor
            FX.routes.push({ x0: t.x, y0: t.y, x1: p.x, y1: p.y, len: m, far: m > free, loss, color, flow: rate / mine.length, under: m > free ? `hsla(${Math.round(55 - 55 * loss)}, 90%, 55%, ${(0.3 + 0.45 * loss).toFixed(2)})` : "rgba(255,255,255,0.16)", speed: Math.round((0.5 + Math.min(2, rate / mine.length * 3)) * 4) / 4 }); // under: the plain line's colour; speed: how fast the dashes run, in quarter steps so that routes can be drawn in batches
        });
    });
    return FX.routes;
}
function drawFlows(c, W, H) {
    const z = zoom, PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2, t = performance.now() / 1000;
    const vx0 = cam.x - W / 2 / z - 1, vx1 = cam.x + W / 2 / z + 1, vy0 = cam.y - H / 2 / z - 1, vy1 = cam.y + H / 2 / z + 1;
    const routes = flowRoutes().filter(r => Math.max(r.x0, r.x1) >= vx0 && Math.min(r.x0, r.x1) <= vx1 && Math.max(r.y0, r.y1) >= vy0 && Math.min(r.y0, r.y1) <= vy1).slice(0, 600);
    if (!routes.length) return;
    c.save(); c.lineCap = "round"; c.lineJoin = "round";
    // One stroke per style, not per route: the plain lines grouped by colour, the moving dashes by colour and speed (a canvas stroke has a fixed cost, and a late game has hundreds of routes).
    const by = (key, keep) => { const g = new Map(); routes.forEach(r => { if (!r.len) return; const k = key(r); let l = g.get(k); if (!l) g.set(k, l = []); l.push(r); }); return g; };
    const strokeAll = list => { c.beginPath(); list.forEach(r => { c.moveTo(PX(r.x0 + 0.5), PY(r.y0 + 0.5)); c.lineTo(PX(r.x1 + 0.5), PY(r.y0 + 0.5)); c.lineTo(PX(r.x1 + 0.5), PY(r.y1 + 0.5)); }); c.stroke(); }; // along x, then along y, which is how hauling distance is measured
    c.setLineDash([]); c.lineWidth = Math.max(1, z * 0.06);
    by(r => r.under).forEach((list, style) => { c.strokeStyle = style; strokeAll(list); });
    c.lineWidth = Math.max(2, z * 0.11); c.setLineDash([z * 0.3, z * 0.7]); c.globalAlpha = 0.9;
    by(r => r.color + "|" + r.speed).forEach((list, k) => { c.strokeStyle = list[0].color; c.lineDashOffset = -t * z * list[0].speed; strokeAll(list); });
    c.restore();
}

// --- THE BASE LAYER (cached) AND THE LIVE OVERLAY ---
// Terrain, buildings and territory only change when the player's or a neighbour's land or buildings change, or the camera does, yet a renderer repaints all of it. So the renderer's
// picture is kept on an offscreen canvas that is a little bigger than the screen (a margin of a quarter of the screen on each side): dragging only moves that picture, and
// the per-frame things (resource pulses, shore rings, the selection box) are drawn over it. The picture is repainted when the zoom settles, the margin runs out, the screen
// size or the renderer's options change, or something the renderer draws changed (mapSig). A renderer with animated: true is never cached. Where no offscreen canvas can be made
// (a test page) everything is drawn live as before.
const BASE = { cv: null, S: null, key: "", sig: "", snap: null, cam: null, zoom: 0, Wp: 0, Hp: 0, mx: 0, my: 0, dpr: 1, timer: 0, force: false }, SIG = { at: -1e9, S: null, v: "" };
const BASEWORLD = Object.create(WORLD); BASEWORLD.selected = () => null; // the world as the cached picture sees it (anything added to WORLD later shows through); the selection box is drawn over the picture, so a tap does not repaint it
const ZOOM_SETTLE_MS = 140; // while the zoom is still changing the cached picture is scaled instead of repainted
const perfT = (name, fn) => typeof PERF !== "undefined" ? PERF.t(name, fn) : fn(), perfN = name => { if (typeof PERF !== "undefined" && PERF.n) PERF.n(name); }; // the ?perf overlay (perf.js loads later than this file, and not at all in some tests)
let MAPSEEN = ""; // the signature of what the map last showed

function mkLayer(w, h) { // an offscreen canvas of w x h pixels, or null where the page cannot make one
    try { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; return cv && typeof cv.getContext === "function" && cv.getContext("2d") ? cv : null; } catch (e) { return null; }
}

function mapSig(force) { // a short string that changes whenever land, buildings, or who holds what, change (what the renderers draw); worked out at most every 750 ms, so a building finishing on its own cannot force repaints of the cached picture more than about once a second (renderMap, which every player action goes through, asks for it fresh)
    const now = performance.now();
    if (!force && SIG.S === S && now - SIG.at < 750) return SIG.v;
    let h = 0, n = 0;
    const tally = st => { const ts = owned(st); for (let i = 0; i < ts.length; i++) { const t = ts[i], b = t.b; n++; h = (Math.imul(h, 31) + t.x * 7919 + t.y * 104729 + (b ? (b.length + 64 * (t.n || 1)) * 131 + b.charCodeAt(0) * 7 + b.charCodeAt(b.length - 1) * 3 : 0)) | 0; } };
    tally(S); (S.rivals || []).forEach(r => tally(r.st));
    SIG.S = S; SIG.at = now; return (SIG.v = `${n}:${h}:${waterMax(S)}:${WS.owner.size}`);
}
const invalidateMap = () => { SIG.at = -1e9; };

function baseLayout(W, H, dpr) { // the cached picture's size: the screen plus a margin, kept under a pixel budget so a big, sharp screen falls back to a smaller margin
    for (const f of [0.25, 0.12, 0]) {
        const mx = Math.round(W * f), my = Math.round(H * f);
        if ((W + 2 * mx) * dpr * (H + 2 * my) * dpr <= 12e6) return { mx, my, Wp: W + 2 * mx, Hp: H + 2 * my };
    }
    return { mx: 0, my: 0, Wp: W, Hp: H };
}

// Which tiles hold what, as a map from tile to a short tag (whose it is and its building): the picture's snapshot, to find which tiles changed since it was made.
const tileKey = (x, y) => (x + 2000000) * 4000003 + (y + 2000000);
function tileSnap() { const m = new Map(), add = (st, tag) => { for (const t of owned(st)) m.set(tileKey(t.x, t.y), tag + (t.b || "")); }; add(S, "0"); (S.rivals || []).forEach((r, i) => add(r.st, String(i + 1))); return m; }
const STRIP = { cv: null };

// Repaints one rectangle of the cached picture (device pixels, in the picture's own pixels) by having the renderer draw it on a small canvas, a few tiles larger on every side so that blends,
// shorelines and trees reaching in from outside come out right, and copying the middle of that over the picture. false if the small canvas cannot be made.
function repaintRegion(rd, opts, dpr, x0d, y0d, x1d, y1d) {
    const bw = BASE.cv.width, bh = BASE.cv.height; x0d = Math.max(0, x0d); y0d = Math.max(0, y0d); x1d = Math.min(bw, x1d); y1d = Math.min(bh, y1d);
    if (x1d <= x0d || y1d <= y0d) return true;
    const Od = Math.ceil(2 * zoom * dpr), sx = x0d - Od, sy = y0d - Od, wd = x1d - x0d + 2 * Od, hd = y1d - y0d + 2 * Od;
    if (!STRIP.cv || STRIP.cv.width !== wd || STRIP.cv.height !== hd) { const cv = mkLayer(wd, hd); if (!cv) return false; STRIP.cv = cv; }
    const sc = STRIP.cv.getContext("2d"), Ws = wd / dpr, Hs = hd / dpr; sc.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the camera that puts every tile on the small canvas exactly where it is on the picture
    const scam = { x: BASE.cam.x + (sx / dpr + Ws / 2 - BASE.Wp / 2) / zoom, y: BASE.cam.y + (sy / dpr + Hs / 2 - BASE.Hp / 2) / zoom };
    perfT("mapBase", () => rd.draw({ ctx: sc, W: Ws, H: Hs, cam: scam, zoom, time: performance.now() / 1000, world: BASEWORLD, opts }));
    const bc = BASE.cv.getContext("2d"); bc.setTransform(1, 0, 0, 1, 0, 0); bc.imageSmoothingEnabled = false;
    bc.drawImage(STRIP.cv, Od, Od, x1d - x0d, y1d - y0d, x0d, y0d, x1d - x0d, y1d - y0d);
    bc.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
}

function shiftBase(rd, opts, dpr) { // the camera has left the margin: slide the picture to be centred on it again and repaint only the strips that slid into view
    const bw = BASE.cv.width, bh = BASE.cv.height, dx = Math.round((cam.x - BASE.cam.x) * zoom * dpr), dy = Math.round((cam.y - BASE.cam.y) * zoom * dpr);
    if (Math.abs(dx) > bw * 0.6 || Math.abs(dy) > bh * 0.6) return false; // a big jump: start again
    const bc = BASE.cv.getContext("2d"); bc.setTransform(1, 0, 0, 1, 0, 0); bc.imageSmoothingEnabled = false; bc.drawImage(BASE.cv, -dx, -dy); bc.setTransform(dpr, 0, 0, dpr, 0, 0);
    BASE.cam = { x: BASE.cam.x + dx / dpr / zoom, y: BASE.cam.y + dy / dpr / zoom }; // moved by whole device pixels, so nothing is resampled
    perfN("mapShift");
    let ok = true;
    if (dx > 0) ok = repaintRegion(rd, opts, dpr, bw - dx, 0, bw, bh); else if (dx < 0) ok = repaintRegion(rd, opts, dpr, 0, 0, -dx, bh);
    if (ok && dy > 0) ok = repaintRegion(rd, opts, dpr, 0, bh - dy, bw, bh); else if (ok && dy < 0) ok = repaintRegion(rd, opts, dpr, 0, 0, bw, -dy);
    return ok;
}

function patchBase(rd, opts, dpr, sig) { // tiles or buildings changed: repaint just the area around them
    const snap = tileSnap(), old = BASE.snap; if (!old) return false;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
    const note = k => { const y = k % 4000003 - 2000000, x = (k - (y + 2000000)) / 4000003 - 2000000; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; n++; };
    for (const [k, v] of snap) if (old.get(k) !== v) note(k);
    for (const k of old.keys()) if (!snap.has(k)) note(k);
    BASE.snap = snap; BASE.sig = sig;
    if (!n) return true;
    perfN("mapPatch");
    const z = zoom, px = x => ((x - BASE.cam.x) * z + BASE.Wp / 2) * dpr, py = y => ((y - BASE.cam.y) * z + BASE.Hp / 2) * dpr, pad = 2 * z * dpr; // buildings, trees and borders reach out of their tile
    const rx0 = Math.floor(px(x0) - pad), rx1 = Math.ceil(px(x1 + 1) + pad), ry0 = Math.floor(py(y0) - pad), ry1 = Math.ceil(py(y1 + 1) + pad);
    if (rx1 < 0 || ry1 < 0 || rx0 > BASE.cv.width || ry0 > BASE.cv.height) return true; // all of it off the picture
    if ((rx1 - rx0) * (ry1 - ry0) > BASE.cv.width * BASE.cv.height * 0.5) return false; // more than half: repaint it all
    return repaintRegion(rd, opts, dpr, rx0, ry0, rx1, ry1);
}

function paintBase(c, rd, W, H, dpr) { // draws the renderer's picture through the cache; false if there is no offscreen canvas (the caller then draws live)
    const L = baseLayout(W, H, dpr), opts = optsOf(rd), sig = mapSig();
    ATMO = atmosphere(opts);
    const key = [SETTINGS.render.renderer, JSON.stringify(opts), L.Wp, L.Hp, dpr, placing, WSEED, WMAPID, WWRAP ? 1 : 0, waterMax(S), ATMO.bkey].join("|"); // everything but the tiles and the camera (the sun, season and town sizes are in it, in steps)
    const same = BASE.cv && BASE.S === S && BASE.dpr === dpr && BASE.Wp === L.Wp && BASE.Hp === L.Hp && BASE.key === key;
    const hold = same && !BASE.force && BASE.zoom !== zoom && BASE.zoom / zoom < 2 && zoom / BASE.zoom < 2 && typeof setTimeout === "function"; // the zoom changed and nothing else did
    let fresh = same && BASE.zoom === zoom; // can the cached picture be brought up to date without repainting it all?
    if (fresh && (Math.abs(cam.x - BASE.cam.x) * zoom > L.mx * 0.5 || Math.abs(cam.y - BASE.cam.y) * zoom > L.my * 0.5)) fresh = shiftBase(rd, opts, dpr); // slide at half the margin: smaller strips, and a drag never reaches the edge of the picture
    if (fresh && BASE.sig !== sig) fresh = patchBase(rd, opts, dpr, sig);
    if (fresh) { /* still valid: just move it */ }
    else if (hold) { // scale what is cached now, and repaint once the zoom has settled; what the scaled picture does not reach is cleared, so older frames never show through
        if (BASE.holdZoom !== zoom) { // re-arm only when the zoom itself moved: the flow-line loop calls drawMap every ~33 ms, and re-arming on every call meant the settle timer never fired, so the scaled picture stayed (and panning showed black past its edge)
            BASE.holdZoom = zoom; if (BASE.timer) clearTimeout(BASE.timer);
            BASE.timer = setTimeout(() => { BASE.timer = 0; BASE.force = true; drawMap(); }, ZOOM_SETTLE_MS);
        }
        const r = zoom / BASE.zoom;
        c.fillStyle = "#0b0d10"; c.fillRect(0, 0, W, H);
        c.imageSmoothingEnabled = true;
        c.drawImage(BASE.cv, W / 2 - BASE.Wp / 2 * r + (BASE.cam.x - cam.x) * zoom, H / 2 - BASE.Hp / 2 * r + (BASE.cam.y - cam.y) * zoom, BASE.cv.width / dpr * r, BASE.cv.height / dpr * r);
        return true;
    } else {
        const bw = Math.round(L.Wp * dpr), bh = Math.round(L.Hp * dpr);
        if (!BASE.cv || BASE.cv.width !== bw || BASE.cv.height !== bh) { const cv = mkLayer(bw, bh); if (!cv) return false; BASE.cv = cv; }
        if (BASE.timer) { clearTimeout(BASE.timer); BASE.timer = 0; }
        const bc = BASE.cv.getContext("2d"); bc.setTransform(dpr, 0, 0, dpr, 0, 0);
        perfN("mapBuild");
        const was = String(BASE.key || "").split("|"), is = key.split("|"), part = ["renderer", "options", "width", "height", "dpr", "placing", "seed", "map", "wrap", "water", "light"];
        perfN("why:" + (!BASE.key ? "first" : BASE.key !== key ? part.filter((p, i) => was[i] !== is[i]).join("+") || "key" : !same ? "state" : BASE.zoom !== zoom ? "zoom" : BASE.force ? "forced" : "move-or-tiles"));
        perfT("mapBase", () => rd.draw({ ctx: bc, W: L.Wp, H: L.Hp, cam: { x: cam.x, y: cam.y }, zoom, time: performance.now() / 1000, world: BASEWORLD, opts }));
        Object.assign(BASE, { S, key, sig, snap: tileSnap(), cam: { x: cam.x, y: cam.y }, zoom, Wp: L.Wp, Hp: L.Hp, mx: L.mx, my: L.my, dpr, force: false, holdZoom: 0 });
    }
    perfN("mapBlit");
    // lay the picture over the screen, on whole device pixels so that it is never resampled
    const ox = Math.round(((W - BASE.Wp) / 2 + (BASE.cam.x - cam.x) * zoom) * dpr) / dpr, oy = Math.round(((H - BASE.Hp) / 2 + (BASE.cam.y - cam.y) * zoom) * dpr) / dpr;
    c.imageSmoothingEnabled = false; c.drawImage(BASE.cv, ox, oy, BASE.cv.width / dpr, BASE.cv.height / dpr);
    return true;
}

function drawSelection(c, W, H) { // the selected tile's box (drawn here, over the cached picture, so renderers need not)
    if (typeof drawPollution === "function") drawPollution(c, W, H);
    if (typeof drawWorks === "function") drawWorks(c, W, H);
    if (!selTile) return;
    const p = selTile.split(","), z = zoom; c.strokeStyle = "#f1f5f9"; c.lineWidth = 2;
    c.strokeRect((+p[0] - cam.x) * z + W / 2 + 1, (+p[1] - cam.y) * z + H / 2 + 1, z - 2, z - 2);
}

function drawMap() {
    if (typeof window !== "undefined") window.mapDrawn = (window.mapDrawn || 0) + 1; // the GPU pass re-reads the canvas only when this moves
    const rd = curRenderer(), cv = $("map");
    if (!rd || !cv || !S) return; // a popped-out window has no state until the main one sends it
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (!W) return;
    perfT("mapDraw", () => {
        const bw = Math.round(W * dpr), bh = Math.round(Hh * dpr);
        if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; } // keep the bitmap in step with the displayed size, or tiles stretch
        const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
        zoom = clampZoom(zoom); // a smaller map, or the endless one, after a world view
        if (zoom < ZFAR) { drawFar(c, W, Hh); drawAtmosphere(c, W, Hh, atmosphere(optsOf(rd)), false); MAPSEEN = mapSig(); return; }
        if (rd.animated || !paintBase(c, rd, W, Hh, dpr)) {
            ATMO = atmosphere(optsOf(rd));
            rd.draw({ ctx: c, W, H: Hh, cam, zoom, time: performance.now() / 1000, world: WORLD, opts: optsOf(rd) });
            drawAtmosphere(c, W, Hh, ATMO, true);
            if (rd.animated) { /* the renderer draws the selection itself */ } else drawSelection(c, W, Hh);
        } else { drawAtmosphere(c, W, Hh, ATMO, true); drawSelection(c, W, Hh); }
        if (flowsOn() && !NETVIEW) drawFlows(c, W, Hh);
        if (typeof drawCarts === "function" && !NETVIEW) drawCarts(c, W, Hh);
        drawSea(c, W, Hh);
        MAPSEEN = mapSig();
        syncAnim(); // starts or stops the per-frame repaint as the flow lines come into and out of view
    });
    if (MAPFS) updateHud();
}

// --- THE FAR VIEW ---
// Zoomed far out the renderers are bypassed: one flat colour per block of s x s tiles. The blocks are written as one pixel each into a small bitmap (the terrain never changes within a game, and the
// bitmap does not depend on the zoom, only on the block size s), which is scaled up onto the screen in a single drawImage and reused until the view leaves it. Territory and towns are drawn live over it.
const FAR = { cv: null, key: "", a0: 0, b0: 0, cols: 0, rows: 0 };
const colorWord = hex => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ""); return m ? (0xff000000 | (parseInt(m[3], 16) << 16) | (parseInt(m[2], 16) << 8) | parseInt(m[1], 16)) >>> 0 : null; }; // 0xAABBGGRR, as a little-endian Uint32Array sees RGBA bytes

function farPick(s, x, y) { // the terrain a block shows: its centre tile, or once blocks are big, the commonest of four tiles in it (ties go to land), so coasts and islands don't flicker
    if (s < 6) return terrainAt(x + (s >> 1), y + (s >> 1));
    const q = s >> 2, ids = [terrainAt(x + q, y + q), terrainAt(x + s - q, y + q), terrainAt(x + q, y + s - q), terrainAt(x + s - q, y + s - q)]; let best = ids[0], bn = 0;
    for (const id of ids) { let n = 0; for (const j of ids) if (j === id) n++; if (n > bn || (n === bn && TD[best].water && !TD[id].water)) { best = id; bn = n; } }
    return best;
}

function farBitmap(s, va0, vb0, vx1, vy1) { // the cached block bitmap covering the visible blocks (va0..vx1, vb0..vy1), rebuilt with a margin when the view leaves it; null where it cannot be made
    const key = `${s}|${WSEED}|${WMAPID}|${WWRAP ? 1 : 0}|${Object.keys(TD).length}`;
    const covers = FAR.cv && FAR.key === key && va0 >= FAR.a0 && vb0 >= FAR.b0 && vx1 <= FAR.a0 + FAR.cols * s && vy1 <= FAR.b0 + FAR.rows * s;
    if (covers) return FAR;
    const vc = Math.ceil((vx1 - va0) / s) + 1, vr = Math.ceil((vy1 - vb0) / s) + 1, mc = Math.ceil(vc * 0.25), mr = Math.ceil(vr * 0.25);
    const cols = vc + 2 * mc, rows = vr + 2 * mr; if (cols * rows > 900000) return null;
    const words = {}; for (const id in TD) { const w = colorWord(TD[id].color); if (w === null) return null; words[id] = w; }
    const cv = mkLayer(cols, rows); if (!cv) return null;
    const g = cv.getContext("2d"), img = g.createImageData(cols, rows), px = new Uint32Array(img.data.buffer), a0 = va0 - mc * s, b0 = vb0 - mr * s;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) px[j * cols + i] = words[farPick(s, a0 + i * s, b0 + j * s)];
    g.putImageData(img, 0, 0);
    return Object.assign(FAR, { cv, key, a0, b0, cols, rows });
}

function drawFar(c, W, H) { // zoomed far out: flat colour blocks (one per s x s tiles) instead of the renderer, so a screen of tens of thousands of tiles stays quick
    const z = zoom, s = Math.max(1, Math.ceil(4 / z)), PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2;
    const x1 = Math.ceil(cam.x + W / 2 / z), y1 = Math.ceil(cam.y + H / 2 / z), a0 = Math.floor((cam.x - W / 2 / z) / s) * s, b0 = Math.floor((cam.y - H / 2 / z) / s) * s; // blocks sit on a fixed grid, so they don't shimmer while panning
    c.fillStyle = "#0b0d10"; c.fillRect(0, 0, W, H);
    const bm = farBitmap(s, a0, b0, x1, y1);
    if (bm) { // one scaled bitmap; its edges snap to whole device pixels so neighbouring blocks never show gaps
        const dpr = window.devicePixelRatio || 1, rx = v => Math.round(v * dpr) / dpr, dx0 = rx(PX(bm.a0)), dy0 = rx(PY(bm.b0)), dx1 = rx(PX(bm.a0 + bm.cols * s)), dy1 = rx(PY(bm.b0 + bm.rows * s));
        c.imageSmoothingEnabled = false; c.drawImage(bm.cv, 0, 0, bm.cols, bm.rows, dx0, dy0, dx1 - dx0, dy1 - dy0);
    } else for (let y = b0; y <= y1; y += s) for (let x = a0; x <= x1; x += s) { c.fillStyle = TD[farPick(s, x, y)].color; c.fillRect(PX(x), PY(y), s * z + 0.5, s * z + 0.5); }
    const copies = x => { if (!WWRAP) return [x]; const Wd = WMAP.w, out = []; for (let k = Math.ceil((cam.x - W / 2 / z - 1 - x) / Wd); x + k * Wd <= cam.x + W / 2 / z; k++) out.push(x + k * Wd); return out; }; // a wrapping world repeats: draw what you hold in every copy on screen
    const bz = Math.max(z + 0.5, 1.5); // territory stays visible as a speck however far out you are
    const mark = (st, color, alpha, dot) => { // territory tint, plus a dot on built tiles once they are big enough to see
        c.fillStyle = color; c.globalAlpha = alpha;
        for (const k in st.own) { const o = st.own[k], py = PY(o.y); if (py > H || py < -z) continue; for (const x of copies(o.x)) { const px = PX(x); if (px > W || px < -z) continue; c.fillRect(px, py, bz, bz); } }
        if (z >= 3) { c.fillStyle = dot; c.globalAlpha = 0.9; const d = Math.max(1.5, z * 0.45); for (const k in st.own) { const o = st.own[k]; if (!o.b) continue; const py = PY(o.y); if (py > H || py < -z) continue; for (const x of copies(o.x)) { const px = PX(x); if (px > W || px < -z) continue; c.fillRect(px + (z - d) / 2, py + (z - d) / 2, d, d); } } }
        c.globalAlpha = 1;
    };
    (S.rivals || []).forEach(r => mark(r.st, r.color, 0.5, r.color));
    mark(S, "#ffffff", 0.32, "#fde68a");
    c.textAlign = "center"; c.textBaseline = "middle"; // town centres, so you can always find your way back
    const icon = (ct, ic) => { const py = PY(ct.y + 0.5); if (py < -20 || py > H + 20) return; for (const x of copies(ct.x)) { const px = PX(x + 0.5); if (px < -20 || px > W + 20) continue; c.font = Math.max(12, Math.round(z * 4)) + "px sans-serif"; c.fillText(ic, px, py); } };
    (S.rivals || []).forEach(r => icon(r.st.center, r.icon)); icon(S.center, G.map.centerIcon); towns(S).slice(1).forEach(t => icon(t, bOf("townhall").icon));
    if (selTile && S.own[selTile]) { const o = S.own[selTile]; c.strokeStyle = "#e2e8f0"; c.lineWidth = 2; c.strokeRect(PX(o.x) + 1, PY(o.y) + 1, Math.max(2, z - 2), Math.max(2, z - 2)); }
}

// --- FULL SCREEN MAP ---
// The whole Land panel (the map, its buttons and the tile info line) fills the screen: the browser's own full screen where it allows it, and the same layout fixed over the page (the .mapfs class) where it does not
// (a phone, an embedded page). F toggles it, Esc leaves it, and while it is up the arrow keys or WASD pan and + / - zoom. In a window opened from the map's own pop-out button (?panels=land&full=1, for a second
// monitor) the map fills the window for good, and F or the button then adds the browser's full screen on top.
let MAPFS = false, MAPFULLPAGE = false;
const FS_ICON = { // four corners pointing out, and in
    in: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>',
    out: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>' };
const landEl = () => { const m = typeof $ === "function" ? $("map") : null; return m && m.closest ? m.closest(".p-land") : null; };
function mapFull(on) {
    const el = landEl(); if (!el) return;
    const native = !!document.fullscreenElement;
    if (on === undefined) on = !MAPFS;
    if (on) {
        el.classList.add("mapfs"); document.body.classList.add("mapfs-on"); MAPFS = true;
        if (el.requestFullscreen && !native) { try { const r = el.requestFullscreen({ navigationUI: "hide" }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* the fixed layout stays */ } }
    } else {
        if (native && document.exitFullscreen) { try { const r = document.exitFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ } }
        if (!MAPFULLPAGE) { el.classList.remove("mapfs"); document.body.classList.remove("mapfs-on"); MAPFS = false; }
    }
    const b = $("map-full"); if (b) { b.innerHTML = MAPFS ? FS_ICON.out : FS_ICON.in; b.title = MAPFS ? "Leave full screen (Esc)" : "Full screen map (F)"; }
    requestAnimationFrame(() => { drawMap(); }); setTimeout(drawMap, 250); // again once the browser has finished resizing
}
function mapFullToggle() {
    const el = landEl(); if (!el) return;
    if (MAPFULLPAGE) { if (document.fullscreenElement) mapFull(false); else if (el.requestFullscreen) { try { const r = el.requestFullscreen({ navigationUI: "hide" }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ } } return; }
    mapFull(!MAPFS);
}
const pad2 = n => (n < 10 ? "0" : "") + n;
function updateHud() { // in full screen the other panels are out of sight, so the map carries the local time, the season and where the middle of the view is
    const e = $("map-hud"), rd = curRenderer(); if (!e || !MAPFS || !rd || !S) return;
    const a = atmosphere(optsOf(rd)), cp = earthMap() ? centreLL() : null, parts = [];
    if (a.on && a.hour >= 0 && (dayOn(rd) || a.world)) { const h = a.world && cp ? (((12 + (cp.lon - a.world.sl) / 15) % 24) + 24) % 24 : a.hour; parts.push("\u{1F552} " + pad2(Math.floor(h)) + ":" + pad2(Math.floor((h % 1) * 60))); }
    if (a.season && (!cp || Math.abs(cp.lat) > 10)) { const f = cp && cp.lat < 0 ? (a.sf + 0.5) % 1 : a.sf; parts.push(f < 0.24 ? "Spring" : f < 0.52 ? "Summer" : f < 0.78 ? "Autumn" : "Winter"); }
    if (cp) parts.push(fmtLL(cp));
    const txt = parts.join(" \u00b7 "); if (e.textContent !== txt) e.textContent = txt;
}
const dayOn = rd => !!rd && (optsOf(rd).daynight || "off") !== "off";
function bindMapKeys() {
    if (typeof window === "undefined" || window.__mapKeys) return; window.__mapKeys = true;
    document.addEventListener("keydown", e => {
        if (e.ctrlKey || e.metaKey || e.altKey || !landEl()) return;
        const tg = e.target && e.target.tagName; if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT" || (e.target && e.target.isContentEditable)) return;
        const k = e.key; let used = true;
        if (k === "f" || k === "F") mapFullToggle();
        else if (k === "Escape" && MAPFS && !MAPFULLPAGE && !document.fullscreenElement) mapFull(false);
        else if (!MAPFS) used = false;
        else if (k === "ArrowLeft" || k === "a" || k === "A") { cam.x -= 90 / zoom; drawMap(); }
        else if (k === "ArrowRight" || k === "d" || k === "D") { cam.x += 90 / zoom; drawMap(); }
        else if (k === "ArrowUp" || k === "w" || k === "W") { cam.y -= 90 / zoom; drawMap(); }
        else if (k === "ArrowDown" || k === "s" || k === "S") { cam.y += 90 / zoom; drawMap(); }
        else if (k === "+" || k === "=") { zoom = clampZoom(zoom * 1.3); drawMap(); }
        else if (k === "-" || k === "_") { zoom = clampZoom(zoom / 1.3); drawMap(); }
        else if (k === "c" || k === "C" || k === "Home") { recenter(); drawMap(); }
        else used = false;
        if (used) e.preventDefault();
    });
    document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && MAPFS) mapFull(false); else if (MAPFS) { requestAnimationFrame(() => drawMap()); setTimeout(drawMap, 250); } }); // the browser's Esc: leave the fixed layout too
}

function bindMap() { // drag to pan, wheel/pinch/buttons to zoom, tap to select
    const cv = $("map"), ptrs = new Map(); let moved = 0, d0 = 0, z0 = 0;
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const redraw = () => requestAnimationFrame(drawMap);
    cv.onpointerdown = e => {
        cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, pos(e)); moved = 0;
        if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; z0 = zoom; }
    };
    cv.onpointermove = e => {
        if (!ptrs.has(e.pointerId)) return;
        const p = pos(e), q = ptrs.get(e.pointerId);
        if (ptrs.size === 1) { cam.x -= (p.x - q.x) / zoom; cam.y -= (p.y - q.y) / zoom; moved += Math.abs(p.x - q.x) + Math.abs(p.y - q.y); }
        ptrs.set(e.pointerId, p);
        if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; zoom = clampZoom(z0 * Math.hypot(a.x - b.x, a.y - b.y) / d0); moved = 99; }
        redraw();
    };
    const up = e => {
        if (ptrs.size === 1 && moved < 6 && e.type === "pointerup") {
            const p = pos(e); tapTile(K(Math.floor(cam.x + (p.x - cv.clientWidth / 2) / zoom), Math.floor(cam.y + (p.y - cv.clientHeight / 2) / zoom)));
        }
        ptrs.delete(e.pointerId);
    };
    cv.onpointerup = up; cv.onpointercancel = up;
    cv.onwheel = e => { e.preventDefault(); zoom = clampZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); redraw(); };
    $("zoom-in").onclick = () => { zoom = clampZoom(zoom * 1.3); drawMap(); };
    $("zoom-out").onclick = () => { zoom = clampZoom(zoom / 1.3); drawMap(); };
    $("recenter").onclick = () => { recenter(); drawMap(); };
    $("map-full").onclick = mapFullToggle;
    window.addEventListener("resize", redraw);
    bindMapKeys();
}

function bindLand() { // the Land panel's buttons and map input; used by the main window and by a second screen that shows the panel
    $("claim-tile-btn").onclick = claimTile;
    $("road-btn").onclick = roadTile;
    $("sea-btn").onclick = seaTile; $("town-btn").onclick = seaTown;
    $("move-btn").onclick = startMove; bindMap();
    $("demolish-btn").onclick = () => armed($("demolish-btn"), "Tap again: demolish", () => { act("demolish", selTile); if (LINK.sat) { selTile = null; renderAll(); } }, selTile);
}

function drawSea(c, W, H) { // rings on the shore tiles you could settle by sea
    if (!S || zoom < ZFAR || !ports(S).length) return;
    const m = seaReach(S); if (!m.size) return;
    const z = zoom, PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2; let n = 0;
    c.save(); c.strokeStyle = "rgba(125,211,252,0.95)"; c.lineWidth = Math.max(1, z * 0.07);
    m.forEach(e => { const px = PX(e.x + 0.5), py = PY(e.y + 0.5); if (n > 2500 || px < -z || py < -z || px > W + z || py > H + z) return; n++; c.beginPath(); c.arc(px, py, Math.max(2, z * 0.22), 0, 6.2832); c.stroke(); });
    c.restore();
}

// --- PANELS ---

Settlement.panel({
    id: "land", order: 10, title: "Land", col: "b", badge: "land-counter",
    html: `<p class="hint" id="seed-hint"></p>
<div class="mapwrap">
    <canvas id="map"></canvas>
    <div class="mapbtns"><button id="zoom-in">+</button><button id="zoom-out">&minus;</button><button id="recenter" title="Back to town">&#8982;</button><button id="map-full" title="Full screen map (F)">${FS_ICON.in}</button></div>
    <div id="map-hud" class="maphud"></div>
</div>
<div class="button-row" style="margin: 10px 0; align-items: center;">
    <button id="road-btn" style="display:none;">Road</button>
    <button id="claim-tile-btn" style="display:none;">Claim tile</button>
    <button id="sea-btn" style="display:none;">Settle by sea</button>
    <button id="town-btn" style="display:none;">Found a town by sea</button>
    <button id="move-btn" style="display:none;">Move</button>
    <button id="demolish-btn" class="btn-danger" style="display:none;">Demolish</button>
    <span id="tile-info" class="hint" style="margin: 0;"></span>
</div>`,
    build() { renderMap(); },
    update() {
        const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
        set("land-counter", `${ownedCount(S)} tiles owned · ${freeTiles(S)} free`);
        set("seed-hint", `${mapName() ? mapName() + ", seed " + S.seed : "World seed " + S.seed}. Claim tiles next to your land (pricier as you grow) and build on them. Structures are placed automatically; select one on the map to move or demolish it. Depots near deposits cut hauling loss.`);
        $("claim-tile-btn").disabled = selTile === null || !afford(S, claimCost(S));
        if (LINK.sat || (!animOn && MAPSEEN && mapSig(true) !== MAPSEEN)) drawMap(); // a second screen is sent a new state every second, and nothing else would repaint its map; on this screen, repaint when a building or tile has changed since the picture was made
    }
});

Settlement.panel({
    id: "deposits", order: 20, title: "Deposits", col: "b",
    html: `<div id="deposits-list" class="stack-list"></div>`,
    build() { setHTML("deposits-list", G.deposits.map(d => `<div class="row-item"><div class="row-info"><strong>${esc(d.name)}</strong><span id="dep-${d.id}"></span></div></div>`).join("")); },
    update({ harvest }) {
        G.deposits.forEach(d => {
            const s = S.dep[d.id], hl = haul(S, d.id), rate = harvest[d.id] || 0, e = $("dep-" + d.id); if (!e) return;
            const yieldText = d.regrow ? `yield ${s.cap > 0 ? Math.round(100 * s.amt / s.cap) : 0}% (regrows)` : rate > 0 ? `lasts ${dur(s.amt / rate)} at this rate` : s.amt > 0 ? "finite, untouched" : "exhausted";
            e.textContent = `${Math.floor(s.amt)} / ${s.cap} ${d.resource} · ${yieldText} · hauling ${Math.round(hl.eff * 100)}%, avg ${hl.avg.toFixed(1)} tiles${hl.road ? " (roads help)" : ""}`;
        });
    }
});
