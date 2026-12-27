"use strict";

// The save format. Bump this whenever a change to the state would make older saves load wrongly (a different shape for something that already exists):
// the page then says the save is incompatible and starts a new game instead (save.js). Saves are not migrated, so adding a field needs no bump (ensure() fills it in).
const SAVE_VERSION = 4;
// Settlement state and the simulation: gauges, effects, flows, one step, events, catching up with real time.

function newState(seed, prev, at, mapId, startName, wrap) { // at: a start tile chosen by the caller (AI neighbours); the player's start comes from findStart(). mapId: a real-world map, null for the generated one, undefined to keep the current map. wrap: repeat that map east-west
    setWorld(seed, mapId, wrap);
    const o = WMAP ? mapOrigin(seed, startName) : { x: 0, y: 0 }, c = at || findStart(o.x, o.y), own = {}, R = G.map.startRadius;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) own[K(c.x + dx, c.y + dy)] = { x: c.x + dx, y: c.y + dy, b: null };
    own[K(c.x, c.y)].b = "center";
    const s = { version: SAVE_VERSION, seed, rev: prev ? prev.rev + 1 : 0, cloudRev: prev ? prev.cloudRev : 0, lastTick: Date.now(),
        res: {}, unlocked: {}, tech: {}, pop: 0, growth: 0, starve: 0, jobs: {}, bld: {}, claims: 0, cond: {}, gauge: {}, pol: {}, mods: [], evCool: {}, time: 0, center: c, own, dep: {},
        logs: [`You arrive at a quiet clearing (seed ${seed}). Gather wood to build shelter.`] };
    if (WMAPID) s.map = WMAPID; // only real-world maps are recorded, so saves from the generated map keep their old shape
    if (WWRAP) s.wrap = true;
    G.deposits.forEach(d => { const k = poolCap(s, d); s.dep[d.id] = { cap: k, amt: k }; });
    return s;
}

function ensure(S) { // fills in anything new in gamedata.json, and repairs NaN left by older versions
    setWorld(S.seed, S.map || null, !!S.wrap); S.tech = S.tech || {}; S.auto = S.auto || {}; S.rules = S.rules || {}; S.autoOrder = S.autoOrder || []; S.autoFocus = S.autoFocus || {}; S.cond = S.cond || {};
    G.techs.forEach(q => { if (q.was) { const n = q.was.filter(w => S.tech[w]).length; q.was.forEach(w => delete S.tech[w]); if (n && !S.tech[q.id]) S.tech[q.id] = n; } }); // a tech that was once a chain of numbered ones ("was") keeps the levels already bought
    G.resources.forEach(r => { if (S.res[r.id] !== undefined && !Number.isFinite(S.res[r.id])) S.res[r.id] = r.initial || 0; });
    G.deposits.forEach(d => { const p = S.dep[d.id]; if (p && !(Number.isFinite(p.amt) && Number.isFinite(p.cap))) { const k = poolCap(S, d); S.dep[d.id] = { cap: k, amt: k }; } });
    G.resources.forEach(r => { if (S.res[r.id] === undefined) S.res[r.id] = r.initial || 0; });
    G.jobs.forEach(j => { if (S.jobs[j.id] === undefined) S.jobs[j.id] = 0; });
    G.buildings.forEach(b => { if (S.bld[b.id] === undefined) S.bld[b.id] = 0; });
    G.deposits.forEach(d => { if (!S.dep[d.id]) { const k = poolCap(S, d); S.dep[d.id] = { cap: k, amt: k }; } });
    S.gauge = S.gauge || {}; (G.gauges || []).forEach(g => { if (!Number.isFinite(S.gauge[g.id])) S.gauge[g.id] = g.start ?? 0.6; });
    S.pol = S.pol || {}; S.mods = S.mods || []; S.evCool = S.evCool || {}; S.time = S.time || 0;
    if (S.nextEvent === undefined) S.nextEvent = S.time + ((G.eventTiming || {}).grace || 600);
    if (S.rng === undefined) S.rng = ((S.seed >>> 0) ^ 0x9e3779b9 ^ Math.imul(S.pid || 0, 0x85ebca6b)) >>> 0; // each settlement rolls its own events
    if (!S.pid) { S.rivals = S.rivals || []; S.offers = S.offers || []; }
}

function sanity(S) { // a cheap live check for numbers that have gone bad (NaN, infinite, negative): repairs them and says so, so one bug cannot poison a long-running save
    let n = 0;
    const fix = (o, k, to) => { const v = o[k]; if (!Number.isFinite(v) || v < 0) { o[k] = to; n++; } };
    G.resources.forEach(r => fix(S.res, r.id, r.initial || 0));
    G.jobs.forEach(j => fix(S.jobs, j.id, 0));
    (G.gauges || []).forEach(g => { if (!Number.isFinite(S.gauge[g.id])) { S.gauge[g.id] = g.start ?? 0.6; n++; } });
    fix(S, "pop", 0);
    if (n) log(S, `Repaired ${n} invalid number${n === 1 ? "" : "s"} in the settlement. Please report this: something in the rules produced them.`);
    return n;
}

function checkUnlocks(S, silent) { // an item with minEra does not unlock before the settlement reaches that era
    let changed = false;
    [["res", G.resources, "Discovered resource"], ["job", G.jobs, "New role available"], ["bld", G.buildings, "New structure unlocked"], ["tech", G.techs, "Technology available"], ["tier", G.pop.tiers || [], "New need"], ["pol", G.policies || [], "Policy available"]].forEach(([k, list, msg]) => {
        list.forEach(x => {
            const key = k + ":" + x.id;
            if (!S.unlocked[key] && (S.era || 0) >= (x.minEra || 0) && met(S, x.requires)) { S.unlocked[key] = true; changed = true; if (!silent) log(S, `${msg}: ${x.name}.`); }
        });
    });
    return changed;
}

function strength(S, id) { // 1 when maintained, falling to upkeep.floor as a building decays; housing is exempt (see eff)
    const c = S.cond[id], f = G.upkeep ? G.upkeep.floor : 0.5;
    return c === undefined ? 1 : 1 - (1 - f) * (1 - c);
}

function gaugeSignals(S, fl) { // what the gauges feed on, each from 0 (bad) to 1 (good); fl is a flows() result
    let food = 1; // only shortage counts: low stock (under 10 s of use) that is also falling
    if (S.pop > 0) for (const k in G.pop.needs) { const cover = clamp01(S.res[k] / (S.pop * G.pop.needs[k] * 10)); if (fl.R[k].p - fl.R[k].c < 0) food = Math.min(food, cover); }
    const hs = housing(S), f = G.upkeep ? G.upkeep.floor : 0.5;
    let cnt = 0, str = 0; G.buildings.forEach(b => { if (b.upkeep && S.bld[b.id]) { cnt += S.bld[b.id]; str += S.bld[b.id] * strength(S, b.id); } });
    return { food, water: waterNet(S).cover, housing: S.pop > hs && S.pop > 0 ? hs / S.pop : 1, tiers: fl.mood, wear: cnt && f < 1 ? clamp01((str / cnt - f) / (1 - f)) : 1 };
}

function gaugeTarget(S, g, sig) { let t = g.base || 0; for (const k in g.terms || {}) t += g.terms[k] * (sig[k] ?? 0); return clamp01(t - (g.expect || 0) * (S.era || 0) - (g.expectPop || 0) * Math.max(0, S.pop - eraStart(1)) / 1000 + eff(S, "gauge", g.id)); } // what people expect rises with the settlement: g.expect per era, g.expectPop per 1000 settlers beyond the first era, so a gauge that is full in the hamlet needs more to stay full in the city

function groupSlots(S, gid) { // how many policies a group may hold: G.policySlots.base (one if absent), plus one for each culture threshold the gauge has reached; a group can set its own `slots` instead of the base
    const P = G.policySlots || {}, g = (G.policyGroups || []).find(x => x.id === gid) || {}, cu = S.gauge ? S.gauge.culture : undefined;
    let n = g.slots ?? P.base ?? 1; if (Number.isFinite(cu)) (P.culture || []).forEach(t => { if (cu >= t) n++; });
    return Math.max(1, n);
}
const groupPols = (S, gid) => Object.keys(S.pol).map(polOf).filter(p => p && p.group === gid); // adopted ones, oldest first
const groupFull = (S, gid) => groupPols(S, gid).length >= groupSlots(S, gid);
function replaceTarget(S, gid) { // the policy a full group gives up for a new one: the lowest rank, the oldest of equals (null when there is a free slot)
    if (!groupFull(S, gid)) return null;
    return groupPols(S, gid).reduce((a, p) => (!a || (p.rank || 0) < (a.rank || 0) ? p : a), null);
}

const eraStart = i => (G.eras && G.eras[i] ? G.eras[i].pop : 0);

function gaugeFx(S, g) { // change in settler arrivals and output from a gauge at its present value
    const v = S.gauge && S.gauge[g.id], r = { growth: 0, output: 0 };
    if (!Number.isFinite(v)) return r;
    if (g.low && v < g.low.at) { const f = (g.low.at - v) / g.low.at; r.growth += (g.low.growth || 0) * f; r.output += (g.low.output || 0) * f; }
    if (g.high && v > g.high.at) { const f = (v - g.high.at) / (1 - g.high.at); r.growth += (g.high.growth || 0) * f; r.output += (g.high.output || 0) * f; }
    return r;
}

let EFFX = {}, EFFN = -1; // effects by type, each with the buildings, techs and policies that have one, so eff() never walks everything that has none
function effProviders(type) {
    const n = G.buildings.length + G.techs.length + (G.policies || []).length;
    if (n !== EFFN) { EFFX = {}; EFFN = n; }
    if (!EFFX[type]) { const pick = list => list.map(o => [o, (o.effects || []).filter(e => e.type === type)]).filter(([, l]) => l.length); EFFX[type] = { b: pick(G.buildings), t: pick(G.techs), p: pick(G.policies || []) }; }
    return EFFX[type];
}

function eff(S, type, key) { // sum of an effect type across everything built and every researched tech
    let t = 0;
    const add = (list, n) => list.forEach(e => { if (key === undefined || e.resource === key || (type === "capacity" && e.resource === "*")) t += e.value * n; });
    const X = effProviders(type);
    X.b.forEach(([b, l]) => { if (S.bld[b.id]) add(l, S.bld[b.id] * (type === "housing" ? 1 : strength(S, b.id))); });
    X.t.forEach(([q, l]) => { const n = techLvl(S, q.id); if (n) add(l, n); });
    if (type === "gauge" && key === "health" && typeof pollHealth === "function") t += pollHealth(S);
    if (S.works) (G.greatWorks || []).forEach(w => { if (S.works.done[w.id]) add((w.effects || []).filter(e => e.type === type), workLevel(S, w.id)); });
    X.p.forEach(([p, l]) => { if (S.pol[p.id]) add(l, S.pol[p.id].str); }); // a policy fades while its upkeep goes unpaid
    S.mods.forEach(m => m.effects.forEach(e => { if (e.type === type && (key === undefined || e.resource === key || (type === "capacity" && e.resource === "*"))) t += e.value; })); // timed conditions from events
    return t;
}

const capOf = (S, id) => RES[id].cap + eff(S, "capacity", id);

const housing = (S) => eff(S, "housing");

const getIdle = (S) => Math.max(0, S.pop - sum(S.jobs) - ((S.works && S.works.crew) || 0));

// A reserve job ("reserve": true, e.g. the student) is where people go when there is no other work. They still count as available when a soldier or sailor is needed.
const reserveWorkers = S => G.jobs.reduce((n, j) => n + (j.reserve ? S.jobs[j.id] || 0 : 0), 0);
const getFree = S => getIdle(S) + reserveWorkers(S);
function releaseReserve(S, need) { // sends up to `need` people from reserve jobs back to idle
    for (const j of G.jobs) { if (!j.reserve || need <= 0) continue; const k = Math.min(S.jobs[j.id] || 0, need); S.jobs[j.id] -= k; need -= k; }
}

const slotCap = (S, j) => j.slots ? S.bld[j.slots.building] * j.slots.per : Infinity;

function tierFloor(S) { // what the next buildings and technologies still need of each resource: tiers only eat the surplus above it, so a hungry village can't stop you saving up
    const m = {}, add = c => { for (const k in c) m[k] = Math.max(m[k] || 0, c[k]); };
    G.buildings.forEach(b => { if (S.unlocked["bld:" + b.id]) add(costOf(S, b)); });
    G.techs.forEach(q => { if (S.unlocked["tech:" + q.id] && !q.repeat && !techDone(S, q)) add(q.cost); }); // (a repeatable tech is a sink for what is spare, not something to save for)
    for (const k in m) m[k] = Math.min(m[k] * 1.15, capOf(S, k) * 0.3); // 15%: automation wants a 10% cushion before it spends
    return m;
}

function surplusFloor(S) { // what a surplus-only job (a trader) leaves alone: what the next buildings and techs still need, the next piece of land (with a cushion, as automation wants one), and five minutes of what settlers eat
    const f = tierFloor(S), land = claimCost(S);
    for (const k in land) f[k] = Math.max(f[k] || 0, Math.min(land[k] * 1.25, capOf(S, k) * 0.9));
    for (const k in G.pop.needs) f[k] = Math.max(f[k] || 0, S.pop * G.pop.needs[k] * 300);
    G.jobs.forEach(j => { if (j.surplusOnly || !j.inputs || !S.unlocked["job:" + j.id]) return; for (const k in j.inputs) f[k] = Math.max(f[k] || 0, Math.min(j.inputs[k] * 600, capOf(S, k) * 0.3)); }); // what the production chains that are open still feed on: a trader must not drain the charcoal a smith or glassblower is waiting for
    return f;
}
const jobStock = (S, j, k, flo) => j.surplusOnly ? Math.max(0, S.res[k] - (flo[k] || 0)) : S.res[k]; // how much of input k job j may use (flo: surplusFloor)

function flows(S, dt) { // what a settlement makes and uses per second; a mod can wrap or replace it (Settlement.override("flows", ...))
    return Settlement.run("flows", baseFlows, S, dt);
}

function baseFlows(S, dt) { // production/consumption per second for the next dt seconds
    const R = {}, harvest = {}, paid = {}, T = {}, hv = {}; // hv: what deposit jobs take out, per resource, for step() to cut back when the store is full
    let sfl = null; // surplusFloor, worked out only if a surplus-only job has workers
    let gMult = 0, oMult = 0, satSum = 0, satN = 0;
    G.resources.forEach(r => R[r.id] = { p: 0, c: 0 });
    for (const k in G.pop.needs) R[k].c += S.pop * G.pop.needs[k];
    const flo = (G.pop.tiers || []).some(t => S.unlocked["tier:" + t.id]) ? tierFloor(S) : {};
    (G.pop.tiers || []).forEach(t => { // wants beyond bare survival: an unlocked tier eats goods and pays out in proportion to how well they are supplied
        if (!S.unlocked["tier:" + t.id]) return;
        let e = 1;
        for (const k in t.needs) { const need = S.pop * t.needs[k] * dt; if (need > 0) e = Math.min(e, Math.max(0, S.res[k] - (flo[k] || 0)) / need); }
        e = Math.max(0, Math.min(1, e)); T[t.id] = e; satSum += e; satN++;
        for (const k in t.needs) R[k].c += S.pop * t.needs[k] * e;
        const fx = t.effects || {}, lack = t.lack || {};
        gMult += (fx.growth || 0) * e + (lack.growth || 0) * (1 - e);
        oMult += (fx.output || 0) * e + (lack.output || 0) * (1 - e);
    });
    (G.gauges || []).forEach(g => { const x = gaugeFx(S, g); gMult += x.growth; oMult += x.output; });
    gMult += eff(S, "growth"); oMult += eff(S, "output"); // policies and conditions
    const om = Math.max(0.2, 1 + oMult);
    G.resources.forEach(r => { if (r.spoil) R[r.id].c += S.res[r.id] * r.spoil / (1 + eff(S, "preserve", r.id)); }); // stock rots; preserve effects slow it
    G.buildings.forEach(b => { // upkeep: unpaid maintenance wears the building down (see step)
        const cnt = S.bld[b.id]; if (!cnt || !b.upkeep) return;
        let e = 1;
        for (const k in b.upkeep) { const need = cnt * b.upkeep[k] * dt; if (need > 0) e = Math.min(e, S.res[k] / need); }
        e = Math.min(1, e); paid[b.id] = e;
        for (const k in b.upkeep) R[k].c += cnt * b.upkeep[k] * e;
    });
    const RU = typeof roadUpkeep === "function" && G.map.roads && G.map.roads.upkeep, nRoad = RU ? roadUpkeep(S) : 0;
    if (nRoad) { // the roads in use need stone (G.map.roads.upkeep a tile); unpaid, they fall into disrepair like a building
        let e = 1; for (const k in RU) { const need = nRoad * RU[k] * dt; if (need > 0) e = Math.min(e, S.res[k] / need); }
        e = Math.min(1, e); paid.roads = e; for (const k in RU) R[k].c += nRoad * RU[k] * e;
    }
    if (typeof poolPeek === "function") (G.pools || []).forEach(d => { // soldiers and ships eat and wear out (pools.js readiness); unpaid, they are not ready
        const n = d.upkeep ? poolPeek(S, d.id).n : 0; if (!n) return;
        let e = 1; for (const k in d.upkeep) { const need = n * d.upkeep[k] * dt; if (need > 0) e = Math.min(e, S.res[k] / need); }
        e = Math.min(1, e); for (const k in d.upkeep) R[k].c += n * d.upkeep[k] * e;
    });
    const paidP = {};
    (G.policies || []).forEach(p => { // upkeep is per settler: a policy costs more to run in a bigger settlement
        if (!S.pol[p.id] || !p.upkeep) return;
        let e = 1;
        for (const k in p.upkeep) { const need = S.pop * p.upkeep[k] * dt; if (need > 0) e = Math.min(e, S.res[k] / need); }
        e = Math.min(1, e); paidP[p.id] = e;
        for (const k in p.upkeep) R[k].c += S.pop * p.upkeep[k] * e;
    });
    G.jobs.forEach(j => {
        const n = S.jobs[j.id]; if (!n) return;
        let e = 1; // efficiency: limited by input stock
        const sf = j.surplusOnly ? (sfl = sfl || surplusFloor(S)) : null;
        for (const k in j.inputs || {}) { const need = n * j.inputs[k] * dt; if (need > 0) e = Math.min(e, (sf ? jobStock(S, j, k, sf) : S.res[k]) / need); }
        e = Math.min(1, e);
        if (j.inputs && Object.keys(j.outputs).every(k => S.res[k] >= capOf(S, k) - 1e-6)) e = 0; // a processing job whose products are all at capacity stops, instead of burning inputs to make what would be thrown away
        const d = j.deposit && S.dep[j.deposit], wear = j.slots ? strength(S, j.slots.building) : 1;
        for (const k in j.outputs) {
            let o = n * j.outputs[k] * e * (1 + eff(S, "outputMult", k)) * om * wear * ((j.slots && commuteNet(S).eff[j.slots.building]) || 1) * (j.inputs && j.slots ? 1 + POWER_BOOST * powerNet(S).cover : 1);
            let kept = 1;
            if (d) { const dens = DEP[j.deposit].regrow ? (d.cap > 0 ? d.amt / d.cap : 0) : (d.amt > 0 ? 1 : 0); o = d.cap > 0 ? Math.min(o * dens * haul(S, j.deposit).open, d.amt / dt) : 0; harvest[j.deposit] = (harvest[j.deposit] || 0) + o; kept = haul(S, j.deposit).eff; (hv[k] = hv[k] || []).push([j.deposit, o, o * kept]); }
            R[k].p += o * kept;
        }
        for (const k in j.inputs || {}) R[k].c += n * j.inputs[k] * e;
    });
    return { R, harvest, hv, paid, paidP, T, gMult, oMult, mood: satN ? satSum / satN : 1 };
}

function foodFactor(S, R) { // how freely a settlement grows, 0 to 1: the food in store as seconds of what settlers eat (pop.fedFull seconds or more is full growth, pop.fedMin or fewer none), halved while food is being used faster than it is made
    const P = G.pop, need = S.pop * (P.needs.food || 0); if (!(need > 0)) return 1;
    const lo = P.fedMin ?? 0, hi = P.fedFull ?? 0; if (!(hi > lo)) return 1;
    let f = clamp01((S.res.food / need - lo) / (hi - lo));
    if (R && R.food && R.food.p - R.food.c < 0) f *= 0.5;
    return f;
}

function trimJobs(S) {
    for (let over = sum(S.jobs) - S.pop; over > 0; over--) {
        const k = Object.keys(S.jobs).reduce((a, b) => S.jobs[b] > S.jobs[a] ? b : a);
        if (!S.jobs[k]) break;
        S.jobs[k]--;
    }
}

function step(S, dt) { // one simulation step of any settlement; a mod can wrap or replace it (Settlement.override("step", ...)) and listen with "beforeStep" / "afterStep"
    Settlement.emit("beforeStep", S, dt); const r = Settlement.run("step", baseStep, S, dt); Settlement.emit("afterStep", S, dt); return r;
}

function baseStep(S, dt) {
    const { R, harvest, hv, paid, paidP, gMult, mood } = flows(S, dt);
    for (const k in hv) { // a deposit must not be worked down for output the store has no room for: whatever the stockpile cannot take this step is left in the ground (the deposit's share first; farms and the like keep theirs)
        const tot = hv[k].reduce((a, e) => a + e[2], 0); if (!(tot > 0)) continue;
        const ex = (R[k].p - R[k].c) - (capOf(S, k) - S.res[k]) / dt; if (ex <= 1e-9) continue;
        const keep = Math.max(0, 1 - ex / tot); hv[k].forEach(([d, h]) => { harvest[d] = Math.max(0, harvest[d] - h * (1 - keep)); });
    }
    G.resources.forEach(r => { const x = R[r.id]; S.res[r.id] = Math.max(0, Math.min(S.res[r.id] + (x.p - x.c) * dt, capOf(S, r.id))); });
    const U = G.upkeep || { decay: 0.002, repair: 0.01 };
    G.buildings.forEach(b => { // unpaid upkeep wears a building type down; paid upkeep repairs it
        if (!b.upkeep) return;
        if (!S.bld[b.id]) { delete S.cond[b.id]; return; }
        const c = S.cond[b.id] === undefined ? 1 : S.cond[b.id], e = paid[b.id] === undefined ? 1 : paid[b.id];
        const n = Math.max(0, Math.min(1, e < 0.999 ? c - U.decay * (1 - e) * dt : c + U.repair * dt));
        if (c >= 0.7 && n < 0.7) log(S, `${b.name} is falling into disrepair: it needs ${Object.keys(b.upkeep).map(k => RES[k].name.toLowerCase()).join(" / ")}.`, true);
        S.cond[b.id] = n;
    });
    if (paid.roads === undefined) delete S.cond.roads;
    else { // the roads' condition: the same decay and repair as a building, and the haul distances are worked out again as it moves
        const c = S.cond.roads === undefined ? 1 : S.cond.roads, e = paid.roads, n = Math.max(0, Math.min(1, e < 0.999 ? c - U.decay * (1 - e) * dt : c + U.repair * dt));
        if (c >= 0.7 && n < 0.7) log(S, "The roads are falling into disrepair: they need stone.", true);
        if (Math.round(n * 20) !== Math.round(c * 20)) RUN(S).hc = null; S.cond.roads = n;
    }
    const sig = gaugeSignals(S, { R, mood });
    (G.gauges || []).forEach(g => { const v = S.gauge[g.id], sp = (g.speed || 0.004) * dt; S.gauge[g.id] = clamp01(v + Math.max(-sp, Math.min(sp, gaugeTarget(S, g, sig) - v))); });
    updateEra(S);
    S.time += dt;
    (G.policies || []).forEach(p => { const st = S.pol[p.id]; if (!st) return; const e = paidP[p.id] === undefined ? 1 : paidP[p.id]; st.str = Math.max(0, Math.min(1, e < 0.999 ? st.str - 0.02 * dt * (1 - e) : st.str + 0.05 * dt)); });
    if (S.pol && Object.keys(S.pol).some(id => (polOf(id) || {}).effects && polOf(id).effects.some(e => e.type === "capacity"))) G.resources.forEach(r => { S.res[r.id] = Math.min(S.res[r.id], capOf(S, r.id)); }); // a fading capacity policy shrinks the cap after stock was clamped: clamp again so stock never sits over capacity
    if (S.mods.length) { S.mods.forEach(m => { m.left -= dt; }); S.mods.filter(m => m.left <= 0).forEach(m => { if (!RUN(S).quiet) log(S, `${m.icon} ${m.name} has passed.`); }); S.mods = S.mods.filter(m => m.left > 0); }
    if (!RUN(S).quiet && G.events && S.time >= S.nextEvent) { if (S.pop >= ((G.eventTiming || {}).minPop || 15)) rollEvent(S); const t = G.eventTiming || { min: 180, max: 480 }; S.nextEvent = S.time + t.min + rnd(S) * (t.max - t.min); }
    G.deposits.forEach(d => { // logistic regrowth; tiny floor so a depleted deposit can recover
        const s = S.dep[d.id], seed = Math.max(s.amt, 0.02 * s.cap);
        s.amt = Math.max(0, Math.min(s.cap, s.amt - (harvest[d.id] || 0) * dt + (s.cap > 0 ? d.regrow * seed * (1 - s.amt / s.cap) * dt : 0)));
    });
    if (S.pop > housing(S)) { // settlers without a roof drift away (demolishing homes has a cost)
        S.crowd = (S.crowd || 0) + (G.pop.overcrowdRate ?? 0.02) * dt;
        if (S.crowd >= 1) { S.crowd -= 1; if (S.pop > RUN(S).popFloor) { S.pop--; trimJobs(S); log(S, "A settler left: not enough housing.", true); } }
    } else S.crowd = 0;
    if (S.res.food <= 0 && S.pop > 0) { // deterministic: progress accumulates, no dice
        S.starve += G.pop.starveRate * dt;
        if (S.starve >= 1) { S.starve -= 1; if (S.pop > RUN(S).popFloor) { S.pop--; trimJobs(S); log(S, "Starvation! A settler has left the camp.", true); } }
    } else {
        S.starve = 0;
        if (S.pop < housing(S) && S.res.food >= G.pop.growthFoodMin) {
            S.growth += (G.pop.growthRate + (G.pop.birthRate || 0) * S.pop) * foodFactor(S, R) * dt * Math.max(0, 1 + gMult); // newcomers (growthRate) plus births in proportion to the people already here (birthRate), both held back by a thin food store
            for (let n = Math.ceil(dt); n > 0 && S.growth >= 1 && S.pop < housing(S); n--) { S.growth -= 1; S.pop++; log(S, "A new settler arrived at your camp.", true); } // at most one a second, however long the step
        }
        if (G.pop.deathRate && S.pop > 1) { // natural deaths in proportion to the population, more of them when health is poor; deterministic like starvation
            S.dying = (S.dying || 0) + G.pop.deathRate * S.pop * (1 + (G.pop.deathHealth || 0) * (1 - clamp01(S.gauge && Number.isFinite(S.gauge.health) ? S.gauge.health : 1))) * dt;
            for (let n = Math.ceil(dt); n > 0 && S.dying >= 1; n--) { S.dying -= 1; if (S.pop > RUN(S).popFloor) { S.pop--; trimJobs(S); S.deaths = (S.deaths || 0) + 1; } }
        }
    }
}

function rnd(S) { // small seeded generator (mulberry32) kept in the save, so a run's events are reproducible
    S.rng = (S.rng + 0x6D2B79F5) >>> 0; let t = S.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function addMod(S, id, m) { S.mods = S.mods.filter(x => x.id !== id); S.mods.push({ id, name: m.name, icon: m.icon || "", left: m.duration, effects: m.effects || [] }); }

function updateEra(S) { // the settlement's era (G.eras, each with the population that starts it): it only ever advances, so a bad winter does not take it back
    const E = G.eras; if (!E || !E.length) return;
    let e = S.era || 0; while (e + 1 < E.length && S.pop >= E[e + 1].pop) e++;
    if (e === (S.era || 0)) return;
    S.era = e; S.rev++; log(S, `${E[e].icon || "📜"} A new era: the ${E[e].name}. ${E[e].text || ""}`); checkUnlocks(S); // an era can open needs and policies
}

function eventWeight(S, ev) { // base weight, raised by a poor gauge, lowered by the techs, buildings and policies that guard against it
    let w = ev.weight ?? 1;
    (ev.risk || []).forEach(r => { const v = S.gauge[r.gauge]; w *= 1 + r.k * (1 - (Number.isFinite(v) ? v : 1)); });
    (ev.shield || []).forEach(sh => {
        if (sh.tech) { if (S.tech[sh.tech]) w *= sh.factor; }
        else if (sh.policy) { if (S.pol[sh.policy]) w *= sh.factor; }
        else if (sh.building) w *= 1 - Math.min(sh.max ?? 0.8, sh.per * (S.bld[sh.building] || 0));
    });
    return Math.max(0, w);
}

function rollEvent(S) {
    const c = G.events.filter(ev => (S.evCool[ev.id] || 0) <= S.time && met(S, ev.requires) && S.pop >= (ev.minPop || 0) && (S.era || 0) >= (ev.minEra || 0) && (S.era || 0) <= (ev.maxEra ?? 99)).map(ev => ({ ev, w: eventWeight(S, ev) })).filter(x => x.w > 0);
    const tot = c.reduce((a, x) => a + x.w, 0); if (!tot) return;
    let r = rnd(S) * tot; for (const x of c) { r -= x.w; if (r <= 0) return fireEvent(S, x.ev); }
    fireEvent(S, c[c.length - 1].ev);
}

function fireEvent(S, ev) {
    const per = Math.max(1, S.pop / 100), bits = [];
    if (ev.pop) { // fraction of the population; arrivals only fill free housing
        const d = ev.pop < 0 ? -Math.min(S.pop - 1, Math.round(S.pop * -ev.pop)) : Math.max(0, Math.min(Math.round(S.pop * ev.pop), housing(S) - S.pop));
        if (d) { S.pop += d; bits.push((d > 0 ? "+" : "") + d + " settlers"); if (d < 0) trimJobs(S); }
    }
    for (const k in ev.lose || {}) { const l = S.res[k] * ev.lose[k]; if (l >= 1) { S.res[k] -= l; bits.push("-" + fmt(l) + " " + RES[k].name.toLowerCase()); } }
    for (const k in ev.gain || {}) { const g = Math.min(capOf(S, k) - S.res[k], ev.gain[k] * per); if (g >= 1) { S.res[k] += g; bits.push("+" + fmt(g) + " " + RES[k].name.toLowerCase()); } }
    if (ev.wear) G.buildings.forEach(b => { if (b.upkeep && S.bld[b.id]) S.cond[b.id] = Math.max(0, (S.cond[b.id] === undefined ? 1 : S.cond[b.id]) - ev.wear); });
    if (ev.mod) addMod(S, ev.id, { icon: ev.icon, ...ev.mod });
    if (ev.sky) S.sky = { id: ev.id, kind: ev.sky.kind, t: S.time, dur: ev.sky.dur, seed: Math.floor(S.time * 7) % 100000 }; // what the sky does for a while (storm, snow, drought...): only drawn, see world.sky() in ui-map.js
    S.evCool[ev.id] = S.time + (ev.cooldown || 600); S.rev++;
    log(S, `${ev.icon} ${ev.name}: ${ev.text}${bits.length ? " (" + bits.join(", ") + ")" : ""}${ev.mod ? " " + ev.mod.name + " for " + dur(ev.mod.duration) + "." : ""}`);
}

function advance(S, now = Date.now()) { // turns real elapsed time into whole ticks; the part of a tick left over is carried to the next call
    const tick = G.meta.liveStepSec, elapsed = (now - S.lastTick) / 1000, capped = elapsed > G.meta.maxOfflineSec;
    const n = Math.floor((Math.min(elapsed, G.meta.maxOfflineSec) + tick * 0.1) / tick); // a timer that fires a little early still gets its tick
    if (n <= 0) { if (elapsed < -tick) S.lastTick = now; return false; } // the second case: the computer's clock was set back
    S.lastTick = capped ? now : S.lastTick + n * tick * 1000;
    const total = n * tick, away = total > 10, p0 = S.pop;
    let changed = false;
    if (!away) {
        RUN(S).quiet = false; RUN(S).popFloor = 0;
        for (let i = 0; i < n; i++) {
            runCommands(S);
            step(S, tick); Settlement.emit("tick", S, tick, false);
            changed = checkUnlocks(S) || changed;
            Settlement.emit("ticked", S, tick); // after the whole tick: where your automation acts
        }
        return changed;
    }
    runCommands(S);
    RUN(S).quiet = true; RUN(S).popFloor = Math.ceil(S.pop * 0.75); // away: at most a quarter can starve
    for (let left = total; left > 0;) { const dt = Math.min(G.meta.offlineStepSec, left); step(S, dt); Settlement.emit("tick", S, dt, true); left -= dt; }
    S.nextEvent = Math.max(S.nextEvent, S.time + 60); // no event the moment you come back
    Settlement.emit("away", S, total);
    RUN(S).quiet = false;
    log(S, `Welcome back. Simulated ${Math.round(total / 60)} min away; population ${S.pop >= p0 ? "+" : ""}${S.pop - p0}.`);
    return checkUnlocks(S);
}

function log(S, msg, spam) {
    if (spam && RUN(S).quiet) return;
    if (RUN(S).autoNote) msg = "Auto: " + msg;
    S.logs.unshift(`[${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}] ${msg}`);
    S.logs.length = Math.min(S.logs.length, 20);
    if (!RUN(S).quiet) Settlement.emit("log", S);
}

const RUNS = new WeakMap(); // per-settlement scratch that is never saved: cached hauling, and flags that shape how one step logs and starves
function RUN(st) { let r = RUNS.get(st); if (!r) RUNS.set(st, r = { quiet: false, popFloor: 0, hc: null, autoNote: false, queue: [], acted: false }); return r; }
