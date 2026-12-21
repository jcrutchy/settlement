// Colony boats and sea expeditions. No DOM, storage or timers here, like the rest of the engine.
//
// A "pool" (see pools.js) is a kind of unit whose number is capped by capacity that buildings provide: housing is the pool for settlers, and here ports are the
// pool for colony boats (the pool with role "colonise"). A building gives berths with an effect { type: "berths", pool: "boats", value: n }, and is a port, with a reach in water tiles, with
// { type: "port", value: reach } (Landing Stage, Harbour and Deepwater Port are three levels). Boats are built one at a time, for a cost and a time, up to the
// berths you have. A boat then carries colonists to a shore tile within reach of a port, is busy until it is back, and can sail again. Boats cannot sail rivers:
// only terrain marked naval (the sea and lakes) is water they can cross.
//
// State is S.pools.boats = { n, q, trips }, created on first use, so a game that never builds a port saves exactly as it did before:
//   n      boats built; q  launch times of the boats being built; trips  { x, y, cost, t0, land, back, landed } for each boat at sea.
// Colony tiles are ordinary tiles of yours once landed (they need a depot of their own to haul well; see haul() in map.js).

// The pool behind all this is colonyPool() (pools.js): the pool whose role is "colonise", the boats. Building units and the yard are pools.js's (buildUnit).
const boatsFree = S => unitsFree(S, colonyPool()), buildBoat = S => buildUnit(S, colonyPool());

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

function seaTarget(S, x, y, town) { // what settling this shore tile by sea would involve: { x, y, dist, cost, secs } or null. With town: the colonists found a Town Hall on landing,
    const e = seaReach(S).get(K(x, y)), d = poolDef(colonyPool()); if (!e || !d) return null; // which needs its tech and a site 12+ tiles from every other town, and adds the hall's price
    const t = d.trip || {}, f = 1 + (t.costPerTile || 0) * e.dist, base = claimCost(S), cost = {};
    for (const k in base) cost[k] = Math.ceil(base[k] * f);
    if (town) {
        const b = typeof bOf === "function" && G.buildings.some(q => q.id === "townhall") ? bOf("townhall") : null;
        if (!b || !S.unlocked["bld:townhall"] || !spaceOk(b, towns(S), e)) return null;
        const hc = costOf(S, b); for (const k in hc) cost[k] = (cost[k] || 0) + Math.ceil(hc[k]);
    }
    return { x: e.x, y: e.y, dist: e.dist, cost, secs: Math.ceil(e.dist / (t.speed || 0.5)), town: !!town };
}

function expedition(S, x, y, town) { // sends a free boat to settle a shore tile in reach; pays the claim price, dearer with the distance (and the Town Hall's price, if it founds a town)
    const tg = seaTarget(S, x, y, town); if (!tg || boatsFree(S) < 1) return false;
    const trips = poolPeek(S, colonyPool()).trips; if (trips.some(tr => K(tr.x, tr.y) === K(tg.x, tg.y)) || !afford(S, tg.cost)) return false;
    spend(S, tg.cost);
    poolState(S, colonyPool()).trips.push({ x: tg.x, y: tg.y, cost: tg.cost, t0: S.time, land: S.time + tg.secs, back: S.time + 2 * tg.secs, landed: false, ...(tg.town ? { town: true } : {}) });
    log(S, `A colony boat sailed for ${tg.x},${tg.y}, ${tg.dist} tiles away${tg.town ? ", to found a town" : ""}.`); S.rev++; Settlement.emit("changed", S); return true;
}

function landTrip(S, tr) { // the boat arrives: the tile is yours if nobody took it meanwhile, otherwise you are refunded
    const k = K(tr.x, tr.y), tid = terrainAt(tr.x, tr.y); tr.landed = true; S.rev++;
    if (S.own[k] || WS.owner.has(k)) { for (const r in tr.cost) S.res[r] = Math.min(capOf(S, r), S.res[r] + tr.cost[r]); log(S, "The expedition found its shore already taken and is sailing home; the price is refunded.", true); return; }
    S.own[k] = { x: tr.x, y: tr.y, b: tr.town ? "townhall" : null }; ownChanged(S); S.claims++; RUN(S).hc = null; WS.owner.set(k, { pid: S.pid || 0, t: S.own[k] });
    if (tr.town) { S.bld.townhall++; checkUnlocks(S); Settlement.emit("built", S, S.own[k], "townhall"); }
    G.deposits.filter(q => dterr(q).includes(tid)).forEach(d => { const cap = tileCap(d, tr.x, tr.y); S.dep[d.id].cap += cap; S.dep[d.id].amt += cap; });
    log(S, tr.town ? `Colonists landed on a ${tid} shore at ${tr.x},${tr.y} and founded a town.` : `Colonists landed on a ${tid} shore at ${tr.x},${tr.y}.`, true);
}

function tripsStep(S) { // boats land and come home as game time passes (also while you are away); launching from the yard is pools.js's. A neighbour's boats are moved by world.js stepRivals, which calls this too
    const p = S.pools && S.pools[colonyPool()]; if (!p) return;
    p.trips = p.trips.filter(tr => { if (!tr.landed && S.time >= tr.land) landTrip(S, tr); return S.time < tr.back; });
}
Settlement.on("tick", S => tripsStep(S));
