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
    out.routes.forEach((r, k) => { const s = r.pts[0], q = out.tiles.get(K(s[0], s[1])); r.t = q ? q.t : 0; });
    out.list = [...out.tiles.values()];
    for (const r of out.list) if (!r.br && roadLevel(r.t) >= 1 && hash(r.x, r.y, 91) < 0.3) { const hz = (r.m & 10) >= (r.m & 5), side = hash(r.x, r.y, 92) < 0.5 ? -0.3 : 0.3; out.lamps.push({ x: r.x, y: r.y, dx: hz ? hash(r.x, r.y, 93) * 0.4 - 0.2 : side, dy: hz ? side : hash(r.x, r.y, 93) * 0.4 - 0.2 }); } // a lamp beside about every third tile of a track or road
    return out;
}

const ROADC = new WeakMap();
function roadsFor(st) { // one settlement's network, kept until its buildings change
    const key = st.rev + "|" + owned(st).length, c = ROADC.get(st); if (c && c.key === key) return c.v;
    const v = buildRoads(st); ROADC.set(st, { key, v }); return v;
}
const ROADALL = { key: "", v: null };
function roadsAll(S) { // everyone's roads in one: your own network, then each rival's
    const parts = [roadsFor(S), ...(S.rivals || []).map(r => roadsFor(r.st))], key = parts.map(p => p.id).join(",");
    if (ROADALL.key === key && ROADALL.v) return ROADALL.v;
    const v = { id: parts[0].id, own: parts[0], tiles: new Map(), list: [], routes: parts[0].routes, lamps: [] };
    parts.forEach(p => { p.tiles.forEach((r, k) => v.tiles.set(k, r)); v.list.push(...p.list); v.lamps.push(...p.lamps); });
    ROADALL.key = key; ROADALL.v = v; return v;
}
