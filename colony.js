// Colony boats and sea expeditions. No DOM, storage or timers here, like the rest of the engine.
//
// A "pool" (G.pools) is a kind of unit whose number is capped by capacity that buildings provide: housing is the pool for settlers, and here ports are the
// pool for colony boats. A building gives berths with an effect { type: "berths", pool: "boats", value: n }, and is a port, with a reach in water tiles, with
// { type: "port", value: reach } (Landing Stage, Harbour and Deepwater Port are three levels). Boats are built one at a time, for a cost and a time, up to the
// berths you have. A boat then carries colonists to a shore tile within reach of a port, is busy until it is back, and can sail again. Boats cannot sail rivers:
// only terrain marked naval (the sea and lakes) is water they can cross.
//
// State is S.pools.boats = { n, q, trips }, created on first use, so a game that never builds a port saves exactly as it did before:
//   n      boats built; q  launch times of the boats being built; trips  { x, y, cost, t0, land, back, landed } for each boat at sea.
// Colony tiles are ordinary tiles of yours once landed (they need a depot of their own to haul well; see haul() in map.js).

const poolDef = id => (G.pools || []).find(p => p.id === id);
const poolPeek = (S, id) => (S.pools && S.pools[id]) || { n: 0, q: [], trips: [] }; // read-only: never creates state
const poolState = (S, id) => ((S.pools = S.pools || {})[id] = S.pools[id] || { n: 0, q: [], trips: [] });

function berths(S, pool) { // capacity for a pool: berths from every port you have built
    let n = 0;
    G.buildings.forEach(b => { const c = S.bld[b.id]; if (c) (b.effects || []).forEach(e => { if (e.type === "berths" && e.pool === pool) n += e.value * c; }); });
    return n;
}

function boatsFree(S) { const p = poolPeek(S, "boats"); return Math.max(0, Math.min(p.n, berths(S, "boats")) - p.trips.length); }

function buildBoat(S) { // pays for one boat, which joins the fleet after the pool's build time (one after another); false if there is no berth for it or you cannot pay
    const d = poolDef("boats"); if (!d) return false;
    const p = poolPeek(S, "boats"), c = d.supply.cost;
    if (p.n + p.q.length >= berths(S, "boats") || !afford(S, c)) return false;
    spend(S, c); const q = poolState(S, "boats").q; q.push((q.length ? q[q.length - 1] : S.time) + d.supply.seconds);
    log(S, `Started building a colony boat (${q.length} in the yard).`); S.rev++; Settlement.emit("changed", S); return true;
}

function ports(S) { // your port tiles and how far each reaches
    const out = [];
    owned(S).forEach(t => { if (!t.b || t.b === "center") return; const e = (bOf(t.b).effects || []).find(x => x.type === "port"); if (e) out.push({ t, reach: e.value }); });
    return out;
}

function seaReach(S) { // the shore you could settle by sea: Map of tile key -> { x, y, dist }, dist being water tiles sailed plus the landing
    const R = RUN(S), ps = ports(S), sig = ps.map(p => K(p.t.x, p.t.y) + ":" + p.reach).join() + "|" + Math.floor(S.time / 5) + "|" + S.claims + "|" + (WWRAP ? 1 : 0); // refreshed when ports or claims change, and every few seconds as neighbours claim
    if (R.sea && R.sea.sig === sig) return R.sea.map;
    const map = new Map();
    ps.forEach(({ t, reach }) => { // a flood fill over water from the water beside each port, up to its reach; land touching the water is the shore
        const seen = new Set(); let front = [];
        nb4.forEach(([dx, dy]) => { const x = t.x + dx, y = t.y + dy, k = K(x, y); if (TD[terrainAt(x, y)].naval && !seen.has(k)) { seen.add(k); front.push([x, y]); } });
        for (let d = 1; front.length && d <= reach; d++) {
            const next = [];
            front.forEach(([x, y]) => nb4.forEach(([dx, dy]) => {
                const nx = x + dx, ny = y + dy, k = K(nx, ny), td = TD[terrainAt(nx, ny)];
                if (td.naval) { if (!seen.has(k)) { seen.add(k); next.push([nx, ny]); } return; }
                if (td.water || td.buildable === false || S.own[k] || WS.owner.has(k) || claimable(S, nx, ny)) return; // not shore you could take, or already reachable on foot
                const old = map.get(k); if (!old || d + 1 < old.dist) map.set(k, { x: nx, y: ny, dist: d + 1 });
            }));
            front = next;
        }
    });
    R.sea = { sig, map }; return map;
}

function seaTarget(S, x, y) { // what settling this shore tile by sea would involve: { x, y, dist, cost, secs } or null
    const e = seaReach(S).get(K(x, y)), d = poolDef("boats"); if (!e || !d) return null;
    const t = d.trip || {}, f = 1 + (t.costPerTile || 0) * e.dist, base = claimCost(S), cost = {};
    for (const k in base) cost[k] = Math.ceil(base[k] * f);
    return { x: e.x, y: e.y, dist: e.dist, cost, secs: Math.ceil(e.dist / (t.speed || 0.5)) };
}

function expedition(S, x, y) { // sends a free boat to settle a shore tile in reach; pays the claim price, dearer with the distance
    const tg = seaTarget(S, x, y); if (!tg || boatsFree(S) < 1) return false;
    const trips = poolPeek(S, "boats").trips; if (trips.some(tr => K(tr.x, tr.y) === K(tg.x, tg.y)) || !afford(S, tg.cost)) return false;
    spend(S, tg.cost);
    poolState(S, "boats").trips.push({ x: tg.x, y: tg.y, cost: tg.cost, t0: S.time, land: S.time + tg.secs, back: S.time + 2 * tg.secs, landed: false });
    log(S, `A colony boat sailed for ${tg.x},${tg.y}, ${tg.dist} tiles away.`); S.rev++; Settlement.emit("changed", S); return true;
}

function landTrip(S, tr) { // the boat arrives: the tile is yours if nobody took it meanwhile, otherwise you are refunded
    const k = K(tr.x, tr.y), tid = terrainAt(tr.x, tr.y); tr.landed = true; S.rev++;
    if (S.own[k] || WS.owner.has(k)) { for (const r in tr.cost) S.res[r] = Math.min(capOf(S, r), S.res[r] + tr.cost[r]); log(S, "The expedition found its shore already taken and is sailing home; the price is refunded.", true); return; }
    S.own[k] = { x: tr.x, y: tr.y, b: null }; S.claims++; RUN(S).hc = null; WS.owner.set(k, { pid: S.pid || 0, t: S.own[k] });
    G.deposits.filter(q => dterr(q).includes(tid)).forEach(d => { const cap = tileCap(d, tr.x, tr.y); S.dep[d.id].cap += cap; S.dep[d.id].amt += cap; });
    log(S, `Colonists landed on a ${tid} shore at ${tr.x},${tr.y}.`, true);
}

Settlement.on("tick", S => { // boats launch, land and come home as game time passes (also while you are away)
    const p = S.pools && S.pools.boats; if (!p) return;
    while (p.q.length && S.time >= p.q[0]) { p.q.shift(); p.n++; S.rev++; log(S, "A colony boat has been launched.", true); }
    p.trips = p.trips.filter(tr => { if (!tr.landed && S.time >= tr.land) landTrip(S, tr); return S.time < tr.back; });
});
