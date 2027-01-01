"use strict";
// Automation: the planners a player can switch on, and what AI neighbours run all the time.

// THE TUNING TABLE. Every threshold, cushion and weight the planners below use, in one place, with the value they have always had. A game can override any of them
// in gamedata.json under automation.tune, and one settlement can override them again in S.tune (an AI personality's "tune" in ai.personalities is copied there), so
// planners can differ by temperament, and a calibration or evolution run has one flat set of numbers to search. AT(S, "name") reads one.
const AUTO_TUNE = {
    cushion: 1.1,           // spend only with this much of the price in hand (a building, a technology, a policy, housing)
    policyCoverSec: 600,    // a policy's upkeep must be covered for this many seconds from stock, or by income
    fullAt: 0.98,           // a stockpile at this share of its capacity counts as full
    slackNorm: 0.5, slackThin: 0.05, // surplus a full job must show before workers are released from it (slackThin: nobody idle and something is short)
    surplusFrac: 0.15,      // ...and the share of consumption that surplus must also exceed
    trimEvery: 10,          // seconds between releases from one job
    trimDiv: 20,            // a job gives up 1/trimDiv of its workers when its products are full
    releaseDiv: 3,          // a job starved of an input, or on an exhausted deposit, gives up 1/releaseDiv of its workers
    thinFrac: 0.25,         // a regrowing deposit below this share of its capacity is running thin
    assignBatch: 12,        // idle settlers are placed in batches of 1/assignBatch of those idle
    inputMin: 5,            // a job needs this much of each input in stock to take workers
    inputCapFrac: 0.5, inputCoverSec: 300, // a falling input below this share of capacity, and under this many seconds of work, is a shortage
    horizonSec: 15,         // how far ahead a shortfall is looked at when placing workers
    goalMult: 1.5,          // a purchase's wanted stock is this many times its price
    needWeight: 3, shortBonus: 0.5, // how strongly a falling essential need pulls workers
    trickleScore: 0.05,     // pull of a job making something nothing is asking for
    assignOutputBonus: 0.5, // how much a bigger output counts in a job's score
    feedLow: 0.3,           // an essential need is "running low" below this share of capacity (when also falling)
    tierAskSec: 300, tierAskCap: 0.5, tierAskMax: 600, // stock asked for a need that is open: seconds of it, capped by share of capacity and an absolute amount
    chainAskSec: 300, chainAskCap: 0.5, // stock asked for what a wanted good's jobs feed on
    storageFull: 0.97,      // a stockpile this full and still gaining wants more room
    depotMinEff: 0.75, depotMinGain: 0.05, // hauling efficiency below which a depot is looked at, and the gain it must give
    housingFoodMin: 40,     // housing waits while food is falling and under this much
    idleHold: 1, idleHoldMin: 1e9, // housing waits while this share of the settlement (and at least this many people) has nothing to do. Off as shipped: it cut idle hands but cost population early and gained nothing in 2 h soaks
    produceHardIdle: 2,     // with this many times the usual idle count, a wanted good that is short but rising still gets another workplace
    claimLand: 1, claimWater: -3, claimTownDist: 0.3, claimTownDistAI: 0.1, claimRoom: 0.25, claimContested: 1.5, claimMissingDeposit: 1.5, // weights of a tile when claiming
    claimGoalNear: 4, claimGoalReach: 3, claimGoalFall: 0.4, claimShore: 6, claimShoreFall: 0.4, aggroPull: 0.06,
    researchRefW: 3, researchCostDiv: 200, reachFrac: 0.3, // a technology's score is (refW x things it unlocks + its effects) / (1 + cost / costDiv); within reach means this share of each cost in hand
    produceIdleFrac: 0.05, produceIdleMin: 5, produceWantMult: 1.5, produceNetMin: 0.05, // idle hands that call for another workplace: this share of settlers (at least this many), a good below this multiple of what is wanted, and not gaining faster than this
    flowMin: 0.01,          // a production under this is none at all
    welfareCostDiv: 200, capacityCostDiv: 100 // how cost discounts a building's score
};
const AT = (S, k) => { const t = S && S.tune; if (t && t[k] !== undefined) return t[k]; const a = G.automation && G.automation.tune; return a && a[k] !== undefined ? a[k] : AUTO_TUNE[k]; };

function autoPolicy(S, R, rs) { // fill a policy group that has a free slot with the best-ranked policy that is affordable and sustainable; never replaces one you chose
    const cands = (G.policies || []).filter(p => S.unlocked["pol:" + p.id] && !S.pol[p.id] && !groupFull(S, p.group) && (p.rank || 0) > 0).sort((a, b) => b.rank - a.rank);
    for (const p of cands) {
        const ok = Object.keys(p.upkeep || {}).every(k => S.res[k] >= S.pop * p.upkeep[k] * AT(S, "policyCoverSec") || netOf(R, k) > S.pop * p.upkeep[k]); // ten minutes of upkeep in hand, or income that covers it
        if (ok && afford1(S, p.cost, AT(S, "cushion")) && keeps(S, p.cost, rs)) { RUN(S).autoNote = true; adopt(S, p.id); RUN(S).autoNote = false; return !!S.pol[p.id]; }
    }
    return false;
}

// Automation: for casual play. Runs on live ticks only (not while the game is closed). Assignment is checked every tick;
// building and claiming do at most one thing every 3 seconds and keep a spending reserve.
const autoCount = (S) => Object.values(S.bld).reduce((a, b) => a + b, 0) + S.claims;

const autoDo = (S, fn) => { const n = autoCount(S); RUN(S).autoNote = true; fn(); RUN(S).autoNote = false; return autoCount(S) > n; };

const yieldOf = (S, j) => { if (!j.deposit) return 1; const d = S.dep[j.deposit]; return DEP[j.deposit].regrow ? (d.cap > 0 ? d.amt / d.cap : 0) : (d.amt > 0 ? 1 : 0); };

const workersOn = (S, d) => G.jobs.reduce((w, j) => w + (j.deposit === d.id ? S.jobs[j.id] : 0), 0);

const sustain = (S, d) => { // workers a regrowing deposit can feed without being stripped bare: harvest at half density equals peak regrowth
    if (!d.regrow) return Infinity;
    const cap = S.dep[d.id].cap, j = G.jobs.find(x => x.deposit === d.id), rate = (j && j.outputs[d.resource]) || 1;
    return cap > 0 ? Math.max(1, Math.floor(d.regrow * cap / (2 * rate))) : 0;
};

// Boxed in with the next tile too dear: the resources that are short for it and arriving too slowly (over five minutes).
// Converters would otherwise eat them as fast as they come in, and the settlement could never grow again.
function boxedShort(S, R) {
    if (!claimOk(S) || freeTiles(S)) return [];
    const B = S.boxed || (S.boxed = { n: S.claims, t: S.time, slow: false }); // only step in when land has all but stopped: under 2 claims in the last quarter hour
    if (S.time - B.t >= 900) { B.slow = S.claims - B.n < 2; B.n = S.claims; B.t = S.time; }
    if (!B.slow) return [];
    const c = claimCost(S);
    return Object.keys(c).filter(k => S.res[k] < Math.min(c[k] * 1.6, capOf(S, k) * 0.95) && netOf(R, k) < c[k] / 300);
}
const feedsNeed = j => Object.keys(j.outputs).some(k => G.pop.needs[k]); // food makers are never stood down to save for land

function autoTrim(S) { // release a worker from an input-starved job or an over-staffed deposit so it can be reassigned elsewhere
    for (const d of G.deposits) { // finite deposit used up: its workers produce nothing
        if (d.regrow || S.dep[d.id].amt >= 1) continue;
        const j = G.jobs.find(x => x.deposit === d.id && S.jobs[x.id] > 0);
        if (j) { const n = Math.ceil(S.jobs[j.id] / AT(S, "releaseDiv")); S.jobs[j.id] -= n; S.rev++; RUN(S).autoNote = true; log(S, `released ${n} ${j.name}${n > 1 ? "s" : ""}: ${d.name} is exhausted.`); RUN(S).autoNote = false; return true; }
    }
    const R = flows(S, 1).R, flo = surplusFloor(S);
    // with nobody idle and something wanted still short, workers parked on full stockpiles are the only ones to move, so accept a thin surplus
    const slack = getIdle(S) === 0 && Object.entries(wants(S)).some(([k, v]) => S.res[k] < v && netOf(R, k) < 0.3) ? AT(S, "slackThin") : AT(S, "slackNorm");
    for (const k of boxedShort(S, R)) { // stand down half of the biggest job eating it
        const j = G.jobs.filter(x => x.inputs && x.inputs[k] && S.jobs[x.id] > 0 && !feedsNeed(x)).sort((a, b) => S.jobs[b.id] * b.inputs[k] - S.jobs[a.id] * a.inputs[k])[0];
        if (!j) continue;
        const n = Math.ceil(S.jobs[j.id] / 2); S.jobs[j.id] -= n; S.rev++; RUN(S).autoNote = true; log(S, `released ${n > 1 ? n : "a"} ${j.name}${n > 1 ? "s" : ""}: saving ${RES[k].name.toLowerCase()} for more land.`); RUN(S).autoNote = false; return true;
    }
    for (const j of G.jobs) { // everything this job makes is full and in surplus: let a twentieth of them go, at most every ten seconds, so a full stockpile that is about to be spent does not empty the job and refill it in a loop
        const ks = Object.keys(j.outputs);
        // a processing job with everything it makes full has stopped (see flows), so it shows no surplus; with nobody idle it is just parked workers
        const parked = slack < AT(S, "slackNorm") && j.inputs && ks.every(k => S.res[k] >= capOf(S, k) * AT(S, "fullAt"));
        if (S.jobs[j.id] > 1 && S.time - ((RUN(S).trimAt || {})[j.id] ?? -1e9) >= AT(S, "trimEvery") && (parked || ks.every(k => S.res[k] >= capOf(S, k) * AT(S, "fullAt") && netOf(R, k) > AT(S, "surplusFrac") * R[k].c + slack))) { const n = Math.ceil(S.jobs[j.id] / AT(S, "trimDiv")); (RUN(S).trimAt || (RUN(S).trimAt = {}))[j.id] = S.time; S.jobs[j.id] -= n; S.rev++; RUN(S).autoNote = true; log(S, `released ${n} ${j.name}${n > 1 ? "s" : ""}: ${ks.map(k => RES[k].name).join("/")} is full.`); RUN(S).autoNote = false; return true; }
    }
    for (const j of G.jobs) {
        if (S.jobs[j.id] > 0 && Object.keys(j.inputs || {}).some(k => jobStock(S, j, k, flo) < 1 && netOf(R, k) <= 0)) { // starved of an input: release a third at once (min 1), not one per tick
            const n = Math.max(1, Math.ceil(S.jobs[j.id] / AT(S, "releaseDiv"))); S.jobs[j.id] -= n; S.rev++; RUN(S).autoNote = true;
            log(S, `released ${n > 1 ? n : "a"} ${j.name}${n > 1 ? "s" : ""}: out of ${Object.keys(j.inputs).filter(k => jobStock(S, j, k, flo) < 1 && netOf(R, k) <= 0).map(k => RES[k].name).join("/")}.`); RUN(S).autoNote = false; return true;
        }
    }
    for (const d of G.deposits) {
        const n = workersOn(S, d); if (!d.regrow || n < 2) continue;
        const s0 = S.dep[d.id], thin = s0.cap > 0 && s0.amt / s0.cap < AT(S, "thinFrac");
        if (n <= sustain(S, d) + 1 && !thin) continue;
        const j = G.jobs.filter(x => x.deposit === d.id && S.jobs[x.id] > 0).sort((a, b) => S.jobs[b.id] - S.jobs[a.id])[0];
        S.jobs[j.id]--; S.rev++; RUN(S).autoNote = true; log(S, `released a ${j.name}: ${d.name} is running thin.`); RUN(S).autoNote = false; return true;
    }
    return false;
}

function autoAssign(S) { // put idle settlers where something is actually needed: low food first, then whatever the next purchases lack
    let did = false, idle = getIdle(S);
    const flo = surplusFloor(S);
    while (idle > 0) { // each pass re-plans, then moves a batch (a twelfth of the idle) so thousands of idle settlers cost a dozen passes, not thousands
        const R = flows(S, 1).R, want = wants(S), saving = boxedShort(S, R); let best = null, top = 0, bestNeed = Infinity;
        G.jobs.forEach(j => {
            if (!S.unlocked["job:" + j.id] || S.jobs[j.id] >= slotCap(S, j)) return;
            if (j.deposit && !(S.dep[j.deposit].cap > 0 && S.dep[j.deposit].amt > 1)) return;
            if (j.inputs && !feedsNeed(j) && saving.some(k => j.inputs[k])) return;
            if (j.deposit && DEP[j.deposit].regrow && workersOn(S, DEP[j.deposit]) >= sustain(S, DEP[j.deposit])) return; // more hands would only strip the deposit
            if (Object.keys(j.inputs || {}).some(k => jobStock(S, j, k, flo) < AT(S, "inputMin") || (netOf(R, k) < 0 && S.res[k] < AT(S, "inputCapFrac") * capOf(S, k) && S.res[k] < AT(S, "inputCoverSec") * j.inputs[k] * (S.jobs[j.id] + 1)))) return; // would stand idle, or deepen a shortage of its input (a stock that covers five minutes of work is fine)
            let score = 0, need = Infinity;
            Object.keys(j.outputs).forEach(k => {
                let w, nd = Infinity;
                if (G.pop.needs[k]) { const lvl = Math.min(1, S.res[k] / capOf(S, k)); w = ((1 - lvl) + (netOf(R, k) < 0 ? AT(S, "shortBonus") : 0)) * AT(S, "needWeight"); if (lvl >= AT(S, "fullAt")) w = 0; }
                else {
                    const goal = (want[k] || 0) * AT(S, "goalMult"), gap = goal - S.res[k] - AT(S, "horizonSec") * netOf(R, k); // what is still missing 15 s from now at the present rate
                    w = goal > 0 ? Math.max(0, gap / goal) : AT(S, "trickleScore"); if (S.res[k] >= capOf(S, k) * AT(S, "fullAt")) w = 0;
                    if (goal > 0) nd = Math.ceil(Math.max(0, gap) / (AT(S, "horizonSec") * j.outputs[k] * Math.max(0.05, yieldOf(S, j))));
                }
                const sc = w * fmul(S, k) * (1 + AT(S, "assignOutputBonus") * j.outputs[k] * yieldOf(S, j) * (j.deposit ? haul(S, j.deposit).eff : 1));
                if (sc > score) { score = sc; need = nd; }
            });
            if (score > top) { top = score; best = j; bestNeed = need; }
        });
        if (!best) break;
        let room = slotCap(S, best) - S.jobs[best.id];
        if (best.deposit && DEP[best.deposit].regrow) room = Math.min(room, sustain(S, DEP[best.deposit]) - workersOn(S, DEP[best.deposit]));
        for (const k in best.inputs || {}) room = Math.min(room, Math.max(1, Math.floor(S.res[k] / (AT(S, "inputCoverSec") * best.inputs[k])) - S.jobs[best.id])); // inputs that cover five minutes of work
        const k = Math.max(1, Math.min(idle, room, bestNeed, Math.ceil(idle / AT(S, "assignBatch")))); // never more hands than the shortfall needs
        S.jobs[best.id] += k; idle -= k; did = true;
    }
    if (did) S.rev++;
    return did;
}

const netOf = (R, k) => R[k].p - R[k].c;

// affordable with a spending cushion of f times the price, but never asking for more than the stockpile can hold
const afford1 = (S, c, f) => Object.entries(c).every(([k, v]) => S.res[k] >= v && S.res[k] >= Math.min(v * f, capOf(S, k) * AT(S, "fullAt")));

const keeps = (S, c, reserve) => Object.entries(c).every(([k, v]) => S.res[k] - v >= (reserve[k] || 0));

function addReserve(S, reserve, c, R) { // earmark a pending purchase, unless it is out of reach (then don't stall everything else)
    if (!Object.keys(c).every(k => S.res[k] >= c[k] * AT(S, "reachFrac") || netOf(R, k) > AT(S, "flowMin"))) return;
    for (const k in c) reserve[k] = Math.max(reserve[k] || 0, c[k]);
}

function autoFeed(S, R) { // an essential need is draining: move a worker from the biggest unrelated job to a job that makes it
    for (const k of Object.keys(G.pop.needs)) {
        if (netOf(R, k) >= 0 || S.res[k] > AT(S, "feedLow") * capOf(S, k)) continue;
        const gain = j => j.outputs[k] * (j.deposit ? haul(S, j.deposit).eff : 1);
        const makers = G.jobs.filter(j => j.outputs[k] && S.unlocked["job:" + j.id] && S.jobs[j.id] < slotCap(S, j) && (!j.deposit || (S.dep[j.deposit].cap > 0 && S.dep[j.deposit].amt > 1))).sort((a, b) => gain(b) - gain(a));
        const from = G.jobs.filter(j => !j.outputs[k] && S.jobs[j.id] > 0).sort((a, b) => S.jobs[b.id] - S.jobs[a.id])[0];
        if (!makers.length || !from) continue;
        S.jobs[from.id]--; S.jobs[makers[0].id]++; S.rev++;
        RUN(S).autoNote = true; log(S, `moved a ${from.name} to ${makers[0].name}: ${RES[k].name} is running low.`); RUN(S).autoNote = false; return true;
    }
    return false;
}

function foodPlan(S, R) { // food is draining and no job has a free slot: the cheapest building that adds slots for a job making it
    for (const k of Object.keys(G.pop.needs)) {
        if (netOf(R, k) >= 0 || S.res[k] > AT(S, "feedLow") * capOf(S, k)) continue;
        const slotted = G.jobs.filter(j => j.slots && j.outputs[k]);
        if (slotted.some(j => S.unlocked["job:" + j.id] && S.jobs[j.id] < slotCap(S, j))) continue;
        const cand = G.buildings.filter(b => b.auto !== false && S.unlocked["bld:" + b.id] && canPlace(S, b) && slotted.some(j => j.slots.building === b.id && (!j.deposit || S.dep[j.deposit].cap > 0))).sort((x, y) => sum(costOf(S, x)) - sum(costOf(S, y)));
        if (cand[0]) return { b: cand[0], cost: costOf(S, cand[0]) };
    }
    return null;
}

function expandOf(S) { // the settlement's expansion level (automation.expansion): how readily automation buys land. Unset means the default level, which is the original behaviour
    const E = (G.automation && G.automation.expansion) || {}, L = E.levels || [];
    return L[Math.max(0, Math.min(L.length - 1, S.autoExpand ?? E.default ?? 1))] || {};
}

function claimOk(S) { // automation buys land while the price is cheap, and past that only while the economy could pay it off within claimPayMin minutes (both scaled by the expansion level)
    const c = claimCost(S), X = expandOf(S);
    if (sum(c) <= sum(G.land.cost) * ((G.automation && G.automation.claimMaxMult) || 12) * (X.price ?? 1)) return true;
    const R = flows(S, 1).R, secs = ((G.automation && G.automation.claimPayMin) || 10) * 60 * (X.payback ?? 1), idle = getIdle(S);
    const potential = k => G.jobs.reduce((m, j) => { // what idle settlers could add: the best job making k, limited by its free slots and what its deposit sustains
        if (!j.outputs[k] || !S.unlocked["job:" + j.id] || j.inputs) return m;
        const room = Math.min(idle, slotCap(S, j) - S.jobs[j.id], j.deposit && DEP[j.deposit].regrow ? sustain(S, DEP[j.deposit]) : Infinity);
        return Math.max(m, Math.max(0, room) * j.outputs[k]);
    }, 0);
    return Object.keys(c).every(k => S.res[k] >= c[k] || (netOf(R, k) + potential(k)) * secs >= c[k] - S.res[k]);
}

const fmul = (S, k) => [0.25, 1, 3][(S.autoFocus || {})[k] ?? 1]; // player's resource focus: low / normal / high

function wants(S) { // the biggest single purchase of each resource that is currently on offer
    const m = {}, add = c => { for (const k in c) m[k] = Math.max(m[k] || 0, c[k]); };
    if (claimOk(S)) add(claimCost(S)); G.buildings.forEach(b => { if (S.unlocked["bld:" + b.id]) add(costOf(S, b)); });
    G.techs.forEach(q => { if (S.unlocked["tech:" + q.id] && !techDone(S, q)) add(techCost(S, q)); });
    if (typeof workNeeds === "function") add(workNeeds(S)); // an unfinished Great Work stage is demand too
    const req = c => { if (!c) return; (c.all || c.any || []).forEach(req); if (c.resource !== undefined) m[c.resource] = Math.max(m[c.resource] || 0, c.gte); };
    G.buildings.forEach(b => { if (!S.unlocked["bld:" + b.id]) req(b.requires); }); // e.g. stone for a storehouse that is still locked
    G.techs.forEach(q => { if (!S.unlocked["tech:" + q.id] && !techDone(S, q)) req(q.requires); }); // e.g. hides for a technology that is still locked: without this, nothing ever builds the trapper's hut
    (G.pop.tiers || []).forEach(t => { // a need that is open is something settlers will eat: ask for a few minutes of it, so idle hands go and make what the settlement lives on
        if (!S.unlocked["tier:" + t.id]) { req(t.requires); return; } // a need still locked: ask for what unlocks it, so nothing waits for a bakery or a chandler no plan will ever build
        for (const k in t.needs || {}) m[k] = Math.max(m[k] || 0, Math.min(S.pop * t.needs[k] * AT(S, "tierAskSec"), capOf(S, k) * AT(S, "tierAskCap"), AT(S, "tierAskMax")));
    });
    for (let pass = 0; pass < 3; pass++) G.jobs.forEach(j => { // and whatever the jobs that make a wanted good feed on
        if (!j.inputs || !S.unlocked["job:" + j.id] || !Object.keys(j.outputs).some(k => m[k] > 0)) return;
        for (const k in j.inputs) m[k] = Math.max(m[k] || 0, Math.min(j.inputs[k] * AT(S, "chainAskSec"), capOf(S, k) * AT(S, "chainAskCap")));
    });
    return m;
}

function storageNeeds(S, R) { // stockpiles that are full and wasting while still small next to what is being bought, or too small for the next claim
    const w = wants(S), need = new Set();
    G.resources.forEach(r => { const k = r.id; if (S.unlocked["res:" + k] && w[k] && capOf(S, k) < ((G.automation && G.automation.storageWantMult) || 3) * w[k] && S.res[k] >= capOf(S, k) * AT(S, "storageFull") && netOf(R, k) > AT(S, "flowMin")) need.add(k); });
    if ((S.auto || {}).claim && claimOk(S)) { const cc = claimCost(S); for (const k in cc) if (cc[k] > capOf(S, k)) need.add(k); }
    return need;
}

function depotPlan(S) { // workers are hauling over long distances: a depot building that clearly improves it
    const workers = d => G.jobs.reduce((w, j) => w + (j.deposit === d.id ? S.jobs[j.id] : 0), 0);
    if (!G.deposits.some(d => workers(d) > 0 && haul(S, d.id).eff < AT(S, "depotMinEff"))) return null;
    const score = () => G.deposits.reduce((a, d) => a + haul(S, d.id).eff * (1 + workers(d)), 0);
    let best = null, topGain = AT(S, "depotMinGain");
    G.buildings.filter(b => b.auto !== false && S.unlocked["bld:" + b.id] && b.effects.some(e => e.type === "depot")).forEach(b => {
        const t = bestTile(S, b.id); if (!t) return;
        const before = score(); putOn(t, b.id); RUN(S).hc = null; const gain = score() - before; takeFrom(t); RUN(S).hc = null;
        if (gain > topGain) { topGain = gain; best = b; }
    });
    return best;
}

function storagePlan(S, R) { // capacity for full stockpiles first, then a depot if hauling is poor
    return capacityPlan(S, R) || depotPlan(S);
}

function capacityPlan(S, R) { // the best capacity building for the stockpiles that need it
    const need = storageNeeds(S, R); if (!need.size) return null;
    let best = null, top = 0;
    G.buildings.forEach(b => {
        if (b.auto === false || !S.unlocked["bld:" + b.id]) return;
        const val = b.effects.filter(e => e.type === "capacity" && (e.resource === "*" || need.has(e.resource))).reduce((a, e) => a + e.value * (e.resource === "*" ? need.size : 1), 0);
        if (!val) return;
        const sc = val / (1 + sum(costOf(S, b)) / AT(S, "capacityCostDiv")); if (sc > top) { top = sc; best = b; }
    });
    return best;
}

function autoHousing(S, reserve) { // build the best affordable housing when the village is full and food can support growth
    if (S.pop < housing(S) || S.res.food < G.pop.growthFoodMin) return false;
    if (getIdle(S) > Math.max(AT(S, "idleHoldMin"), S.pop * AT(S, "idleHold"))) return false; // people with nothing to do: workplaces (and land for them) come before more houses
    const f = flows(S, 1).R.food; if (f.p - f.c < 0 && S.res.food < AT(S, "housingFoodMin")) return false;
    const gain = b => b.effects.filter(e => e.type === "housing").reduce((a, e) => a + e.value, 0);
    let best = null, top = 0;
    G.buildings.forEach(b => {
        if (b.auto === false || !S.unlocked["bld:" + b.id] || !gain(b) || !canPlace(S, b)) return;
        const c = costOf(S, b); if (!afford1(S, c, AT(S, "cushion")) || !keeps(S, c, reserve)) return;
        const sc = gain(b) / (1 + sum(c) / AT(S, "capacityCostDiv")); if (sc > top) { top = sc; best = b; }
    });
    return best ? autoDo(S, () => build(S, best.id)) : false;
}

function frontier(S) { // the distinct tiles this settlement could claim right now
    const seen = new Set();
    owned(S).forEach(t => nb4.forEach(([dx, dy]) => { const x = t.x + dx, y = t.y + dy; if (claimable(S, x, y)) seen.add(K(x, y)); }));
    return [...seen];
}
function autoClaim(S, force, reserve) { // when building space runs out, or a wanted deposit is missing or thin, claim the most useful neighbouring tile
    reserve = reserve || {};
    if (!force && !claimOk(S)) return false;
    const goal = new Set(), wnt = wants(S); // terrains whose deposits we want more of
    G.deposits.forEach(d => {
        const e = S.dep[d.id], w = workersOn(S, d);
        const thin = d.regrow && e.cap > 0 && w >= 2 && (e.amt / e.cap < 0.5 || (w >= sustain(S, d) && S.res[d.resource] < 1.5 * (wnt[d.resource] || 0)));
        const missing = (e.cap === 0 || (!d.regrow && e.amt < 1)) && S.res[d.resource] < 1.5 * (wnt[d.resource] || 0) && G.jobs.some(j => j.deposit === d.id);
        if (thin || missing) dterr(d).forEach(t => goal.add(t));
    });
    const shore = seaShore(S); // Colonise by sea wants a port but none of your land touches the sea: claim toward the shore
    const ai = S.pid > 0; // a neighbour also keeps its frontier open: a settlement that lets itself be boxed in has nowhere left to grow
    const open = ai ? frontier(S).length : Infinity, cramped = open < ((G.ai && G.ai.minFrontier) || 12);
    const X = expandOf(S); // the expansion level sets how many spare building tiles to keep in hand, and how much cash to hold beyond the price
    if (!force && !goal.size && !cramped && !shore && owned(S).filter(t => isFree(t) && !TD[terrainAt(t.x, t.y)].water).length >= (X.spare ?? 2)) return false;
    const c = claimCost(S); if (!afford1(S, c, force ? 1 : (X.margin ?? 1.5)) || !keeps(S, c, reserve)) return false;
    const toward = (x, y) => { // how close is the nearest tile of a wanted terrain (0 = this one)
        if (!goal.size) return 99;
        for (let r = 0; r <= 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && goal.has(terrainAt(x + dx, y + dy))) return r;
        return 99;
    };
    let best = null, top = -Infinity; const tw = towns(S), tf = travelFrom(S, tw); // claims lean towards the nearest town, so a colony grows around its own Town Hall
    owned(S).forEach(t => nb4.forEach(([dx, dy]) => {
        const x = t.x + dx, y = t.y + dy; if (!claimable(S, x, y)) return;
        const tid = terrainAt(x, y), td = TD[tid], d0 = toward(x, y);
        let room = 0, contested = 0; // AI only: unclaimed land beyond this tile, and whether someone else already holds a neighbour of it
        if (ai) { for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) if (ex || ey) { const k2 = K(x + ex, y + ey); if (!WS.owner.has(k2) && !TD[terrainAt(x + ex, y + ey)].water) room++; } nb4.forEach(([ex, ey]) => { const o = WS.owner.get(K(x + ex, y + ey)); if (o && o.pid !== S.pid) contested = 1; }); }
        const ap = ai && S.view && S.aiP && S.aiP.aggro && S.time > ((G.war || {}).grace ?? 5400) / 2 ? S.aiP.aggro * AT(S, "aggroPull") * (Math.abs(x - S.view.tx) + Math.abs(y - S.view.ty)) : 0; // an aggressive neighbour grows towards you, once the early game is past
        const sc = (td.water ? AT(S, "claimWater") : AT(S, "claimLand")) - ap - (tf(t) + moveCost1(x, y)) * (ai ? AT(S, "claimTownDistAI") : AT(S, "claimTownDist")) + room * AT(S, "claimRoom") + contested * AT(S, "claimContested") * ((S.aiP && S.aiP.contest) ?? 1) + (G.deposits.some(d => dterr(d).includes(tid) && S.dep[d.id].cap === 0) ? AT(S, "claimMissingDeposit") : 0) + (d0 === 0 ? AT(S, "claimGoalNear") : Math.max(0, AT(S, "claimGoalReach") - AT(S, "claimGoalFall") * d0)) + (shore ? Math.max(0, AT(S, "claimShore") - AT(S, "claimShoreFall") * dist({ x, y }, shore)) : 0);
        if (sc > top) { top = sc; best = [x, y]; }
    }));
    if (!best) return false;
    const done = autoDo(S, () => claimAt(S, best[0], best[1]));
    if (done && shore && nb4.some(([dx, dy]) => TD[terrainAt(best[0] + dx, best[1] + dy)].naval)) S.own[K(best[0], best[1])].hold = true; // a shore tile claimed for a port: keep it free
    return done;
}

function autoResearch(S, R, reserve) { // research the affordable technology that unlocks the most, cheapest first
    const refs = id => { // how many still-locked things are waiting on this tech
        let n = 0; const has = c => !!c && (c.tech === id || (c.all || c.any || []).some(has));
        [["bld:", G.buildings], ["job:", G.jobs], ["res:", G.resources], ["tech:", G.techs]].forEach(([p, list]) => list.forEach(x => { if (has(x.requires) && !(p === "tech:" ? techLvl(S, x.id) : S.unlocked[p + x.id])) n++; }));
        return n;
    };
    const cands = G.techs.filter(q => S.unlocked["tech:" + q.id] && !techDone(S, q)).map(q => ({ q, cost: techCost(S, q) })).map(({ q, cost }) => ({ q, cost, sc: (refs(q.id) * AT(S, "researchRefW") + (q.effects || []).length) / (1 + sum(cost) / AT(S, "researchCostDiv")) })).sort((a, b) => b.sc - a.sc);
    for (const { q, cost } of cands) { // best first; one that is out of reach (a cost nothing is producing) must not block the cheaper ones behind it
        if (afford1(S, cost, AT(S, "cushion")) && keeps(S, cost, reserve)) { const was = techLvl(S, q.id); RUN(S).autoNote = true; research(S, q.id); RUN(S).autoNote = false; return techLvl(S, q.id) > was; }
        if (!q.repeat && Object.keys(cost).every(k => S.res[k] >= cost[k] * AT(S, "reachFrac") || netOf(R, k) > AT(S, "flowMin"))) { addReserve(S, reserve, cost, R); return false; } // within reach: save up for it (a repeatable tech only ever takes what is spare)
    }
    return false;
}

function producePlan(S, R) { // build what a wanted resource, or a locked technology, is waiting on
    const w = wants(S), keys = Object.keys(w).sort((a, b) => ((S.autoFocus || {})[b] ?? 1) - ((S.autoFocus || {})[a] ?? 1));
    const plan = (k, depth) => { // a building that lets some job make k, or make an input of that job
        if (depth > 4) return null;
        for (const j of G.jobs.filter(x => x.outputs[k])) {
            const bid = j.slots ? j.slots.building : (j.requires && j.requires.building) || null;
            if (bid && S.bld[bid] === 0) { if (S.unlocked["bld:" + bid] && canPlace(S, bOf(bid))) return bOf(bid); continue; }
            for (const ki of Object.keys(j.inputs || {})) if (S.res[ki] < AT(S, "inputMin") && R[ki].p <= AT(S, "flowMin")) { const r = plan(ki, depth + 1); if (r) return r; }
        }
        return null;
    };
    const viable = (b, depth) => { // a building whose cost needs something nobody makes can never be bought: build the maker of it first, or skip this building, so it can't block every other plan
        if (depth > 3) return null;
        const c = costOf(S, b);
        for (const k in c) {
            if (S.res[k] >= c[k] || R[k].p > AT(S, "flowMin")) continue;
            const pb = plan(k, 0); return pb && pb.id !== b.id ? viable(pb, depth + 1) : null;
        }
        return b;
    };
    for (const k of keys) { if (!R[k] || S.res[k] >= w[k] || R[k].p > AT(S, "flowMin")) continue; const b = plan(k, 0), v = b && viable(b, 0); if (v) return { b: v }; }
    // technologies still locked behind a building count (e.g. a second farm)
    const terms = c => !c ? [] : c.all || c.any ? (c.all || c.any).flatMap(terms) : c.building !== undefined && S.bld[c.building] < c.gte ? [c.building] : [];
    for (const q of G.techs) { if (S.unlocked["tech:" + q.id]) continue; for (const bid of terms(q.requires)) if (S.unlocked["bld:" + bid] && canPlace(S, bOf(bid))) { const v = viable(bOf(bid), 0); if (v) return { b: v }; } }
    const idleCall = Math.max(AT(S, "produceIdleMin"), S.pop * AT(S, "produceIdleFrac")), hardIdle = getIdle(S) > idleCall * AT(S, "produceHardIdle");
    if (getIdle(S) > idleCall && !((S.auto || {}).claim && claimOk(S) && (expandOf(S).spare ?? 2) >= 4)) for (const k of keys) { // (an Expansive or Land-hungry settlement spends on land first) hands with nothing to do and a wanted good still short: the job that makes it is out of slots, so build another of its building
        if (!R[k] || S.res[k] >= w[k] * AT(S, "produceWantMult") || (netOf(R, k) > AT(S, "produceNetMin") && !hardIdle)) continue;
        for (const j of G.jobs) {
            if (!j.outputs[k] || !j.slots || !S.unlocked["job:" + j.id] || S.jobs[j.id] < slotCap(S, j)) continue;
            if (Object.keys(j.inputs || {}).some(ki => S.res[ki] < 5)) continue; // starved of an input: more slots would not help
            const b = bOf(j.slots.building); if (!S.unlocked["bld:" + b.id] || !canPlace(S, b)) continue;
            const v = viable(b, 0); if (v) return { b: v };
        }
    }
    return null;
}

function buyBuilding(S, b, reserve, R) { // build it if affordable, otherwise earmark its cost so lower priorities do not spend it
    const c = costOf(S, b);
    if (afford1(S, c, AT(S, "cushion")) && keeps(S, c, reserve)) return autoDo(S, () => build(S, b.id));
    addReserve(S, reserve, c, R); return false;
}

function waterPlan(S) { // while homes go dry, the widest-reaching water source that can be paid for now, else a well to save for
    const net = waterNet(S); if (net.homes < 4 || net.cover >= 0.9) return null;
    const can = ["aqueduct", "water_tower", "well"].map(bOf).filter(b => b && S.unlocked["bld:" + b.id] && (!canPlace(S, b) || reaches(S, b, net.dry, waterRadius)));
    return can.find(b => canPlace(S, b) && afford1(S, costOf(S, b), AT(S, "cushion"))) || can[can.length - 1] || null;
}

function reaches(S, b, dry, radius) { const t = bestTile(S, b.id); return !!t && dry.some(h => dist(h, t) <= radius(b.id)); } // no second wheel where it would serve nobody new

function powerPlan(S) { // while workshops stand unpowered, a wheel or a mill
    const net = powerNet(S); if (net.shops < 3 || net.cover >= 0.75) return null;
    const can = ["waterwheel", "windmill"].map(bOf).filter(b => b && S.unlocked["bld:" + b.id] && canPlace(S, b) && reaches(S, b, net.dry, powerRadius));
    return can.find(b => afford1(S, costOf(S, b), AT(S, "cushion"))) || can[can.length - 1] || null;
}

function welfarePlan(S) { // the building that best lifts the gauge whose target is furthest below its warning level
    const sig = gaugeSignals(S, flows(S, 1));
    let gauge = null, worst = 0;
    (G.gauges || []).forEach(g => { const gap = gaugeTarget(S, g, sig) - (g.warn ?? ((g.low || {}).at ?? 0.5) + 0.1); if (gap < worst) { worst = gap; gauge = g; } });
    if (!gauge) return null;
    let best = null, top = 0;
    G.buildings.filter(b => b.auto !== false && S.unlocked["bld:" + b.id] && canPlace(S, b)).forEach(b => {
        const gain = b.effects.reduce((a, e) => a + (e.type === "gauge" && e.resource === gauge.id ? e.value : 0), 0), sc = gain / (1 + sum(costOf(S, b)) / AT(S, "welfareCostDiv"));
        if (sc > top) { top = sc; best = b; }
    });
    return best;
}

function seaPlan(S) { // the shore worth settling by sea: it gives a deposit you have none of (or a thin share of), or you are running out of land on foot; within the price the expansion level allows
    const X = expandOf(S), cap = sum(G.land.cost) * ((G.automation && G.automation.claimMaxMult) || 12) * (X.price ?? 1) * 1.5, mine = {};
    owned(S).forEach(t => { const tid = terrainAt(t.x, t.y); G.deposits.forEach(d => { if (dterr(d).includes(tid)) mine[d.id] = (mine[d.id] || 0) + 1; }); });
    const cramped = frontier(S).length < 6, eager = (X.spare ?? 2) >= 4; let best = null, top = 0; // eager (Expansive and up): any shore with deposits is worth a boat; otherwise only for a deposit you lack, or when cramped
    seaReach(S).forEach(e => {
        const tid = terrainAt(e.x, e.y); let sc = 0;
        G.deposits.forEach(d => { if (dterr(d).includes(tid)) sc += mine[d.id] ? 1 / (1 + mine[d.id]) : 4; });
        if (!sc || (sc < 4 && !cramped && !eager)) return;
        sc -= 0.03 * e.dist;
        if (sc > top) { const tg = seaTarget(S, e.x, e.y); if (tg && sum(tg.cost) <= cap) { top = sc; best = tg; } }
    });
    return best;
}

const portBuildings = S => G.buildings.filter(b => b.auto !== false && S.unlocked["bld:" + b.id] && b.effects.some(e => e.type === "port"));
const portTime = S => !berths(S, colonyPool()) && ((expandOf(S).spare ?? 2) >= 4 || frontier(S).length < 6); // no port yet, and it is time for one: land runs short on foot, or at once from the Expansive level up

function portPlan(S) { // the cheapest port you could build now on a shore tile of your own, when it is time for one
    if (!portTime(S)) return null;
    let best = null, bc = Infinity;
    portBuildings(S).forEach(b => { if (!canPlace(S, b)) return; const c = sum(b.cost); if (c < bc) { bc = c; best = b; } });
    return best;
}

function shoreTarget(S) { // the nearest free shore tile to your centre (a ring search, kept until it is taken)
    const R = RUN(S), free = (x, y) => !S.own[K(x, y)] && !WS.owner.has(K(x, y)) && !TD[terrainAt(x, y)].water && TD[terrainAt(x, y)].buildable !== false && nb4.some(([dx, dy]) => TD[terrainAt(x + dx, y + dy)].naval);
    if (R.shoreT && free(R.shoreT.x, R.shoreT.y)) return R.shoreT;
    const c = S.center; R.shoreT = null;
    for (let r = 1; r <= 40 && !R.shoreT; r++) for (let dx = -r; dx <= r && !R.shoreT; dx++) for (let dy = -r; dy <= r; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; if (free(c.x + dx, c.y + dy)) { R.shoreT = { x: c.x + dx, y: c.y + dy }; break; } }
    return R.shoreT;
}

function seaShore(S) { // with Colonise by sea on and a port wanted but no shore of your own to put it on, the shore tile to head for: autoClaim leans its claims that way
    if (!(S.auto || {}).sea || typeof berths !== "function" || !portTime(S) || !portBuildings(S).length || portBuildings(S).some(b => canPlace(S, b))) return null;
    return shoreTarget(S);
}

function townPlan(S) { // a shore worth founding a colony town on: Navigation is known, there is room under the limit (automation.towns), the settlement is big enough and short of land at home
    const T = (G.automation && G.automation.towns) || {};
    if (!S.unlocked["bld:townhall"] || towns(S).length - 1 >= (T.max ?? 2) || S.pop < (T.minPop ?? 40)) return null;
    const X = expandOf(S); if (!(frontier(S).length < 6 || (X.spare ?? 2) >= 4)) return null;
    const mine = {}; owned(S).forEach(t => { const tid = terrainAt(t.x, t.y); G.deposits.forEach(d => { if (dterr(d).includes(tid)) mine[d.id] = (mine[d.id] || 0) + 1; }); });
    let best = null, top = 0; // the shore with the most deposits (a deposit you lack counts most), not too far to sail; the Town Hall's price is part of the cost
    seaReach(S).forEach(e => {
        const tid = terrainAt(e.x, e.y); let sc = 0;
        G.deposits.forEach(d => { if (dterr(d).includes(tid)) sc += mine[d.id] ? 1 / (1 + mine[d.id]) : 4; });
        sc -= 0.03 * e.dist; if (sc <= top || sc < 1) return;
        const tg = seaTarget(S, e.x, e.y, true); if (tg) { top = sc; best = tg; }
    });
    return best;
}

// Land villages: with room under the town limit, pick a spot with good deposits well away from every town, claim a line of tiles out to it, found a Town Hall and lay a road back.
// S.village = { x, y } while claiming towards a site, { road: [x, y] } while the road is still to be paid for.
function villageSite(S) { // the unowned spot just beyond the Town Hall spacing with the most deposits round it (one you lack counts most), nearer the capital preferred
    const b = bOf("townhall"), tw = towns(S), c = S.center; let best = null, top = 0;
    for (let dy = -18; dy <= 18; dy++) for (let dx = -18; dx <= 18; dx++) {
        const p = { x: c.x + dx, y: c.y + dy }, d = townDist(tw, p); if (d <= b.spacing || d > b.spacing + 5 || WS.owner.has(K(p.x, p.y)) || TD[terrainAt(p.x, p.y)].water || !allowed(b, p.x, p.y)) continue;
        let sc = 0;
        for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const tid = terrainAt(p.x + i, p.y + j); for (const q of G.deposits) if (dterr(q).includes(tid)) sc += S.dep[q.id].cap ? 0.1 : 1; }
        sc -= 0.3 * dist(p, c); if (sc > top) { top = sc; best = { x: p.x, y: p.y }; }
    }
    return best;
}

function villageStep(S, R, rs) {
    const T = (G.automation && G.automation.towns) || {}; let v = S.village;
    if (v && v.road) { // pay for the road home when it can be afforded
        const home = [S.center], p = roadRoute(S, v.road[0], v.road[1], home); if (!p) { delete S.village; return false; }
        if (!afford1(S, p.cost, 1.5) || !keeps(S, p.cost, rs)) return false;
        spend(S, p.cost); p.tiles.forEach(t => { t.r = 1; }); S.rev++; RUN(S).hc = null; delete S.village; Settlement.emit("changed", S); return true;
    }
    if (!T.land || !S.unlocked["bld:townhall"] || towns(S).length - 1 >= (T.max ?? 2) || S.pop < (T.minPop ?? 40)) return false;
    const b = bOf("townhall");
    if (canPlace(S, b)) { // there is land far enough out: found the town
        const before = new Set(towns(S).map(p => K(p.x, p.y))); if (!buyBuilding(S, b, rs, R)) return false;
        const t = towns(S).find(p => !before.has(K(p.x, p.y))); if (t) S.village = { road: [t.x, t.y] }; return true;
    }
    if (!v) { if (S.time < (S.villageWait || 0)) return false; v = villageSite(S); if (!v) { S.villageWait = S.time + 600; return false; } S.village = v; }
    const c = claimCost(S); if (!afford1(S, c, 1.5) || !keeps(S, c, rs)) return false;
    let best = null, bd = owned(S).reduce((m, t) => Math.min(m, Math.hypot(t.x - v.x, t.y - v.y)), Infinity); // only a claim that gets closer
    owned(S).forEach(t => nb4.forEach(([i, j]) => { const x = t.x + i, y = t.y + j, d = Math.hypot(x - v.x, y - v.y); if (d < bd && claimable(S, x, y)) { bd = d; best = [x, y]; } }));
    if (!best) { delete S.village; S.villageWait = S.time + 600; return false; } // the way is blocked, or we are there and it did not suit
    return autoDo(S, () => claimAt(S, best[0], best[1]));
}

function berthBuilding(S, id) { // the cheapest building you could place now that gives berths to this pool
    let best = null, bc = Infinity;
    G.buildings.forEach(b => { if (b.auto === false || !S.unlocked["bld:" + b.id] || !b.effects.some(e => e.type === "berths" && e.pool === id) || !canPlace(S, b)) return; const c = sum(b.cost); if (c < bc) { bc = c; best = b; } });
    return best;
}

function fleetStep(S, id, want, rs, R) { // grows a fleet pool towards want: a building with berths for it when there is no berth left, then one unit at a time
    if (typeof buildUnit !== "function") return false; // (pools.js is not loaded in every test)
    const d = poolDef(id), p = poolPeek(S, id); if (!d || p.n + p.q.length >= want) return false;
    if (p.n + p.q.length >= berths(S, id)) { const b = berthBuilding(S, id); return b ? buyBuilding(S, b, rs, R) : false; }
    if (p.q.length) return false;
    const crew = unitCrew(d), M = (G.automation && G.automation.military) || {};
    const draft = !!S.pid || atWarAny(S); // at war your army too (and a neighbour's always) is drafted from workers when there are no idlers; a neighbour's army is drafted from its workers when it has no idlers: the size of the army is its policy's decision (war.js armyShare)
    if (crew && !draft && getFree(S) < crew + (M.keepIdle ?? 3)) return false; // yours come from idle settlers; never strip the workforce
    for (const k in d.upkeep || {}) { // and only an army the stockpiles can feed: from a surplus, or from a stock that covers ten minutes of the whole army
        if (netOf(R, k) >= d.upkeep[k] * 1.2 || S.res[k] >= (p.n + p.q.length + 1) * d.upkeep[k] * 600) continue;
        return false;
    }
    return afford1(S, d.supply.cost, 1.5) && keeps(S, d.supply.cost, rs) ? buildUnit(S, id, draft) : false;
}

function autoTransport(S, R, rs) { // with colony towns, keep goods flowing home: transport boats up to what the colonies can use, and a harbour for their berths
    if (typeof colonyLink !== "function") return false;
    const n = overseasTowns(S).length; if (n < 1 || colonyLink(S) >= 1) return false;
    const want = n * (((G.land || {}).link || {}).maxBoats ?? 2); let acted = false;
    (G.pools || []).filter(p => p.role === "haul").forEach(d => { if (!acted) acted = fleetStep(S, d.id, want, rs, R); });
    return acted;
}

const atWarAny = S => !!S.war && Object.keys(S.war).length > 0;
function armyShare(S, M) { // the share of its people a settlement keeps as soldiers: yours is the setting (more while you are at war); a neighbour's is its policy's decision, from what it sees of you (war.js)
    if (!S.pid && atWarAny(S)) return Math.max(M.soldiersPerPop ?? 0.08, M.warShare ?? 0.15);
    if (!S.pid || typeof warPolicy !== "function") return M.soldiersPerPop ?? 0.08;
    return S.view ? Math.max(0, Math.min(0.5, warPolicy().armyShare(S.view))) : 0;
}

function autoMilitary(S, R, rs) { // an army and a fleet in proportion to the settlement: soldiers per head of population, warships for the home port and each colony town
    if (typeof buildUnit !== "function") return false;
    const M = (G.automation && G.automation.military) || {};
    for (const d of (G.pools || [])) {
        if (d.role !== "war" || !d.supply || d.supply.type !== "built") continue;
        const want = d.domain === "sea" ? (typeof ports === "function" && ports(S).length ? (M.shipsBase ?? 1) + (towns(S).length - 1) * (M.shipsPerColony ?? 1) : 0) : Math.floor((S.pop + (typeof crewOut === "function" ? crewOut(S) : 0)) * armyShare(S, M));
        if (want > 0 && fleetStep(S, d.id, want, rs, R)) return true;
    }
    return false;
}

function autoSea(S, R, rs) { // colonise by sea: build the first port when it is time, then keep transport boats for any colony towns and, with somewhere worth settling (a town site first), build a boat (one at a time) and send it, paying out of what higher priorities are not saving for
    if (typeof seaReach !== "function") return false;
    if (!berths(S, colonyPool())) { const pb = portPlan(S); return pb ? buyBuilding(S, pb, rs, R) : false; } // no shore of your own yet: autoClaim heads for it (seaShore)
    if (autoTransport(S, R, rs)) return true;
    const tg = townPlan(S) || seaPlan(S); if (!tg) return false;
    const X = expandOf(S), d = poolDef(colonyPool()), pi = poolInfo(S, colonyPool()), m = X.margin ?? 1.5;
    if (pi.free > 0) { // a boat is waiting: sail if the price is covered, otherwise save up for it (within reach), so land on foot does not spend it first
        if (afford1(S, tg.cost, m) && keeps(S, tg.cost, rs)) return expedition(S, tg.x, tg.y, tg.town);
        if (Object.keys(tg.cost).every(k => S.res[k] >= tg.cost[k] * AT(S, "reachFrac") || netOf(R, k) > AT(S, "flowMin"))) addReserve(S, rs, tg.cost, R);
        return false;
    }
    return pi.queued === 0 && pi.n < pi.cap && afford1(S, d.supply.cost, m) && keeps(S, d.supply.cost, rs) ? buildBoat(S) : false;
}

const AUTO_KEYS = { food: "feed", storage: "storage", research: "research", production: "production", housing: "housing", welfare: "welfare", policy: "policy", land: "claim", sea: "sea", military: "military" };

// Students are spare hands. While a tenth of the settlement studies and a good people use has run out with every workshop staffed, add one, at most every 2 minutes.
function goodsShort(S, R, rs) {
    if (S.time < (S.goodsAt || 0) || (S.jobs.student || 0) < S.pop * 0.1) return false;
    for (const j of G.jobs) {
        if (!j.slots || !S.unlocked["job:" + j.id] || S.jobs[j.id] < slotCap(S, j) || !Object.keys(j.outputs).some(k => S.res[k] < 1 && R[k].c > 0)) continue;
        const b = bOf(j.slots.building); if (Object.keys(j.inputs || {}).some(k => S.res[k] < 5) || !S.unlocked["bld:" + b.id] || !canPlace(S, b) || !buyBuilding(S, b, rs, R)) continue;
        const n = Math.min(S.jobs.student, slotCap(S, j) - S.jobs[j.id]); S.jobs.student -= n; S.jobs[j.id] += n; S.goodsAt = S.time + 120; return true;
    }
    return false;
}
const AUTO_STEPS = {
    food: (S, R, rs) => { if (autoFeed(S, R)) return true; const f = foodPlan(S, R); return f ? buyBuilding(S, f.b, rs, R) : false; },
    storage: (S, R, rs, a) => { if (autoRoad(S, rs)) return true; const b = storagePlan(S, R); if (!b) return false; return canPlace(S, b) ? buyBuilding(S, b, rs, R) : !!a.claim && autoClaim(S, true, rs); },
    research: (S, R, rs) => autoResearch(S, R, rs),
    production: (S, R, rs) => { const w = powerPlan(S); if (w && buyBuilding(S, w, rs, R)) return true; const p = producePlan(S, R); return (p && buyBuilding(S, p.b, rs, R)) || goodsShort(S, R, rs); },
    housing: (S, R, rs, a) => { const w = waterPlan(S); if (w && (canPlace(S, w) ? buyBuilding(S, w, rs, R) : !!a.claim && autoClaim(S, true, rs))) return true; return autoHousing(S, rs); },
    welfare: (S, R, rs) => { const b = welfarePlan(S); return b ? buyBuilding(S, b, rs, R) : false; },
    policy: (S, R, rs) => autoPolicy(S, R, rs),
    land: (S, R, rs) => villageStep(S, R, rs) || autoClaim(S, false, rs),
    sea: (S, R, rs) => autoSea(S, R, rs),
    military: (S, R, rs) => autoMilitary(S, R, rs)
};

function autoOrder(S) { // the player's order first, then any categories they have not placed
    const mine = (S.autoOrder || []).filter(k => AUTO_KEYS[k]), def = (G.automation && G.automation.order) || Object.keys(AUTO_KEYS);
    const o = [...mine, ...def.filter(k => !mine.includes(k))];
    return (S.pid && S.view && S.view.atWar) || (!S.pid && !mine.length && atWarAny(S)) ? ["military", ...o.filter(k => k !== "military")] : o; // at war, an army comes before anything else (unless you have set your own order)
}

function runAuto(S, sim) { // live ticks only. Assignment every tick; purchases at most one every 3 s, in priority order, each keeping what higher ones are saving for.
    // sim: an AI neighbour, paced by its own game clock instead (everything, assignment included, once per 3 s of game time), so it can also play on in coarse steps while you are away
    if (sim) { if (S.time - (S.autoT ?? -99) < ((S.aiP && S.aiP.every) || 3) - 0.5) return false; S.autoT = S.time; } // S.aiP: a neighbour's skill (world.js), absent for the default level
    const a = S.auto || {}; let acted = false;
    if (!sim && !Object.values(a).some(Boolean)) return false; // nothing switched on
    if (a.idle && getIdle(S) > 0 && autoAssign(S)) acted = true;
    if (!sim) { if (S.time - (S.autoBuyT ?? -99) < 3) return acted; S.autoBuyT = S.time; } // paced by game time, so a replay buys at the same moments
    if (a.idle && autoTrim(S)) return true;
    const R = flows(S, 1).R, reserve = {};
    for (const cat of autoOrder(S)) { if (a[AUTO_KEYS[cat]] && AUTO_STEPS[cat](S, R, reserve, a)) return true; }
    return acted;
}

// Your own automation is part of the tick (neighbours are run by world.js).
Settlement.on("ticked", S => { if (runAuto(S)) RUN(S).acted = true; });
