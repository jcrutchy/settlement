// Pools: kinds of unit whose number is capped by capacity that buildings provide (G.pools). No DOM, storage or timers, like the rest of the engine.
//
//   settlers  housing is their capacity (the legacy "housing" effect, named in the pool's capacityEffect); their growth, drifting away when there is no roof,
//             starvation and jobs are rules of their own in sim.js, and their count is S.pop, so nothing about them is stored here.
//   boats     berths from ports (colony.js): a pool of units that are built, then sent out on expeditions.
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

function poolInfo(S, id) { const cap = berths(S, id), h = poolInfoOf[id]; return h ? h(S, cap) : { n: 0, cap, busy: 0, free: 0 }; }
poolInfoOf.settlers = (S, cap) => { const idle = getIdle(S); return { n: S.pop, cap, busy: S.pop - idle, free: idle }; };
