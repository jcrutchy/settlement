"use strict";
// The map: camera and input, the renderers (graphics plugins), resource flow lines, shore rings, and the Land and Deposits panels.

let animOn = false; // a repaint loop is running (animated renderers, or flow lines in view)

function recenter() { cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }; }

const FLOW_MS = 30; // repaint interval for the flow lines alone
const ZMIN = 2, ZMAX = 96, ZFAR = 6; // zoom range (pixels per tile); below ZFAR the renderer plugins are bypassed for a fast flat view
const zmin = () => { const w = $("map") ? $("map").clientWidth : 0; return WMAP && w ? Math.max(0.02, Math.min(ZMIN, w / WMAP.w)) : ZMIN; }; // on a real-world map you can zoom out until the whole world is as wide as the screen
const clampZoom = z => Math.max(zmin(), Math.min(ZMAX, z));

function tapTile(k) { // placing = key of the tile whose building is being moved
    const t = S.own[k];
    if (placing !== null && t && !t.b) {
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

function claimTile() {
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    if (act("claimAt", x, y) || LINK.sat) { selTile = null; renderAll(); } // a second screen cannot know the result: the new state it is sent shows it
}

function seaTile() { // send a colony boat to the selected shore tile
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    if (act("expedition", x, y, false) || LINK.sat) { selTile = null; renderAll(); }
}

function seaTown() { // send a colony boat to found a town on the selected shore tile
    if (!selTile) return;
    const [x, y] = selTile.split(",").map(Number);
    if (act("expedition", x, y, true) || LINK.sat) { selTile = null; renderAll(); }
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
        msg = `${tid} (${xy[0]}, ${xy[1]})${ll ? " · " + fmtLL(ll) : ""}${ds.map(d => ` · ${tileCap(d, xy[0], xy[1])} ${d.name.toLowerCase()}`).join("")} · ${t ? (t.b ? (t.b === "center" ? "town centre" : bOf(t.b).name) : "yours, empty") : foreignAt(S, xy[0], xy[1]) ? "held by " + foreignAt(S, xy[0], xy[1]).name : claimable(S, xy[0], xy[1]) ? "next to your land" : seaTarget(S, xy[0], xy[1]) ? "shore in reach of your ports" : TD[tid].water && nb4.some(([dx, dy]) => S.own[K(xy[0] + dx, xy[1] + dy)]) ? `too far out to claim on foot (${waterMax(S)} water tiles at most)` : "out of reach"}`;
    }
    $("tile-info").textContent = msg;
    cb.style.display = !mv && xy && !t && claimable(S, xy[0], xy[1]) ? "" : "none";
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
    atmosphere: () => ATMO, // { sh: { dx, dy } | null (where a shadow of unit height falls, in tiles; null at night), season: { ss, warm, snow, spring } | null, night, hour }: see atmosphere() below
    settlements: () => settlementList() // every town, with how far its cottages reach, in tiles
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

function atmosphere(opts) {
    const o = opts || {}, dl = DAYLEN[o.daynight] || 0, yl = YEARLEN[o.seasons] || 0, t = (typeof S !== "undefined" && S && S.time) || 0;
    const a = { on: false, night: 0, glow: 0, tint: [1, 1, 1], sh: SUN_STILL, season: null, hour: -1, bkey: "", tkey: "" };
    let bk = [], dayTint = [1, 1, 1];
    if (dl) {
        const hour = (6 + 24 * t / dl) % 24, e = Math.sin(Math.PI * (hour - 6) / 12); // the sun rises at 6, is highest at 12 and sets at 18; e is its height (negative below the horizon)
        const night = smooth01((0.12 - e) / 0.37), dusk = Math.max(0, 1 - Math.abs(e) / 0.3) * (1 - 0.6 * night);
        dayTint = lerp3(lerp3([1, 1, 1], [1, 0.76, 0.58], dusk), [0.36, 0.43, 0.7], night);
        a.on = true; a.hour = hour; a.night = night; a.glow = o.lights === false ? 0 : night;
        const step = Math.floor(hour), em = Math.sin(Math.PI * (step + 0.5 - 6) / 12); // shadows follow the sun an hour at a time
        if (step >= 6 && step < 18 && em > 0.05) { const az = (90 + 180 * (step + 0.5 - 6) / 12) * Math.PI / 180, L = Math.min(1.8, Math.max(0.35, 0.45 / (em + 0.08))); a.sh = { dx: -Math.sin(az) * L, dy: Math.cos(az) * L }; bk.push("d" + step); }
        else { a.sh = null; bk.push("dn"); }
    }
    let seasonTint = [1, 1, 1];
    if (yl) {
        const ss = Math.floor(((t / yl + 0.04) % 1) * 12), f = (ss + 0.5) / 12; // a twelfth of a year at a time; the year starts in early spring
        const warm = bump(f, 0.64, 0.17), snow = bump(f, 0.91, 0.16), spring = bump(f, 0.12, 0.12);
        a.on = true; a.season = { ss, warm, snow, spring }; bk.push("s" + ss);
        seasonTint = lerp3(lerp3([1, 1, 1], [1, 0.93, 0.84], warm * 0.7), [0.88, 0.94, 1], snow * 0.8);
    }
    a.tint = [dayTint[0] * seasonTint[0], dayTint[1] * seasonTint[1], dayTint[2] * seasonTint[2]];
    if (o.village !== false && typeof WORLD !== "undefined" && WORLD.settlements) bk.push("v" + WORLD.settlements().map(s => s.r).join(","));
    if (!dl) bk.push("fixed");
    a.bkey = bk.join("|");
    a.tkey = a.on ? a.tint.map(v => Math.round(v * 60)).join(",") + "|" + Math.round(a.glow * 20) : "off";
    return a;
}

function drawAtmosphere(c, W, H, a, lights) { // the time of day and the season as one multiplied wash over the picture, then the glow of the towns and windows at night
    if (!a || !a.on) return;
    const t = a.tint;
    if (t[0] < 0.995 || t[1] < 0.995 || t[2] < 0.995) { c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = `rgb(${Math.round(t[0] * 255)},${Math.round(t[1] * 255)},${Math.round(t[2] * 255)})`; c.fillRect(0, 0, W, H); c.restore(); }
    if (lights && a.glow > 0.05) drawLights(c, W, H, a.glow);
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
function drawLights(c, W, H, glow) {
    const z = zoom, ww = W / 2, hh = H / 2; c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = Math.min(1, glow);
    const put = (x, y, size, warm) => { const px = (x - cam.x) * z + ww, py = (y - cam.y) * z + hh; if (px < -size || py < -size || px > W + size || py > H + size) return; const g = glowSprite(size, warm); if (g) c.drawImage(g, px - size / 2, py - size / 2, size, size); };
    if (z >= 9) {
        const lit = st => { for (const t of owned(st)) if (t.b && !/farm|field/.test(t.b)) put(t.x + 0.5, t.y + 0.55, z * (t.b === "center" ? 2.4 : 1.2), t.b === "center" ? 1 : 0); };
        lit(S); (S.rivals || []).forEach(r => lit(r.st));
    }
    c.globalAlpha = Math.min(1, glow) * 0.6; for (const s of WORLD.settlements()) put(s.x + 0.5, s.y + 0.5, z * (3 + s.r * 2), 0); // the glow of a whole town, which grows with it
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

function syncAnim() { // renderers with animated: true, and the resource flow lines when they are showing, get a repaint every frame while the tab is visible
    if (animOn) return;
    const want = () => { const r = curRenderer(); return !!((r && r.animated) || flowsOn()); };
    if (!want()) return;
    animOn = true;
    let last = 0; const tick = (now) => { if (!want()) { animOn = false; return; } const r = curRenderer(); if (!document.hidden && ((r && r.animated) || now - last >= FLOW_MS)) { last = now; drawMap(); } requestAnimationFrame(tick); }; // flow lines alone repaint at about 30 frames a second (the dashes move slowly); an animated renderer at the full rate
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
    const tally = st => { const ts = owned(st); for (let i = 0; i < ts.length; i++) { const t = ts[i], b = t.b; n++; h = (Math.imul(h, 31) + t.x * 7919 + t.y * 104729 + (b ? b.length * 131 + b.charCodeAt(0) * 7 + b.charCodeAt(b.length - 1) * 3 : 0)) | 0; } };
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
    if (!selTile) return;
    const p = selTile.split(","), z = zoom; c.strokeStyle = "#f1f5f9"; c.lineWidth = 2;
    c.strokeRect((+p[0] - cam.x) * z + W / 2 + 1, (+p[1] - cam.y) * z + H / 2 + 1, z - 2, z - 2);
}

function drawMap() {
    const rd = curRenderer(), cv = $("map");
    if (!rd || !cv) return;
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
        if (flowsOn()) drawFlows(c, W, Hh);
        drawSea(c, W, Hh);
        MAPSEEN = mapSig();
        syncAnim(); // starts or stops the per-frame repaint as the flow lines come into and out of view
    });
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
    window.addEventListener("resize", redraw);
}

function bindLand() { // the Land panel's buttons and map input; used by the main window and by a second screen that shows the panel
    $("claim-tile-btn").onclick = claimTile;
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
    <div class="mapbtns"><button id="zoom-in">+</button><button id="zoom-out">&minus;</button><button id="recenter" title="Back to town">&#8982;</button></div>
</div>
<div class="button-row" style="margin: 10px 0; align-items: center;">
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
            e.textContent = `${Math.floor(s.amt)} / ${s.cap} ${d.resource} · ${yieldText} · hauling ${Math.round(hl.eff * 100)}%, avg ${hl.avg.toFixed(1)} tiles`;
        });
    }
});
