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
    owned: () => owned(S), isDepot: id => isDepot(id), deposits: () => G.deposits, depositsAt: (x, y) => G.deposits.filter(d => dterr(d).includes(terrainAt(x, y)))
};

const curRenderer = () => RENDERERS[SETTINGS.render.renderer];

const optsOf = rd => Object.fromEntries((rd.options || []).map(o => [o.id, ((SETTINGS.render.options[SETTINGS.render.renderer] || {})[o.id]) ?? o.default]));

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

function drawMap() {
    const rd = curRenderer(), cv = $("map");
    if (!rd || !cv) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (!W) return;
    const bw = Math.round(W * dpr), bh = Math.round(Hh * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; } // keep the bitmap in step with the displayed size, or tiles stretch
    const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    zoom = clampZoom(zoom); // a smaller map, or the endless one, after a world view
    if (zoom < ZFAR) { drawFar(c, W, Hh); return; }
    rd.draw({ ctx: c, W, H: Hh, cam, zoom, time: performance.now() / 1000, world: WORLD, opts: optsOf(rd) });
    if (flowsOn()) drawFlows(c, W, Hh);
    drawSea(c, W, Hh);
    syncAnim(); // starts or stops the per-frame repaint as the flow lines come into and out of view
}

function drawFar(c, W, H) { // zoomed far out: flat colour blocks (one per s x s tiles) instead of the renderer, so a screen of tens of thousands of tiles stays quick
    const z = zoom, s = Math.max(1, Math.ceil(4 / z)), PX = x => (x - cam.x) * z + W / 2, PY = y => (y - cam.y) * z + H / 2;
    const x1 = Math.ceil(cam.x + W / 2 / z), y1 = Math.ceil(cam.y + H / 2 / z), a0 = Math.floor((cam.x - W / 2 / z) / s) * s, b0 = Math.floor((cam.y - H / 2 / z) / s) * s; // blocks sit on a fixed grid, so they don't shimmer while panning
    c.fillStyle = "#0b0d10"; c.fillRect(0, 0, W, H);
    const pick = (x, y) => { // the terrain a block shows: its centre tile, or once blocks are big, the commonest of four tiles in it (ties go to land), so coasts and islands don't flicker
        if (s < 6) return terrainAt(x + (s >> 1), y + (s >> 1));
        const q = s >> 2, ids = [terrainAt(x + q, y + q), terrainAt(x + s - q, y + q), terrainAt(x + q, y + s - q), terrainAt(x + s - q, y + s - q)]; let best = ids[0], bn = 0;
        for (const id of ids) { let n = 0; for (const j of ids) if (j === id) n++; if (n > bn || (n === bn && TD[best].water && !TD[id].water)) { best = id; bn = n; } }
        return best;
    };
    for (let y = b0; y <= y1; y += s) for (let x = a0; x <= x1; x += s) { c.fillStyle = TD[pick(x, y)].color; c.fillRect(PX(x), PY(y), s * z + 0.5, s * z + 0.5); }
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
        if (LINK.sat) drawMap(); // a second screen is sent a new state every second, and nothing else would repaint its map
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
