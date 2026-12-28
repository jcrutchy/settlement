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

// Units are people. A pool's supply.crew is how many idle settlers one unit takes when it is built (they leave the settlers; housing they free fills up again), and a
// pool's upkeep is what each unit eats and wears out per second, whether berthed or not. Units you cannot feed are not ready to fight: readiness is the fraction of
// the upkeep the stockpiles could pay this second (the same test flows() applies), and strength is berthed units times power times readiness.
const unitCrew = d => (d && d.supply && d.supply.crew) || 0;
function crewOut(S) { // settlers who are now soldiers or sailors (built or in the yard)
    let n = 0; (G.pools || []).forEach(d => { const c = unitCrew(d); if (c && S.pools && S.pools[d.id]) n += c * (S.pools[d.id].n + S.pools[d.id].q.length); }); return n;
}
function readiness(S, pool) { // 0 to 1
    const d = poolDef(pool), n = poolPeek(S, pool).n; if (!d || !d.upkeep || !n) return 1;
    let e = 1; for (const k in d.upkeep) { const need = n * d.upkeep[k]; if (need > 0) e = Math.min(e, S.res[k] / need); }
    return Math.max(0, Math.min(1, e));
}
function militaryPower(S, domain) { // strength of your army ("land") and fleet ("sea"), or both. Nothing fights yet; this is what a fight will weigh.
    let p = 0; (G.pools || []).forEach(d => { if (d.role === "war" && (!domain || d.domain === domain)) p += usable(S, d.id) * (d.power || 0) * readiness(S, d.id); }); return p;
}

function colonyLink(S) { // how well goods from your colony towns reach home (1 = fully): a trickle without boats, more with each transport boat, up to maxBoats per colony
    const n = overseasTowns(S).length; if (n < 1) return 1;
    const L = linkCfg(); let u = 0; (G.pools || []).forEach(p => { if (p.role === "haul") u += usable(S, p.id); });
    return Math.min(1, (L.base ?? 1) + (L.perBoat || 0) * Math.min(u / n, L.maxBoats ?? 1e9)) * (1 - (S.blockade || 0)); // (war.js: an enemy fleet holding the sea cuts it)
}

function buildUnit(S, pool, draft) { // pays for one unit of a fleet pool, which joins after the pool's build time (one after another); false if there is no berth for it or you cannot pay
    const d = poolDef(pool); if (!d || !d.supply || d.supply.type !== "built") return false;
    const p = poolPeek(S, pool), c = d.supply.cost;
    if (p.n + p.q.length >= berths(S, pool) || !afford(S, c)) return false;
    const crew = unitCrew(d); if (crew && getFree(S) < crew && !(draft && S.pop >= crew + 10)) return false; // the people come from your idle settlers (a neighbour's army may be drafted from its workers)
    spend(S, c); if (crew) { if (getIdle(S) < crew) releaseReserve(S, crew - getIdle(S)); S.pop -= crew; RUN(S).hc = null; if (draft) trimJobs(S); } const q = poolState(S, pool).q; q.push((q.length ? q[q.length - 1] : S.time) + d.supply.seconds);
    log(S, `Started building a ${unitName(d)} (${q.length} in the yard).`); S.rev++; Settlement.emit("changed", S); return true;
}

function disbandUnit(S, pool) { // sends one built, idle unit of a pool with a crew back to the settlers; false if there is none
    const d = poolDef(pool), crew = unitCrew(d); if (!d || !crew || unitsFree(S, pool) < 1) return false;
    poolState(S, pool).n--; S.pop += crew; RUN(S).hc = null; log(S, `A ${unitName(d)} was disbanded; ${crew} settler${crew === 1 ? "" : "s"} came home.`); S.rev++; Settlement.emit("changed", S); return true;
}

function fleetInfo(S, id, cap) { const p = poolPeek(S, id); return { n: p.n, cap, busy: busyOf(S, id), free: unitsFree(S, id), queued: p.q.length }; }

function poolInfo(S, id) { const cap = berths(S, id), h = poolInfoOf[id], d = poolDef(id); return h ? h(S, cap) : d && d.supply && d.supply.type === "built" ? fleetInfo(S, id, cap) : { n: 0, cap, busy: 0, free: 0 }; }
poolInfoOf.settlers = (S, cap) => { const idle = getIdle(S); return { n: S.pop, cap, busy: S.pop - idle, free: idle }; };

function poolLaunch(S) { // units come out of the yard as game time passes (also while you are away); a neighbour's too (world.js calls this for each)
    if (!S.pools) return;
    fleetPools().forEach(d => { const p = S.pools[d.id]; if (!p) return; while (p.q.length && S.time >= p.q[0]) { p.q.shift(); p.n++; S.rev++; RUN(S).hc = null; log(S, `A ${unitName(d)} has been launched.`, true); } });
}
Settlement.on("tick", S => poolLaunch(S));
