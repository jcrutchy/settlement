// Paths and roads. Nothing here is saved or simulated: the network is worked out from where the buildings are (so it can never disagree with them), and only drawn.
//
// Every building is joined to the nearest part of the network that is already there: a depot (town centre, storehouse) or a building that has been joined, within a few tiles, by an L-shaped route
// (along x then y, or y then x, whichever crosses less water and fewer buildings and reuses more road). Buildings are joined nearest-the-depot first, so the first ones make the trunks and later ones
// branch off them, and the depots themselves are joined to each other when they are not too far apart (a road between your towns). A route that has to cross a little water (up to three tiles, a river) gets a
// bridge; one that would have to cross more is not built. Each tile counts the routes through it, which is its traffic: a footpath where one or two buildings use it, a dirt track where several do, and a
// road where it is the trunk of a town. A renderer draws the tiles; the live overlay walks villagers and drives carts along the routes and lights the lamps.
//
// roadsFor(st) is one settlement's network, cached while it does not change; world.roads() (ui-map.js) is everyone's, merged.
//   { id, tiles: Map(key -> { x, y, m, t, br }), list: [tile], routes: Map(key of a building -> { pts: [[x, y]...] from the building to what it joins, t }), lamps: [{ x, y, dx, dy }] }
//   m is a mask of the sides the road leaves the tile by (ROAD.N 1, E 2, S 4, W 8), t its traffic, br true on a bridge.
const ROAD = { N: 1, E: 2, S: 4, W: 8, DIRS: [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]] }; // dx, dy, the bit on this tile, the bit on the neighbour
const roadLevel = t => t < 3 ? 0 : t < 8 ? 1 : 2; // 0 footpath, 1 dirt track, 2 road

function roadPath(st, tiles, a, b) { // the cheaper of the two L-shaped routes between tiles a and b (inclusive), or null when it would cross more than three tiles of water
    const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y), H = [], V = [];
    for (let x = a.x; x !== b.x; x += sx) H.push([x, a.y]); for (let y = a.y; y !== b.y; y += sy) H.push([b.x, y]); H.push([b.x, b.y]);
    for (let y = a.y; y !== b.y; y += sy) V.push([a.x, y]); for (let x = a.x; x !== b.x; x += sx) V.push([x, b.y]); V.push([b.x, b.y]);
    let best = null, bc = Infinity;
    for (const P of [H, V]) {
        let cost = 0, wet = 0;
        for (let i = 1; i < P.length - 1; i++) { const [x, y] = P[i], k = K(x, y), o = st.own[k]; if (TD[terrainAt(x, y)].water) { wet++; cost += 40; } else if (o && o.b) cost += 5; if (tiles.has(k)) cost -= 0.4; }
        if (wet <= 3 && cost < bc) { bc = cost; best = P; }
    }
    return best;
}

let ROADID = 0;
function buildRoads(st) {
    const out = { id: ++ROADID, tiles: new Map(), list: [], routes: new Map(), lamps: [] };
    const bs = owned(st).filter(t => t.b), ds = bs.filter(t => isDepot(t.b)); if (!ds.length) return out;
    const tile = (x, y) => { const k = K(x, y); let r = out.tiles.get(k); if (!r) out.tiles.set(k, r = { x, y, m: 0, t: 0, br: false }); return r; };
    const grid = new Map(), gk = (x, y) => (x >> 3) + "," + (y >> 3), add = n => { const k = gk(n.x, n.y); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(n); };
    const near = (t, maxD) => { let best = null, bd = maxD + 1; for (let gx = (t.x >> 3) - 2; gx <= (t.x >> 3) + 2; gx++) for (let gy = (t.y >> 3) - 2; gy <= (t.y >> 3) + 2; gy++) { const l = grid.get(gx + "," + gy); if (l) for (const n of l) { const d = Math.abs(n.x - t.x) + Math.abs(n.y - t.y) - (n.depot ? 0.5 : 0); if (d < bd) { bd = d; best = n; } } } return best; };
    const link = (n, p, base) => { // join node n to node p: lay the route, mark the sides it uses, and add one to the traffic of every tile from n down to the depot (base extra for a link between depots)
        const P = roadPath(st, out.tiles, n, p); if (!P) return false;
        n.parent = p; n.path = P;
        for (let i = 0; i < P.length; i++) {
            const r = tile(P[i][0], P[i][1]); if (TD[terrainAt(P[i][0], P[i][1])].water) r.br = true;
            if (i) { const q = P[i - 1], dx = P[i][0] - q[0], dy = P[i][1] - q[1], d = ROAD.DIRS.find(e => e[0] === dx && e[1] === dy), rq = tile(q[0], q[1]); rq.m |= d[2]; r.m |= d[3]; }
        }
        const seen = new Set(); // a tile that two of the routes meet on is passed once, not twice
        for (let m = n; m && m.path; m = m.parent) m.path.forEach(q => { const k = K(q[0], q[1]); if (!seen.has(k)) { seen.add(k); tile(q[0], q[1]).t += 1; } });
        if (base > 1) P.forEach(q => { tile(q[0], q[1]).t += base - 1; });
        out.routes.set(K(n.x, n.y), { pts: P, t: 0 });
        return true;
    };
    const D = ds.map(t => ({ x: t.x, y: t.y, depot: true, parent: null, path: null })), f = D[0];
    D.sort((a, b) => Math.abs(a.x - f.x) + Math.abs(a.y - f.y) - (Math.abs(b.x - f.x) + Math.abs(b.y - f.y)));
    D.forEach((d, i) => { // depots, nearest the first first, each joined to the nearest one already placed when that is within thirty tiles
        let best = null, bd = 31; for (let j = 0; j < i; j++) { const m = Math.abs(D[j].x - d.x) + Math.abs(D[j].y - d.y); if (m < bd) { bd = m; best = D[j]; } }
        if (best) link(d, best, 3); add(d);
    });
    const md = t => { let m = Infinity; for (const d of D) m = Math.min(m, Math.abs(d.x - t.x) + Math.abs(d.y - t.y)); return m; };
    bs.filter(t => !isDepot(t.b)).map(t => ({ x: t.x, y: t.y, depot: false, parent: null, path: null, d: md(t) })).sort((a, b) => a.d - b.d).forEach(n => {
        let p = near(n, 9); if (!p) { let bd = 15; for (const d of D) { const m = Math.abs(d.x - n.x) + Math.abs(d.y - n.y); if (m < bd) { bd = m; p = d; } } }
        if (p && (p.x !== n.x || p.y !== n.y) && link(n, p, 1)) add(n);
    });
    for (const o of owned(st)) if (o.r) { // built roads are drawn as full roads, joined to built neighbours
        const r = tile(o.x, o.y); r.t = Math.max(r.t, 8); if (TD[terrainAt(o.x, o.y)].water) r.br = true;
        for (const [dx, dy, bit, back] of [ROAD.DIRS[1], ROAD.DIRS[2]]) if (st.own[K(o.x + dx, o.y + dy)]?.r) { r.m |= bit; tile(o.x + dx, o.y + dy).m |= back; }
    }
    out.routes.forEach((r, k) => { const s = r.pts[0], q = out.tiles.get(K(s[0], s[1])); r.t = q ? q.t : 0; });
    out.list = [...out.tiles.values()];
    for (const r of out.list) if (!r.br && roadLevel(r.t) >= 1 && hash(r.x, r.y, 91) < 0.3) { const hz = (r.m & 10) >= (r.m & 5), side = hash(r.x, r.y, 92) < 0.5 ? -0.3 : 0.3; out.lamps.push({ x: r.x, y: r.y, dx: hz ? hash(r.x, r.y, 93) * 0.4 - 0.2 : side, dy: hz ? side : hash(r.x, r.y, 93) * 0.4 - 0.2 }); } // a lamp beside about every third tile of a track or road
    return out;
}

const ROADC = new WeakMap();
function roadSig(arr) { // a number for where the buildings are and what they are, whatever order they come in (claiming bare land does not change it)
    let h = 0, n = 0; for (const t of arr) { if (t.r) h = (h + Math.imul(t.x * 7919 + t.y * 104729 + 1, 40503)) | 0; if (t.b) { n++; let b = 0; for (let i = 0; i < t.b.length; i++) b = (Math.imul(b, 31) + t.b.charCodeAt(i)) | 0; h = (h + Math.imul(t.x * 7919 + t.y * 104729 + b, 2654435761)) | 0; } }
    return h + "/" + n;
}
function roadsFor(st) { // one settlement's network, kept until its buildings change. The state's revision and tile count are the free check (a building goes up by changing a tile in place, so the list's identity says nothing);
    // when they move, where the buildings are is checked, and the network is only made again if that has changed (claiming bare land moves the count and leaves the buildings as they were)
    const arr = owned(st), key = st.rev + "|" + arr.length, c = ROADC.get(st); if (c && c.key === key) return c.v;
    const sig = roadSig(arr); if (c && c.sig === sig) { c.key = key; return c.v; }
    const v = buildRoads(st); ROADC.set(st, { key, sig, v }); return v;
}
const ROADALL = { key: "", v: null };
function roadsAll(S) { // everyone's roads in one: your own network, then each rival's
    const parts = [roadsFor(S), ...(S.rivals || []).map(r => roadsFor(r.st))], key = parts.map(p => p.id).join(",");
    if (ROADALL.key === key && ROADALL.v) return ROADALL.v;
    const v = { id: parts[0].id, own: parts[0], tiles: new Map(), list: [], routes: parts[0].routes, lamps: [] };
    parts.forEach(p => { p.tiles.forEach((r, k) => v.tiles.set(k, r)); v.list.push(...p.list); v.lamps.push(...p.lamps); });
    ROADALL.key = key; ROADALL.v = v; return v;
}

// --- BUILT ROADS ---
// A road you pay for is a mark on your tile (t.r), saved and taken with the tile. A road may cross a built tile, which keeps its building; nothing new is built on a road tile (isFree in map.js). Travel over it is cheap (travelFrom in map.js), so placement, claiming and hauling follow it.
function roadRoute(S, x, y, from_ = towns(S)) { // the cheapest way over your own tiles from a town to (x, y): { tiles still needing road, cost }, or null when there is nothing to build
    if (!S.own[K(x, y)]) return null;
    const best = new Map(), from = new Map(), q = [];
    for (const p of from_) { best.set(K(p.x, p.y), 0); q.push(S.own[K(p.x, p.y)]); }
    for (let i = 0; i < q.length; i++) {
        const u = q[i]; if (!u) continue;
        for (const [dx, dy] of nb4) {
            const v = S.own[K(u.x + dx, u.y + dy)]; if (!v) continue;
            if (!v.r && v.b && (v.x !== x || v.y !== y) && (bOf(v.b)?.size || [0]).every(n => n >= 1)) continue; // fills its tile: no way through
            const water = TD[terrainAt(v.x, v.y)].water, c = best.get(K(u.x, u.y)) + (v.r ? 0.05 : moveCost1(v.x, v.y) * (water ? 3 : 1) * (v.b || v.gw ? 4 : 1)) // open ground is preferred, but a road can pass between buildings
            if (c < (best.get(K(v.x, v.y)) ?? Infinity)) { best.set(K(v.x, v.y), c); from.set(K(v.x, v.y), u); q.push(v); }
        }
    }
    const tiles = []; if (!best.has(K(x, y))) return null;
    for (let t = S.own[K(x, y)]; t; t = from.get(K(t.x, t.y))) if (!t.r && !t.gw && !(t.b && (t.b === "center" || bOf(t.b).town))) tiles.push(t); // a built tile keeps its building, with the road running between
    if (!tiles.length) return null;
    const per = G.map.roads.build || { stone: 4, wood: 2 }, units = tiles.reduce((n, t) => n + (TD[terrainAt(t.x, t.y)].water ? 3 : TD[terrainAt(t.x, t.y)].move || 1), 0);
    return { tiles, cost: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, Math.ceil(v * units)])) };
}
function buildRoad(S, x, y) {
    const p = roadRoute(S, x, y); if (!p || !afford(S, p.cost)) return false;
    spend(S, p.cost); p.tiles.forEach(t => { t.r = 1; }); S.rev++; RUN(S).hc = null;
    log(S, `Built ${p.tiles.length} tiles of road to ${x},${y}.`); Settlement.emit("changed", S); return true;
}
function autoRoad(S, reserve) { // a road to the farthest worked deposit among those hauling badly
    for (const d of G.deposits) {
        if (!workersOn(S, d) || haul(S, d.id).eff >= 0.85) continue;
        const f = travelFrom(S, towns(S)), far = owned(S).filter(t => dterr(d).includes(terrainAt(t.x, t.y))).sort((a, b) => f(b) - f(a))[0];
        const p = far && roadRoute(S, far.x, far.y);
        if (p && afford1(S, p.cost, 1.5) && keeps(S, p.cost, reserve)) return autoDo(S, () => buildRoad(S, far.x, far.y));
    }
    return false;
}

// --- ROADS SPEED UP HAULING ---
// G.map.roads: strength (1 = full effect, 0 = none: the new-game rule "How much roads speed up hauling"), range (a deposit tile within this many tiles of a road can use it) and tiers: with the tech, every road
// tile of at least level "from" is walked at "step" tiles of distance a tile instead of 1 (the lowest step of the tiers you have wins). The haul distance of a deposit tile becomes the smaller of its distance to the nearest
// depot as the crow flies and its walk to the nearest road tile plus the road's cost from there to a depot (found with Dijkstra from the depots along the sides the roads leave their tiles by). Upkeep: stone for each tile
// that is a track or road good enough to be used (G.map.roads.upkeep a second); unpaid, the roads fall into disrepair (S.cond.roads, like a building) and their effect fades down to half.
function roadTiers(S) { const R = G.map && G.map.roads; return R && R.strength > 0 && S.tech ? R.tiers.filter(t => S.tech[t.tech]) : []; }
function roadStepOf(S, level, tiers) { // the cost in tiles of walking one tile of road of this level (1: no better than the open ground)
    let s = 1; for (const t of tiers) if (level >= t.from && t.step < s) s = t.step;
    return 1 - G.map.roads.strength * strength(S, "roads") * (1 - s);
}
function roadUpkeep(S) { // how many road tiles are in use (good enough for a tier you have), which is what the upkeep is paid on
    const tiers = roadTiers(S), built = owned(S).reduce((n, t) => n + (t.r ? 1 : 0), 0); if (!tiers.length) return built;
    const net = roadsFor(S), from = Math.min(...tiers.map(t => t.from)); if (net.use && net.use.from === from) return net.use.n;
    const n = net.list.reduce((a, r) => a + (roadLevel(r.t) >= from ? 1 : 0), 0); net.use = { from, n }; return n;
}
function roadReach(S) { // { via(tile) } the haul distance of a tile by way of the roads, or null when you have no roads that help
    const tiers = roadTiers(S); if (!tiers.length) return null;
    const net = roadsFor(S); if (!net.list.length) return null;
    const rkey = tiers.map(t => t.tech + t.from + t.step).join(",") + "|" + G.map.roads.strength + "|" + Math.round(strength(S, "roads") * 20) + "|" + G.map.roads.range + "|" + S.cond.roads; // the same network, techs and condition give the same answer
    if (net.reach && net.reach.key === rkey) return net.reach.v;
    const v = roadReachFor(S, tiers, net); net.reach = { key: rkey, v }; return v;
}
function roadReachFor(S, tiers, net) {
    const best = new Map(), heap = [], push = e => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (const r of net.list) { const o = S.own[K(r.x, r.y)]; if (o && o.b && isDepot(o.b)) { best.set(K(r.x, r.y), 0); push([0, r]); } }
    if (!heap.length) return null;
    while (heap.length) {
        const [c, u] = pop(); if (c > best.get(K(u.x, u.y))) continue;
        for (const [dx, dy, bit] of ROAD.DIRS) if (u.m & bit) { const v = net.tiles.get(K(u.x + dx, u.y + dy)); if (!v) continue; const nc = c + roadStepOf(S, roadLevel(v.t), tiers), kv = K(v.x, v.y); if (nc < (best.get(kv) === undefined ? Infinity : best.get(kv))) { best.set(kv, nc); push([nc, v]); } }
    }
    const range = (G.map.roads.range === undefined ? 2 : G.map.roads.range);
    const scan = t => { let m = Infinity; for (let dx = -range; dx <= range; dx++) for (let dy = -range; dy <= range; dy++) { const c = best.get(K(t.x + dx, t.y + dy)); if (c !== undefined && c + Math.abs(dx) + Math.abs(dy) < m) m = c + Math.abs(dx) + Math.abs(dy); } return m; };
    const seen = new WeakMap(); // a tile does not move, and these answers stand as long as this network does
    return { best, via: t => { let v = seen.get(t); if (v === undefined) seen.set(t, v = scan(t)); return v; } };
}
