"use strict";
// The map (endless, generated from the seed; only owned tiles are stored), who holds which tile, hauling and placement.
let TD = {}, TCACHE = new Map(), WSEED = null, WMAP = null, WMAPID = null, WWRAP = false; // WWRAP: the real-world map in use repeats east-west (a new-game option, on maps that allow it)
const MAPS = {}; // real-world map sources by id, registered once their raster has been read (the page layer or a test does that; the engine does no I/O)
const WS = { owner: new Map() }; // tile key -> { pid, t } for every settlement on the map (derived from each state's own tiles; see rebuildWorld)

function setWorld(seed, mapId, wrap) { // mapId: undefined leaves the map as it is, null or "" selects the generated endless one, an id selects a registered real-world map. wrap: undefined leaves it as it is (a change of map clears it); true repeats the map east-west, where the map allows it
    let reset = false;
    if (mapId !== undefined && (mapId || null) !== WMAPID) {
        if (mapId && !MAPS[mapId]) throw new Error(`map "${mapId}" is not loaded`);
        WMAPID = mapId || null; WMAP = WMAPID ? MAPS[WMAPID] : null; WWRAP = false; reset = true;
    }
    if (wrap !== undefined) { const w = !!wrap && !!WMAP && !!WMAP.wrap; if (w !== WWRAP) { WWRAP = w; reset = true; } }
    if (WSEED !== seed) { WSEED = seed; reset = true; }
    if (reset) TCACHE.clear();
}

// --- REAL-WORLD MAPS ---
// A map source is a raster of palette indexes, one byte per tile, row-major, with tile (0, 0) at column ox, row oy (see tools/mkearth.py).
// A palette entry is either { t: terrainId } (placed as it is) or { e, m } (a pseudo elevation and moisture handed to the same terrain rules the
// generated map uses, so ore beds and clay banks still form blobs inside hills and along shores). Tiles beyond the raster use the edge entry.
function registerMap(meta, bytes) {
    if (!bytes || bytes.length !== meta.w * meta.h) throw new Error(`map "${meta.id}": raster has ${bytes ? bytes.length : 0} tiles, expected ${meta.w * meta.h}`);
    const fb = G.map.terrain[G.map.terrain.length - 1].id;
    const pal = meta.palette.map(p => p.t !== undefined ? { t: TD[p.t] ? p.t : fb } : { e: p.e, m: p.m });
    const edge = Math.max(0, meta.palette.findIndex(p => p.name === meta.edge));
    return (MAPS[meta.id] = { id: meta.id, name: meta.name, w: meta.w, h: meta.h, ox: meta.ox, oy: meta.oy, km: meta.km, R: meta.radiusKm, proj: meta.projection || "sinusoidal", wrap: !!meta.wrap, edge, data: bytes, pal, starts: meta.starts || [] });
}

// With wrap-around, x is only meaningful modulo the map width: tiles a world apart are the same tile. Settlements keep the x they were given, so a town can sit across the seam.
const wrapX = x => { const m = WMAP; return ((x + m.ox) % m.w + m.w) % m.w - m.ox; };

function mapTerrain(m, x, y, sd) {
    const cx = x + m.ox, cy = y + m.oy, i = cx >= 0 && cx < m.w && cy >= 0 && cy < m.h ? m.data[cy * m.w + cx] : m.edge, p = m.pal[i] || m.pal[m.edge];
    return p.t !== undefined ? p.t : genTerrain(x, y, sd, p);
}

function tileLL(x, y) { // latitude and longitude of a tile's centre on a real-world map; null elsewhere. Sinusoidal (equal-area): lat = -y*km/R, lon = x*km/(R*cos lat). Mercator: lon = x*km/R, lat = 2*atan(exp(-y*km/R)) - 90 degrees
    const m = WMAP; if (!m) return null;
    if (WWRAP) x = wrapX(x);
    if (m.proj === "mercator") {
        const lon = (x + 0.5) * m.km / m.R * 180 / Math.PI, lat = (2 * Math.atan(Math.exp(-(y + 0.5) * m.km / m.R)) - Math.PI / 2) * 180 / Math.PI;
        return Math.abs(lon) > 180 ? null : { lat, lon };
    }
    const phi = (y + 0.5) * m.km / m.R; if (Math.abs(phi) > Math.PI / 2) return null;
    const lon = (x + 0.5) * m.km / (m.R * Math.max(Math.cos(phi), 1e-6)) * 180 / Math.PI;
    return Math.abs(lon) > 180 ? null : { lat: -phi * 180 / Math.PI, lon };
}

const fmtLL = p => `${Math.abs(p.lat).toFixed(1)}°${p.lat < 0 ? "S" : "N"} ${Math.abs(p.lon).toFixed(1)}°${p.lon < 0 ? "W" : "E"}`;

const mapName = () => (WMAP ? WMAP.name : "");

function mapOrigin(seed, name) { // where a new game on the real-world map begins looking for its start: the named region, or one picked from the seed
    const st = WMAP ? WMAP.starts : []; if (!st.length) return { x: 0, y: 0 };
    return st.find(s => s.name === name) || st[Math.floor(hash(7, 11, seed ^ 0x5151) * st.length)];
}

function hash(x, y, s) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = (x - xi) ** 2 * (3 - 2 * (x - xi)), fy = (y - yi) ** 2 * (3 - 2 * (y - yi));
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x, y, s, oct) { let v = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, y * f, s + i * 101); n += a; a /= 2; f *= 2; } return v / n; }

function genTerrain(x, y, sd, f) { // first terrain whose gen rules all match wins; the last (no rules) is the fallback. f: pseudo fields { e, m } from a map source instead of noise
    const e = f ? f.e : fbm(x / 22, y / 22, sd ^ 0x1111, 4), m = f ? f.m : fbm(x / 16, y / 16, sd ^ 0x4444, 3), cn = f ? 1 : fbm(x / 90, y / 90, sd ^ 0x2222, 2);
    const inr = (v, r) => !r || (v >= r[0] && v <= r[1]), T = G.map.terrain;
    for (let i = 0; i < T.length; i++) {
        const g = T[i].gen || {};
        if (g.source) continue; // placed only by a map source (desert, ice)
        if (!inr(e, g.elev) || !inr(m, g.moist) || !inr(cn, g.cont)) continue;
        if (g.blob && fbm(x / g.blob.scale, y / g.blob.scale, sd ^ (0x7000 + i), 2) < g.blob.min) continue;
        if (g.ridge && (f || Math.abs(fbm(x / g.ridge.scale, y / g.ridge.scale, sd ^ (0x8000 + i), 3) - 0.5) > g.ridge.width)) continue; // a map source draws its own rivers
        return T[i].id;
    }
    return T[T.length - 1].id;
}

function terrainAt(x, y) {
    const k = K(x, y); let t = TCACHE.get(k);
    if (t === undefined) { t = WMAP ? mapTerrain(WMAP, WWRAP ? wrapX(x) : x, y, WSEED) : genTerrain(x, y, WSEED); if (TCACHE.size > 250000) TCACHE.clear(); TCACHE.set(k, t); }
    return t;
}

// The terrain of a block of tiles in one go, for the renderers: a typed array of indexes into G.map.terrain, read from 32 x 32 chunks that are generated once and kept (no string key per tile, and
// they do not use TCACHE, which a big view would thrash). Chunks are dropped when the seed, the map or wrap-around changes.
const TGC = new Map(); let TGKEY = "", TGIDS = null, TGIDX = null;
function terrainGrid(x0, y0, w, h) { // returns { ids: terrain ids in index order, idx: Uint8Array(w * h), row-major from (x0, y0) }
    const key = WSEED + "|" + WMAPID + "|" + (WWRAP ? 1 : 0) + "|" + G.map.terrain.length;
    if (key !== TGKEY) { TGC.clear(); TGKEY = key; TGIDS = G.map.terrain.map(t => t.id); TGIDX = {}; TGIDS.forEach((id, i) => { TGIDX[id] = i; }); }
    if (TGC.size > 6000) TGC.clear();
    const out = new Uint8Array(w * h), C = 32, cx0 = Math.floor(x0 / C), cx1 = Math.floor((x0 + w - 1) / C), cy0 = Math.floor(y0 / C), cy1 = Math.floor((y0 + h - 1) / C);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const ck = cx + "," + cy; let ch = TGC.get(ck);
        if (!ch) {
            ch = new Uint8Array(C * C);
            for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const x = cx * C + i, y = cy * C + j; ch[j * C + i] = TGIDX[WMAP ? mapTerrain(WMAP, WWRAP ? wrapX(x) : x, y, WSEED) : genTerrain(x, y, WSEED)]; }
            TGC.set(ck, ch);
        }
        const ya = Math.max(y0, cy * C), yb = Math.min(y0 + h - 1, cy * C + C - 1), xa = Math.max(x0, cx * C), xb = Math.min(x0 + w - 1, cx * C + C - 1);
        for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) out[(y - y0) * w + (x - x0)] = ch[(y - cy * C) * C + (x - cx * C)];
    }
    return { ids: TGIDS, idx: out };
}

function findStart(ox = 0, oy = 0, ok = null) { // nearest spot (spiralling out from ox,oy) meeting the start rules, and ok(x,y) if given; relaxes the later rules if needed
    const st = G.map.start, has = (x, y, ids, r, n) => { let c = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (ids.includes(terrainAt(x + dx, y + dy)) && ++c >= n) return true; return false; };
    for (const lim of WMAP ? [12, 60] : [60]) { // on a real map, settle for fewer rules nearby before travelling far from the region asked for
        for (let k = st.need.length; k >= 2; k--) {
            const needs = st.need.slice(0, k);
            for (let r = 0; r <= lim; r++) {
                const m = r * 3;
                for (let i = -m; i <= m; i += 3) for (const [dx, dy] of r ? [[i, -m], [i, m], [-m, i], [m, i]] : [[0, 0]]) {
                    const x = ox + dx, y = oy + dy;
                    if (terrainAt(x, y) === st.center && (!ok || ok(x, y)) && needs.every(n => has(x, y, n.terrain, n.radius, n.count || 1))) return { x, y };
                }
            }
        }
    }
    return ok ? null : { x: 0, y: 0 };
}

const dterr = d => [].concat(d.terrain);

const hk = (x, y) => hash(WWRAP ? wrapX(x) : x, y, WSEED ^ 0x9999);

const tileCap = (d, x, y) => Math.round(d.perTile * (1 - d.variance + 2 * d.variance * hk(x, y)));

// The list of a settlement's tiles. Object.values on a few hundred keys costs about 45 microseconds and this is asked for hundreds of times a second, so it is kept until the set of
// tiles changes (a claim, a landing, a tile taken or lost in war: each calls ownChanged). Callers must not change the array they get; the tile objects in it are the live ones.
const OWNC = new WeakMap();
function owned(S) { let c = OWNC.get(S); if (!c || c.own !== S.own) OWNC.set(S, c = { own: S.own, arr: Object.values(S.own) }); return c.arr; }
const ownChanged = S => { OWNC.delete(S); }, ownedCount = (S) => owned(S).length;

const poolCap = (st, d) => Object.values(st.own).reduce((a, t) => a + (dterr(d).includes(terrainAt(t.x, t.y)) ? tileCap(d, t.x, t.y) : 0), 0);

const dxw = (a, b) => { const d = Math.abs(a - b); return WWRAP && d > WMAP.w / 2 ? WMAP.w - d : d; }; // east-west distance in tiles, the short way round when the map wraps

const dist = (a, b) => dxw(a.x, b.x) + Math.abs(a.y - b.y);

const isDepot = bid => bid === "center" || (!!bid && bOf(bid).effects.some(e => e.type === "depot"));

const isFree = t => !t.b && !t.r && !t.gw; // a tile holds a building, a built road or a Great Work: one of them
// Small buildings share: up to four of one kind to a tile (t.b the kind, t.n how many when more than one). Wells and others with a reach do not.
const perTile = id => { const b = id && id !== "center" && bOf(id); return b && b.size && b.size.every(n => n <= 0.34) && !b.effects.some(e => e.type === "water" || e.type === "power") ? 4 : 1; };
const canShare = (t, id) => t.b === id && (t.n || 1) < perTile(id);
const putOn = (t, id) => { if (t.b === id) t.n = (t.n || 1) + 1; else t.b = id; };
const takeFrom = t => { if (t.n > 2) t.n--; else if (t.n) delete t.n; else t.b = null; };
const freeTiles = (S) => owned(S).filter(isFree).length;

const allowed = (b, x, y) => { // terrain and "next to water"-style placement rules
    const t = terrainAt(x, y);
    if (b.terrain ? !b.terrain.includes(t) : TD[t].buildable === false) return false;
    return !b.near || nb4.some(([dx, dy]) => b.near.includes(terrainAt(x + dx, y + dy)));
};

// A shore tile that Colonise by sea claimed for a port is kept free (t.hold) until there is a port, so the building automation does not fill it first.
const heldFrom = (S, t, b) => !!t.hold && !!(S.auto && S.auto.sea) && typeof berths === "function" && !berths(S, colonyPool()) && !(b.effects || []).some(e => e.type === "port");

// Towns: the town centre and every building with "town": true in the data (the Town Hall). A town is a hauling depot and a hub the settlement grows around; a building with
// "spacing": n can only go at least n tiles from every town, so a second town means a new region (an overseas colony), not a bigger home.
const towns = S => S.bld && S.bld.townhall ? [S.center, ...owned(S).filter(t => t.b && t.b !== "center" && bOf(t.b).town)] : [S.center];
const townDist = (tw, p) => tw.reduce((m, q) => Math.min(m, dist(p, q)), Infinity);
const spaceOk = (b, tw, t) => !b.spacing || townDist(tw, t) >= b.spacing;

// Whether the terrain lets b go on tile t never changes within a game, and canPlace asks it of every tile for every building many times a second, so it is remembered per tile object
// (a tile object belongs to one game state; a WeakMap keeps it out of the save).
const ALLOWED = new WeakMap();
function allowedOn(b, t) { let m = ALLOWED.get(t); if (!m) ALLOWED.set(t, m = Object.create(null)); const v = m[b.id]; return v !== undefined ? v : (m[b.id] = allowed(b, t.x, t.y)); }

const canPlace = (S, b) => { const tw = b.spacing ? towns(S) : null; return owned(S).some(t => isFree(t) && allowedOn(b, t) && !heldFrom(S, t, b) && (!tw || spaceOk(b, tw, t))); };

// On foot you can claim a chain of water tiles only up to a limit (land.water in the data: a base number, raised by techs), so a settlement cannot bridge an ocean tile by tile;
// a river or a narrow strait can be crossed, anything wider has to go by sea (colony.js). waterSpan is how many water tiles the chain through this tile would be, counting it.
const waterMax = S => { const w = (G.land && G.land.water) || {}; let m = w.base ?? Infinity; Object.keys(w.tech || {}).forEach(q => { if (S.tech[q] && w.tech[q] > m) m = w.tech[q]; }); return m; };

function waterSpan(S, x, y, max) { // the claimed water tiles in a row ending at this one, counting it, as far as an owned land tile: Infinity if there is none within max
    let ring = [[x, y]]; const seen = new Set([K(x, y)]);
    for (let d = 1; d <= max && ring.length; d++) {
        const next = [];
        for (const [cx, cy] of ring) for (const [dx, dy] of nb4) {
            const nx = cx + dx, ny = cy + dy, k = K(nx, ny); if (seen.has(k) || !S.own[k]) continue; seen.add(k);
            if (!TD[terrainAt(nx, ny)].water) return d;
            next.push([nx, ny]);
        }
        ring = next;
    }
    return Infinity;
}

const claimable = (S, x, y) => !S.own[K(x, y)] && !WS.owner.has(K(x, y)) && nb4.some(([dx, dy]) => S.own[K(x + dx, y + dy)]) && (!TD[terrainAt(x, y)].water || waterSpan(S, x, y, waterMax(S)) <= waterMax(S));

// Hauling is worked out again after almost every build or claim, so the parts that rarely change are kept. Which deposits a tile holds never changes; its distance to the nearest
// depot changes only with the set of depots (a few sets are kept, because depotPlan tries a depot and takes it away again).
const TDEPS = new WeakMap();
function depositsOn(t) { // indexes into G.deposits
    let v = TDEPS.get(t);
    if (!v) { const id = terrainAt(t.x, t.y); v = []; G.deposits.forEach((d, i) => { if (dterr(d).includes(id)) v.push(i); }); TDEPS.set(t, v); }
    return v;
}
function minesOf(ts) { const m = G.deposits.map(() => []); for (const t of ts) for (const i of depositsOn(t)) m[i].push(t); return m; } // each deposit's tiles, in the order of ts
// Travel cost from the nearest source over your own land: each terrain has a "move" cost (gamedata.json), with diagonals so open ground grows round rather than
// diamond-shaped, and a little per-tile unevenness. A tile not connected to any source falls back to the straight count. Kept until the tiles owned or the sources change.
const TRAVEL = new WeakMap();
const moveCost1 = (x, y) => (TD[terrainAt(x, y)].move || 1) * (0.85 + 0.3 * hk(x, y));
function travelFrom(S, src) { // returns tile => cost
    const arr = owned(S), sig = (WWRAP ? "w" : "") + S.rev + "|" + src.map(p => p.x + "," + p.y).join(";");
    let sets = TRAVEL.get(arr); if (!sets) TRAVEL.set(arr, sets = new Map());
    let f = sets.get(sig); if (f) return f;
    const best = new Map(), q = [], put = (x, y, c) => { const k = K(x, y); if (!S.own[k] || c >= (best.get(k) ?? Infinity)) return; best.set(k, c); (q[c * 4 | 0] || (q[c * 4 | 0] = [])).push([x, y, c]); };
    src.forEach(p => put(p.x, p.y, 0));
    for (let i = 0; i < q.length; i++) for (let j = 0; q[i] && j < q[i].length; j++) { // bucket queue: every step costs more than a bucket is wide
        const [x, y, c] = q[i][j]; if (c > best.get(K(x, y))) continue;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) put(x + dx, y + dy, c + moveCost1(x + dx, y + dy) * (S.own[K(x + dx, y + dy)]?.r ? 0.4 : 1) * (dx && dy ? 1.41 : 1));
    }
    f = t => best.get(K(t.x, t.y)) ?? src.reduce((m, p) => Math.min(m, dist(t, p)), Infinity);
    if (sets.size >= 8) sets.delete(sets.keys().next().value);
    sets.set(sig, f); return f;
}

// Land: a building takes some of its tile's map.landPerTile units, and that share of the tile's deposit can no longer be worked.
const landOf = bid => { if (!bid || bid === "center") return 0; const b = bOf(bid); return b.land ?? (b.effects.some(e => e.type === "housing") ? 2 : 4); };
const landShare = bid => Math.min(1, landOf(bid) / (G.map.landPerTile || 16));

// Towns joined to the capital by your own land send goods home by cart: the further the walk (roads make it shorter), the less gets through, down to map.cart.min.
// A town cut off from the capital is overseas and needs transport boats (colonyLink in pools.js).
const cartRule = () => ({ free: 6, penalty: 0.03, min: 0.4, ...(G.map.cart || {}) });
function landReach(S) { // keys of the tiles you can walk to from the capital over your own land
    const c = S.center, seen = new Set([K(c.x, c.y)]), q = [c];
    for (let i = 0; i < q.length; i++) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = K(q[i].x + dx, q[i].y + dy), t = S.own[k]; if (t && !seen.has(k)) { seen.add(k); q.push(t); } }
    return seen;
}
const overseasTowns = S => { const tw = towns(S); if (tw.length < 2) return []; const r = landReach(S); return tw.slice(1).filter(t => !r.has(K(t.x, t.y))); };
function townLinks(S) { // for each of towns(S), the share of its goods that reaches the capital
    const tw = towns(S); if (tw.length < 2) return [1];
    const reach = landReach(S), walk = travelFrom(S, [S.center]), R = cartRule(), sea = typeof colonyLink === "function" ? colonyLink(S) : 1;
    return tw.map((t, i) => !i ? 1 : reach.has(K(t.x, t.y)) ? (!S.pid && G.map.carts && typeof cartStep === "function") ? 1 : Math.max(R.min, 1 - R.penalty * Math.max(0, walk(t) - R.free)) : sea);
}

function haul(S, id) { // delivery efficiency: mean distance from owned deposit tiles to the nearest depot
    if (!RUN(S).hc) {
        RUN(S).hc = {};
        const ts = owned(S), depots = ts.filter(t => isDepot(t.b)), M = G.map, tw = towns(S), lk = townLinks(S);
        const colonial = t => { let bi = 0, bd = Infinity; tw.forEach((q, i) => { const d = dist(t, q); if (d < bd) { bd = d; bi = i; } }); return bi; }; // which town a tile is nearest to (0: the capital)
        const rr = typeof roadReach === "function" ? roadReach(S) : null; // roads (roads.js) make a deposit tile nearer to a depot than the crow flies, once you have the tech and a road to it
        const mines = minesOf(ts), near = travelFrom(S, depots);
        G.deposits.forEach((d, i) => {
            const mine = mines[i];
            const avg = mine.length ? mine.reduce((a, t) => a + Math.min(rr ? rr.via(t) : Infinity, near(t)), 0) / mine.length : 0;
            let eff = Math.max(M.minEfficiency, 1 - M.distancePenalty * Math.max(0, avg - M.freeRadius));
            if (tw.length > 1 && mine.length) eff *= mine.reduce((a, t) => a + lk[colonial(t)], 0) / mine.length; // goods from another town's land must still get home, by cart or boat
            const open = mine.length ? mine.reduce((a, t) => a + 1 - landShare(t.b), 0) / mine.length : 1;
            RUN(S).hc[d.id] = { avg, eff, open, road: !!rr };
        });
    }
    return RUN(S).hc[id];
}

// --- WATER ---
// Homes need water: from a well, tower or aqueduct within its radius, the town centre, or a river or lake next door. The share of homes reached feeds health.
const waterRadius = bid => bid === "center" ? 3 : bid ? (bOf(bid).effects.find(e => e.type === "water") || {}).value || 0 : 0;
const isHome = bid => !!bid && bid !== "center" && bOf(bid).effects.some(e => e.type === "housing");
const freshBy = t => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => ["river", "lake"].includes(terrainAt(t.x + i, t.y + j)));
const WNET = new WeakMap();
function waterNet(S) {
    const key = S.rev + "|" + Math.floor(S.time / 3), had = WNET.get(S.own); if (had && had.key === key) return had;
    const ts = Object.values(S.own), sources = ts.filter(t => waterRadius(t.b)), links = [], dry = []; let homes = 0;
    for (const t of ts) {
        if (!isHome(t.b)) continue; homes++;
        const src = sources.find(p => dist(t, p) <= waterRadius(p.b));
        if (src) links.push([t, src]); else if (!freshBy(t)) dry.push(t);
    }
    const net = { key, sources, links, dry, homes, cover: homes ? 1 - dry.length / homes : 1 }; WNET.set(S.own, net); return net;
}

// --- POWER ---
// Workshops (where a job turns one thing into another) within reach of a waterwheel or windmill make more from the same inputs.
const POWER_BOOST = 0.3;
const powerRadius = bid => bid && bid !== "center" ? (bOf(bid).effects.find(e => e.type === "power") || {}).value || 0 : 0;
const JOBB = new WeakMap(); // the buildings jobs work in: all of them, and those that turn one thing into another
function jobBuildings() { let c = JOBB.get(G.jobs); if (!c || c.n !== G.jobs.length) { const js = G.jobs.filter(j => j.slots); c = { n: G.jobs.length, all: new Set(js.map(j => j.slots.building)), shops: new Set(js.filter(j => j.inputs).map(j => j.slots.building)) }; JOBB.set(G.jobs, c); } return c; }
const isWorkshop = bid => !!bid && jobBuildings().shops.has(bid);
const PNET = new WeakMap();
function powerNet(S) {
    const key = S.rev + "|" + Math.floor(S.time / 3), had = PNET.get(S.own); if (had && had.key === key) return had;
    const ts = Object.values(S.own), sources = ts.filter(t => powerRadius(t.b)), links = [], dry = []; let shops = 0;
    for (const t of ts) {
        if (!isWorkshop(t.b)) continue; shops++;
        const src = sources.find(p => dist(t, p) <= powerRadius(p.b));
        if (src) links.push([t, src]); else dry.push(t);
    }
    const net = { key, sources, links, dry, shops, cover: shops ? 1 - dry.length / shops : 0 }; PNET.set(S.own, net); return net;
}

// --- COMMUTING ---
// Workers walk from the nearest home (or town centre). Up to map.commute.free of travel costs nothing; beyond it a workplace makes less, down to commute.min.
const isWorkplace = bid => !!bid && jobBuildings().all.has(bid);
const commuteRule = () => ({ free: 5, penalty: 0.08, min: 0.4, ...(G.map.commute || {}) });
const CNET = new WeakMap(), CLAST = new WeakMap();
function commuteNet(S) { // asked for by every job in every step, so it must cost nothing until a tile or a building changes
    const ts = owned(S), last = CLAST.get(ts);
    if (last && last.rev === S.rev) return last.net;
    const sources = ts.filter(t => t.b === "center" || isHome(t.b)), f = travelFrom(S, sources);
    let net = CNET.get(f); if (net) { CLAST.set(ts, { rev: S.rev, net }); return net; }
    const R = commuteRule(), links = [], dry = [], sum = {}, num = {}, at = new Map();
    for (const t of ts) {
        if (!isWorkplace(t.b)) continue;
        const e = Math.max(R.min, 1 - R.penalty * Math.max(0, f(t) - R.free));
        at.set(K(t.x, t.y), e); sum[t.b] = (sum[t.b] || 0) + e; num[t.b] = (num[t.b] || 0) + 1;
        if (e < 1) dry.push(t); else if (sources.length) links.push([t, sources.reduce((a, b) => dist(t, b) < dist(t, a) ? b : a)]);
    }
    const eff = {}; for (const b in sum) eff[b] = sum[b] / num[b];
    const total = Object.values(num).reduce((a, n) => a + n, 0);
    net = { sources, links, dry, at, eff, shops: total, cover: total ? 1 - dry.length / total : 1 }; CNET.set(f, net); CLAST.set(ts, { rev: S.rev, net }); return net;
}

function bestTile(S, bid) { // depots go where hauling improves most; everything else hugs the town centre
    const b = bOf(bid), room = owned(S).find(t => canShare(t, bid) && !heldFrom(S, t, b)); if (room) return room; // fill a started cluster first
    const tw = towns(S), cand = owned(S).filter(t => isFree(t) && allowed(b, t.x, t.y) && !heldFrom(S, t, b) && spaceOk(b, tw, t));
    if (!cand.length) return null;
    const sited = typeof siteFor === "function" && siteFor(S, b, cand, tw); if (sited) return sited;
    const wr = waterRadius(bid), reach = wr || powerRadius(bid);
    if (reach) { const dry = (wr ? waterNet(S) : powerNet(S)).dry, score = t => dry.reduce((n, h) => n + (dist(t, h) <= reach ? 1 : 0), 0) - townDist(tw, t) * 1e-3; let best = cand[0], top = -Infinity; for (const t of cand) { const v = score(t); if (v > top) { top = v; best = t; } } return best; }
    const depot = b.effects.some(e => e.type === "depot");
    if (!depot) { const tf = travelFrom(S, tw), R = commuteRule(), home = isHome(bid), net = home ? commuteNet(S) : null;
        const th = isWorkplace(bid) ? travelFrom(S, owned(S).filter(t => t.b === "center" || isHome(t.b))) : null;
        const cost = t => tf(t) + (th ? 2 * Math.max(0, th(t) - R.free) : 0) - (net ? 3 * net.dry.reduce((n, w) => n + (dist(t, w) <= R.free ? 1 : 0), 0) : 0) + (depositsOn(t).length ? 4 * landShare(bid) : 0); return cand.reduce((best, t) => (cost(t) < cost(best) ? t : best), cand[0]); } // close by travel, and off worked land where it can be
    // a depot: work out how much each candidate would shorten every deposit's mean haul. The distance of every deposit tile to its nearest
    // depot is computed once; a candidate only has to compare against that, instead of re-running haul() for each tile.
    const ts = owned(S), depots = ts.filter(t => isDepot(t.b)), M = G.map;
    const workers = d => G.jobs.reduce((w, j) => w + (j.deposit === d.id ? S.jobs[j.id] : 0), 0);
    const mines = minesOf(ts), near = travelFrom(S, depots);
    const info = G.deposits.map((d, i) => ({ w: 1 + workers(d), mine: mines[i], m0: mines[i].map(near) }));
    const effOf = avg => Math.max(M.minEfficiency, 1 - M.distancePenalty * Math.max(0, avg - M.freeRadius));
    const score = t => info.reduce((a, o) => {
        if (!o.mine.length) return a + o.w;
        let sum = 0; for (let i = 0; i < o.mine.length; i++) sum += Math.min(o.m0[i], dist(o.mine[i], t));
        return a + effOf(sum / o.mine.length) * o.w;
    }, 0) - townDist(tw, t) * 1e-3;
    let best = cand[0], top = -Infinity;
    cand.forEach(t => { const v = score(t); if (v > top) { top = v; best = t; } });
    return best;
}

function rebuildWorld(S) {
    WS.owner.clear(); S.rivals = S.rivals || [];
    const reg = (st, pid) => { st.pid = pid; ownChanged(st); for (const k in st.own) WS.owner.set(k, { pid, t: st.own[k] }); };
    reg(S, 0); S.rivals.forEach((r, i) => reg(r.st, i + 1));
}

function foreignAt(S, x, y) { // another settlement's tile, for drawing and the tile info line
    const o = WS.owner.get(K(x, y)); if (!o || !o.pid) return null;
    const r = S.rivals[o.pid - 1]; return r ? { pid: o.pid, name: r.name, color: r.color, icon: r.icon, b: o.t.b } : null;
}
