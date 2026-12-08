// Pools: kinds of unit whose number is capped by capacity that buildings provide (G.pools). No DOM, storage or timers, like the rest of the engine.
//
//   settlers  housing is their capacity (the legacy "housing" effect, named in the pool's capacityEffect); their growth, drifting away when there is no roof,
//             starvation and jobs are rules of their own in sim.js, and their count is S.pop, so nothing about them is stored here.
//   boats     berths from ports (colony.js): a pool of units that are built, then sent out on expeditions.
//   transports, and any other pool with supply.type "built": a fleet pool. Units are built one after another at a cost and a time, up to the berths the pool has,
//             and are busy while on a task (S.pools[id].trips). A pool's role (gamedata.json) says what its units are for: "colonise" (colony.js sends them on
//             expeditions), "haul" (transport boats: they carry goods home from colony towns, see colonyLink) or "war" (an army or a fleet: domain "land" or "sea" and a power each, see militaryPower; no task yet).
//
// A building gives capacity to a pool with { type: "berths", pool: "<id>", value: n }. Every pool answers the same question through poolInfo(S, id):
// { n units, cap capacity, busy (assigned: at a job, or at sea), free (idle or in port), ... }, so the UI and automation can treat them alike. The module that owns
// a pool's rules registers its status function in poolInfoOf. What is NOT shared yet, deliberately, is how units are supplied (growth from food, building at a
// yard, training) and what they are assigned to; those wait until a third kind of unit (military) shows what they have in common.

const poolDef = id => (G.pools || []).find(p => p.id === id);
const poolPeek = (S, id) => (S.pools && S.pools[id]) || { n: 0, q: [], trips: [] }; // read-only: never creates state
const poolState = (S, id) => ((S.pools = S.pools || {})[id] = S.pools[id] || { n: 0, q: [], trips: [] });
const poolInfoOf = {};

function berths(S, pool) { // capacity for a pool: its legacy capacity effect (housing for settlers) or berths from every building that gives them
    const d = poolDef(pool); if (d && d.capacityEffect) return eff(S, d.capacityEffect);
    let n = 0;
    G.buildings.forEach(b => { const c = S.bld[b.id]; if (c) (b.effects || []).forEach(e => { if (e.type === "berths" && e.pool === pool) n += e.value * c; }); });
    return n;
}

const fleetPools = () => (G.pools || []).filter(p => p.supply && p.supply.type === "built");
const colonyPool = () => { const p = (G.pools || []).find(q => q.role === "colonise") || (G.pools || []).find(q => q.id === "boats"); return p ? p.id : "boats"; }; // the pool whose units settle shores
const unitName = d => d.unit || (d.name || d.id).toLowerCase();

// What a unit is doing: colony boats are busy while on an expedition (trips); transport boats ("haul") serve your colony towns, up to land.link.maxBoats each, and are
// otherwise free. Serving is worked out from the fleet and the towns, so nothing is stored for it.
const linkCfg = () => (G.land && G.land.link) || {};
function usable(S, pool) { return Math.max(0, Math.min(poolPeek(S, pool).n, berths(S, pool))); }
function busyOf(S, pool) {
    const d = poolDef(pool); if (!d || d.role !== "haul") return poolPeek(S, pool).trips.length;
    return Math.min(usable(S, pool), (towns(S).length - 1) * (linkCfg().maxBoats ?? 1e9));
}
function unitsFree(S, pool) { return Math.max(0, usable(S, pool) - busyOf(S, pool)); } // built, berthed and not on a task

function militaryPower(S, domain) { // strength of your army ("land") and fleet ("sea"), or both: berthed units times their pool's power. Nothing fights yet; this is what a fight will weigh.
    let p = 0; (G.pools || []).forEach(d => { if (d.role === "war" && (!domain || d.domain === domain)) p += usable(S, d.id) * (d.power || 0); }); return p;
}

function colonyLink(S) { // how well goods from your colony towns reach home (1 = fully): a trickle without boats, more with each transport boat, up to maxBoats per colony
    const n = towns(S).length - 1; if (n < 1) return 1;
    const L = linkCfg(); let u = 0; (G.pools || []).forEach(p => { if (p.role === "haul") u += usable(S, p.id); });
    return Math.min(1, (L.base ?? 1) + (L.perBoat || 0) * Math.min(u / n, L.maxBoats ?? 1e9));
}

function buildUnit(S, pool) { // pays for one unit of a fleet pool, which joins after the pool's build time (one after another); false if there is no berth for it or you cannot pay
    const d = poolDef(pool); if (!d || !d.supply || d.supply.type !== "built") return false;
    const p = poolPeek(S, pool), c = d.supply.cost;
    if (p.n + p.q.length >= berths(S, pool) || !afford(S, c)) return false;
    spend(S, c); const q = poolState(S, pool).q; q.push((q.length ? q[q.length - 1] : S.time) + d.supply.seconds);
    log(S, `Started building a ${unitName(d)} (${q.length} in the yard).`); S.rev++; Settlement.emit("changed", S); return true;
}

function fleetInfo(S, id, cap) { const p = poolPeek(S, id); return { n: p.n, cap, busy: busyOf(S, id), free: unitsFree(S, id), queued: p.q.length }; }

function poolInfo(S, id) { const cap = berths(S, id), h = poolInfoOf[id], d = poolDef(id); return h ? h(S, cap) : d && d.supply && d.supply.type === "built" ? fleetInfo(S, id, cap) : { n: 0, cap, busy: 0, free: 0 }; }
poolInfoOf.settlers = (S, cap) => { const idle = getIdle(S); return { n: S.pop, cap, busy: S.pop - idle, free: idle }; };

Settlement.on("tick", S => { // units come out of the yard as game time passes (also while you are away)
    if (!S.pools) return;
    fleetPools().forEach(d => { const p = S.pools[d.id]; if (!p) return; while (p.q.length && S.time >= p.q[0]) { p.q.shift(); p.n++; S.rev++; RUN(S).hc = null; log(S, `A ${unitName(d)} has been launched.`, true); } });
});
