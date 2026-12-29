"use strict";
// War and diplomacy, version 2: land combat against a neighbour, and neighbours who decide for themselves when to fight and when to stop.
//
// THE FRONT. A war has a front only where the two lands touch. Each second the two sides are weighed:
//   force = militia per tile held + land strength (berthed, fed soldiers: pools.js militaryPower)
//   the DEFENDER's force counts x(war.defence); the side that declared the war is the aggressor.
// The front moves by speed x (mine - theirs) / (mine + theirs) per second, from -1 (they push you back) to +1 (you push them back). At either end the loser gives
// up its border tile nearest the other's centre (building razed; town centres and Town Halls can never be taken) and the front resets to 0. Both sides lose
// soldiers all the time in proportion to the other's strength (attrition x strength per second); militia is not a unit and never runs out.
// THE SEA: see seaStep (sea control, blockade of colony hauling, raids on the coast).
// A war only advances in live play (frozen while you are away), like the neighbours themselves. S.war[pid] is its record (saved): who declared it, tiles taken and
// lost, soldiers fallen and killed, and an event list (time, "took"/"lost", x, y) to study afterwards.
//
// DIPLOMACY. Every neighbour has an attitude to you (rival.rel, -1 to 1): trades warm it, shared borders and land you take cool it, and it drifts back to
// neutral. After a war there is a truce (war.truce seconds) when nobody may declare. Peace is two-sided: you propose it and the neighbour accepts or refuses; a
// neighbour that is losing may propose it to you (acceptPeace). A neighbour declares war on you only when its skill level allows (ai.levels[].aggro > 0),
// the game is past war.grace, your lands touch, there is no truce, and its policy says yes.
//
// THE POLICY SEAM. Every decision a neighbour makes about war goes through Settlement.policy.war, an object of four functions of one observation:
//   declare(obs) -> bool        should it declare war on you now?
//   acceptPeace(obs) -> bool    you proposed peace: does it accept?
//   suePeace(obs) -> bool       it is at war: should it propose peace?
//   armyShare(obs) -> 0..0.5    the share of its people it keeps as soldiers (its army is drafted from its workers up to this)
// obs is a flat object of numbers (WAR_OBS lists its keys in a fixed order; obsVector(obs) gives the same numbers as an array), built by warObs(S, rv) from what a
// neighbour could see. BASE_WAR_POLICY is the hand-written default. A smarter policy (a rule table, a neural network, something evolved by running many games
// headless with tests/soak.js-style harnesses) replaces it by assigning Settlement.policy.war; nothing else needs to change. Chance is hash(), seeded, so a
// game replays the same way.

const WARC = () => G.war || {};
const warOf = (S, pid) => (S.war && S.war[pid]) || null;
const atWar = (S, pid) => !!warOf(S, pid);
const warUnlocked = S => !!(S.unlocked && S.unlocked["bld:barracks"]); // war comes with soldiers: Militia drill
const protectedTile = t => (WARC().protect || ["center", "townhall"]).includes(t.b);
const truceLeft = (S, pid) => Math.max(0, ((S.truce || {})[pid] || 0) - S.time);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const relOf = rv => rv.rel || 0;
const relWord = v => v < -0.6 ? "hostile" : v < -0.2 ? "wary" : v < 0.2 ? "neutral" : v < 0.6 ? "friendly" : "warm";

function borderTiles(from, other) { // tiles of `other` that touch a tile of `from`
    const out = [];
    for (const k in other.own) { const t = other.own[k]; if (nb4.some(([dx, dy]) => from.own[K(t.x + dx, t.y + dy)])) out.push(t); }
    return out;
}

const forceOf = st => (WARC().militia ?? 0.04) * Object.keys(st.own).length + militaryPower(st, "land"); // what a settlement can field: militia from every tile, plus soldiers

const warPoolId = domain => { const d = (G.pools || []).find(q => q.role === "war" && q.domain === domain); return d ? d.id : (domain === "sea" ? "warships" : "soldiers"); }; // the war pool of a domain, by its data
function killUnits(st, n) { // soldiers die; returns how many did (a settlement cannot lose more than it has)
    if (n < 1 || typeof poolState !== "function") return 0;
    const p = poolState(st, warPoolId("land")), k = Math.min(n, p.n); p.n -= k; return k;
}

function killShips(st, n) { // warships are sunk; returns how many were (a fleet cannot lose more than it has)
    if (n < 1 || typeof poolState !== "function") return 0;
    const p = poolState(st, warPoolId("sea")), k = Math.min(n, p.n); p.n -= k; return k;
}

function transferTile(from, to, k) { // one tile changes hands: its building is razed, its deposits go with it
    const t = from.own[k]; if (!t) return null;
    const razed = t.b ? bOf(t.b).name : "";
    if (t.b) from.bld[t.b] = Math.max(0, (from.bld[t.b] || 0) - 1);
    delete from.own[k]; ownChanged(from);
    const tid = terrainAt(t.x, t.y);
    G.deposits.filter(q => dterr(q).includes(tid)).forEach(d => {
        const c = tileCap(d, t.x, t.y), s = from.dep[d.id];
        if (s) { const nc = Math.max(0, s.cap - c); s.amt = s.cap > 0 ? s.amt * nc / s.cap : 0; s.cap = nc; }
        const g = to.dep[d.id]; if (g) { g.cap += c; g.amt += c; }
    });
    to.own[k] = { x: t.x, y: t.y, b: null }; ownChanged(to); WS.owner.set(k, { pid: to.pid || 0, t: to.own[k] });
    RUN(from).hc = null; RUN(to).hc = null; from.rev++; to.rev++; trimJobs(from); trimJobs(to);
    return { x: t.x, y: t.y, razed };
}

const nearest = (tiles, c) => tiles.reduce((b, t) => (!b || Math.abs(t.x - c.x) + Math.abs(t.y - c.y) < Math.abs(b.x - c.x) + Math.abs(b.y - c.y) ? t : b), null);

// A war keeps a series for the stats page: every 30 s of play a row [time, front x100, my force, their force, fallen, killed, taken, lost, sea control x100]. It is thinned (every second row dropped) when it gets long, so a long war keeps its whole shape.
const WAR_ROWS = 240, WAR_LOG_ROWS = 100, WAR_LOG = 12;
const thinRows = (rows, max) => { while (rows.length > max) rows = rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1); return rows; };
function warSeries(S, w, dt) {
    w.sn = (w.sn || 0) + dt; if (w.sn < 30) return; w.sn = 0;
    w.series = w.series || []; w.series.push([Math.round(S.time), Math.round(w.p * 100), Math.round(w.A), Math.round(w.D), w.fallen, w.killed, w.taken, w.lost, Math.round((w.sea || 0) * 100)]);
    if (w.series.length > WAR_ROWS) w.series = thinRows(w.series, WAR_ROWS / 2 + 1);
}

// --- the sea ---
// SEA CONTROL. Warships fight for the sea whether or not the lands touch. w.sea runs from -1 (they hold the sea) to +1 (you do) and moves by war.sea.speed x
// (mine - theirs) / (mine + theirs) per second, where each side's number is its berthed, fed warships (pools.js militaryPower "sea"); with no ships on either side it
// drifts back to 0. Whoever holds the sea (a side's own number is |w.sea|) does two things to the other:
//   BLOCKADE: the other's colony haul link (colonyLink) is cut by |w.sea| x war.sea.blockade (S.blockade, kept for both sides by refreshBlockade).
//   RAIDS: past war.sea.raidMin, every war.sea.raidEvery seconds a raid razes the building on one of the other's coastal tiles (never a town centre or Town Hall)
//   and carries off war.sea.loot of each of its stockpiles. A raid never takes the tile.
const SEAC = () => WARC().sea || {};
function coastal(t) { return nb4.some(([dx, dy]) => { const T = TD[terrainAt(t.x + dx, t.y + dy)]; return !!(T && T.water); }); }

function refreshBlockade(S) { // each side's link is cut by the other's grip on the sea
    const B = SEAC().blockade ?? 0.6; let mine = 0;
    (S.rivals || []).forEach(rv => { const w = warOf(S, rv.id); rv.st.blockade = w ? Math.max(0, w.sea || 0) * B : 0; if (w) mine = Math.max(mine, Math.max(0, -(w.sea || 0)) * B); });
    S.blockade = mine;
}

function raid(S, w, rv, byMe) { // false if there was nothing to hit
    const victim = byMe ? rv.st : S, taker = byMe ? S : rv.st;
    const targets = Object.keys(victim.own).map(k => victim.own[k]).filter(t => t.b && !protectedTile(t) && coastal(t)); if (!targets.length) return false;
    const t = targets[Math.floor(hash(Math.floor(S.time), 61 + (byMe ? 1 : 0), S.seed) * targets.length) % targets.length];
    const name = bOf(t.b).name; victim.bld[t.b] = Math.max(0, (victim.bld[t.b] || 0) - 1); takeFrom(t);
    const loot = SEAC().loot ?? 0.02; G.resources.forEach(r => { const amt = (victim.res[r.id] || 0) * loot; if (amt > 0) { victim.res[r.id] -= amt; taker.res[r.id] = Math.min(capOf(taker, r.id), (taker.res[r.id] || 0) + amt); } });
    RUN(victim).hc = null; victim.rev++; trimJobs(victim);
    if (byMe) { w.raided = (w.raided || 0) + 1; warNote(S, w, "raid", t.x, t.y); rv.rel = clamp(relOf(rv) - 0.1, -1, 1); log(S, `🚢 Your warships raided ${rv.name}'s coast (${t.x}, ${t.y}): its ${name} was razed and some of its goods carried off.`, true); }
    else { w.raidedOn = (w.raidedOn || 0) + 1; warNote(S, w, "raided", t.x, t.y); log(S, `🚢 ${rv.name}'s warships raided your coast (${t.x}, ${t.y}): your ${name} was razed and some goods were carried off.`, true); }
    Settlement.emit("changed", S); return true;
}

function seaStep(S, w, rv, dt) {
    const C = SEAC(), mine = typeof militaryPower === "function" ? militaryPower(S, "sea") : 0, their = typeof militaryPower === "function" ? militaryPower(rv.st, "sea") : 0, sp = (C.speed ?? 0.015) * dt;
    if (mine > 0 && their > 0) { // fleets that meet bleed in proportion to the other's strength, as armies do: two fleets of ten ships lose about one ship each every five minutes (war.sea.attrition)
        const att = C.attrition ?? 0.00004; w.accSA = (w.accSA || 0) + att * their * dt; w.accSD = (w.accSD || 0) + att * mine * dt;
        const a = Math.floor(w.accSA), d = Math.floor(w.accSD); w.accSA -= a; w.accSD -= d;
        if (a) { const n = killShips(S, a); w.shipsLost = (w.shipsLost || 0) + n; if (n) log(S, `⚓ ${n > 1 ? n + " of your warships were" : "One of your warships was"} sunk fighting ${rv.name}\'s fleet.`, true); }
        if (d) { const n = killShips(rv.st, d); w.shipsSunk = (w.shipsSunk || 0) + n; if (n) log(S, `⚓ Your fleet sank ${n > 1 ? n + " of " : "one of "}${rv.name}\'s warships.`, true); }
    }
    w.sea = clamp((w.sea || 0) + (mine + their > 0 ? sp * (mine - their) / (mine + their) : -Math.sign(w.sea || 0) * Math.min(Math.abs(w.sea || 0), sp * 0.5)), -1, 1);
    refreshBlockade(S);
    const min = C.raidMin ?? 0.5; if (Math.abs(w.sea) < min) { w.rt = 0; return; }
    w.rt = (w.rt || 0) + dt; if (w.rt < (C.raidEvery ?? 240)) return;
    raid(S, w, rv, w.sea > 0); w.rt = 0; // (a raid that finds nothing to hit still uses up the wait)
}

function seaNote(S, rv, w) { // a line for the Diplomacy block
    const mine = Math.round(militaryPower(S, "sea")), their = Math.round(militaryPower(rv.st, "sea")), c = Math.round((w.sea || 0) * 100);
    if (!mine && !their && !c) return "";
    return ` Sea: ${c >= 0 ? "+" : ""}${c}% (+ is yours), fleets ${mine} v ${their}.${c > 0 && S.rivals && rv.st.blockade ? ` Their colony hauling is cut by ${Math.round(rv.st.blockade * 100)}%.` : ""}${c < 0 && S.blockade ? ` Yours is cut by ${Math.round(S.blockade * 100)}%.` : ""} Raids made ${w.raided || 0}, suffered ${w.raidedOn || 0}. Ships sunk ${w.shipsSunk || 0}, lost ${w.shipsLost || 0}.`;
}

function warNote(S, w, type, x, y) { w.ev.push([Math.round(S.time), type, x, y]); if (w.ev.length > 200) w.ev.shift(); } // the record of who took what and when

// --- starting and ending wars ---

function startWar(S, pid, by) { // by: 0 when you declared it, else the neighbour's pid
    const rv = S.rivals && S.rivals[pid - 1]; if (!rv || atWar(S, pid)) return false;
    S.war = S.war || {};
    S.war[pid] = { since: Math.round(S.time), by, p: 0, accA: 0, accD: 0, taken: 0, lost: 0, fallen: 0, killed: 0, A: 0, D: 0, contact: false, mil: !!rv.st.auto.military, ev: [], series: [], sn: 0, offer: false, refused: -1e9 };
    const L = (rv.ledger = rv.ledger || { wars: 0, byThem: 0, taken: 0, lost: 0, fallen: 0, killed: 0, warTime: 0 }); L.wars++; if (by) L.byThem++; // L: totals of its finished wars (the current one is S.war[pid])
    rv.st.auto.military = true; // it raises an army
    S.offers = (S.offers || []).filter(o => o.pid !== pid);
    S.rev++; Settlement.emit("changed", S); return true;
}

function declareWar(S, pid) { // you declare war on a neighbour
    const rv = S.rivals && S.rivals[pid - 1];
    if (!rv || atWar(S, pid) || !warUnlocked(S) || truceLeft(S, pid) > 0) return false;
    if (!startWar(S, pid, 0)) return false;
    rv.rel = clamp(relOf(rv) - 0.3, -1, 1); log(S, `⚔️ You declared war on ${rv.name}.`, true); return true;
}

function makePeace(S, pid) { // ends a war at once (both sides have agreed, see proposePeace and acceptPeace) and starts a truce
    const w = warOf(S, pid), rv = S.rivals && S.rivals[pid - 1]; if (!w) return false;
    if (rv) rv.st.auto.military = w.mil; // back to what its skill level says
    if (rv && rv.ledger) { const L = rv.ledger; L.taken += w.taken; L.lost += w.lost; L.fallen += w.fallen; L.killed += w.killed; L.warTime += Math.round(S.time - w.since); }
    S.warLog = S.warLog || []; S.warLog.push({ pid, name: rv ? rv.name : "a neighbour", since: w.since, until: Math.round(S.time), by: w.by, taken: w.taken, lost: w.lost, fallen: w.fallen, killed: w.killed, raided: w.raided || 0, raidedOn: w.raidedOn || 0, ev: w.ev, series: thinRows(w.series || [], WAR_LOG_ROWS) }); // the finished war stays on record for the stats page
    if (S.warLog.length > WAR_LOG) S.warLog.shift();
    delete S.war[pid]; refreshBlockade(S); S.truce = S.truce || {}; S.truce[pid] = S.time + (WARC().truce ?? 900); S.rev++;
    log(S, `🕊️ Peace with ${rv ? rv.name : "a neighbour"}: ${w.taken} tile${w.taken === 1 ? "" : "s"} taken, ${w.lost} lost, ${w.fallen} of your soldiers fell, ${w.killed} of theirs.`, true);
    Settlement.emit("changed", S); return true;
}

function proposePeace(S, pid) { // you ask for peace: the neighbour decides by its policy (and takes a minute before it will listen again if it refuses)
    const w = warOf(S, pid), rv = S.rivals && S.rivals[pid - 1]; if (!w || !rv) return false;
    if (w.offer) return makePeace(S, pid); // it had already proposed it
    if (S.time - w.refused < 60) return false;
    if (warPolicy().acceptPeace(warObs(S, rv))) return makePeace(S, pid);
    w.refused = S.time; log(S, `${rv.name} refuses peace.`); Settlement.emit("changed", S); return false;
}

const acceptPeace = (S, pid) => { const w = warOf(S, pid); return !!(w && w.offer) && makePeace(S, pid); }; // the neighbour proposed it

// --- the front ---

function warStep(S, pid, dt) {
    const w = S.war[pid], rv = S.rivals[pid - 1], W = WARC();
    if (!rv) { delete S.war[pid]; return; }
    seaStep(S, w, rv, dt);
    warSeries(S, w, dt);
    const theirs = borderTiles(S, rv.st); // their tiles touching mine
    w.contact = theirs.length > 0;
    if (!w.contact) { w.p = 0; return; } // no common border, no land front (the sea war goes on, above)
    const bonus = W.defence ?? 1.5, mine = forceOf(S) * (w.by ? bonus : 1), their = forceOf(rv.st) * (w.by ? 1 : bonus); // the one who did not declare the war defends
    w.A = mine; w.D = their;
    if (mine + their <= 0) return;
    w.p = clamp(w.p + (W.speed ?? 0.02) * (mine - their) / (mine + their) * dt, -1, 1);
    const att = W.attrition ?? 0.0015; w.accA += att * their * dt; w.accD += att * mine * dt; // each side bleeds in proportion to the other's strength
    const a = Math.floor(w.accA), d = Math.floor(w.accD); w.accA -= a; w.accD -= d;
    if (a) w.fallen += killUnits(S, a);
    if (d) w.killed += killUnits(rv.st, d);
    if (w.p >= 1) {
        w.p = 0; const t = nearest(theirs.filter(x => !protectedTile(x)), S.center);
        if (!t) return;
        const r = transferTile(rv.st, S, K(t.x, t.y)); w.taken++; warNote(S, w, "took", r.x, r.y); rv.rel = clamp(relOf(rv) - 0.15, -1, 1);
        log(S, `⚔️ Your soldiers took a tile from ${rv.name} (${r.x}, ${r.y})${r.razed ? ` and razed its ${r.razed}` : ""}.`, true); Settlement.emit("changed", S);
    } else if (w.p <= -1) {
        w.p = 0; const t = nearest(borderTiles(rv.st, S).filter(x => !protectedTile(x)), rv.st.center);
        if (!t) return;
        const r = transferTile(S, rv.st, K(t.x, t.y)); w.lost++; warNote(S, w, "lost", r.x, r.y);
        log(S, `⚔️ ${rv.name} took a tile from you (${r.x}, ${r.y})${r.razed ? ` and razed your ${r.razed}` : ""}.`, true); Settlement.emit("changed", S);
    }
}

// --- what a neighbour sees, and decides ---

const WAR_OBS = ["aggro", "contact", "attitude", "myForce", "yourForce", "myTiles", "yourTiles", "ratio", "atWar", "front", "warAge", "truce", "age", "refusedAgo"];

function warObs(S, rv) { // a neighbour's view of you, as plain numbers ("my" is the neighbour, "your" is you). front is from the neighbour's side: + when it is winning.
    const pid = rv.id, w = warOf(S, pid), L = (typeof aiLevels === "function" ? aiLevels() : [])[typeof aiLevelOf === "function" ? aiLevelOf(S) : 0] || {};
    const my = forceOf(rv.st), your = forceOf(S), bonus = WARC().defence ?? 1.5; // ratio is how far ahead the neighbour is of your defended force, as it sees it: weak security (the gauge) makes you look like easy prey, down to 0.6x of your force at security 0, and strong security leaves you at full strength
    return { aggro: L.aggro || 0, contact: w ? (w.contact ? 1 : 0) : (rv.contact ? 1 : 0), attitude: relOf(rv), myForce: my, yourForce: your, myTiles: Object.keys(rv.st.own).length, yourTiles: Object.keys(S.own).length,
        ratio: my / Math.max(1e-6, your * bonus * (0.6 + 0.4 * (S.gauge ? S.gauge.security ?? 1 : 1))), atWar: w ? 1 : 0, front: w ? -w.p : 0, warAge: w ? S.time - w.since : 0, truce: truceLeft(S, pid), age: S.time, refusedAgo: w ? S.time - w.refused : 1e9 };
}
const obsVector = obs => WAR_OBS.map(k => obs[k]);

const BASE_WAR_POLICY = { // the hand-written default
    declare(o) { // a neighbour that is allowed to be aggressive, in contact, ahead of your defences and not fond of you, now and then attacks
        const W = WARC(); if (!o.aggro || !o.contact || o.atWar || o.truce > 0 || o.age < (W.grace ?? 3600) || o.myForce < (W.minArmy ?? 5)) return false;
        const need = 2.4 - 0.65 * o.aggro; // how far ahead it wants to be: 1.75x of your defended force at Sharp, 1.1x at Ruthless
        return o.ratio >= need && (o.aggro >= 2 || o.attitude < 0.2);
    },
    acceptPeace(o) { // it takes peace when it is not winning: you are ahead on the front or in force, or the war has dragged on
        return o.front <= 0.15 || o.ratio < 0.7 || (o.warAge > (WARC().weary ?? 1200) && o.front < 0.5);
    },
    suePeace(o) { return o.front < -0.5 && o.warAge > 120; }, // it proposes peace when it is clearly losing
    armyShare(o) { // the share of its people it keeps as soldiers: aggressive ones always keep some, a touching border and a stronger you call for more, and war for most
        let s = 0.03 * o.aggro + (o.contact ? 0.03 : 0) + (o.atWar ? 0.08 : 0);
        if (o.yourForce > o.myForce) s *= 1.5; // a threat
        if (o.aggro && o.contact && !o.atWar) s += 0.05 * o.aggro * clamp(1 - o.ratio / (2.4 - 0.65 * o.aggro), 0, 1); // an aggressive neighbour that touches you and is far behind your defences keeps arming until it is within reach (up to 0.1 more at Ruthless), instead of staying too small to ever attack
        return Math.min(s, 0.25);
    }
};
const warPolicy = () => { const P = (Settlement.policy = Settlement.policy || {}); P.war = Object.assign({}, BASE_WAR_POLICY, P.war || {}); return P.war; };

function diplomacyStep(S, dt) { // every few seconds: attitudes drift, contact is noted, and each neighbour decides whether to declare or sue for peace
    const W = WARC(); S.dipClock = (S.dipClock || 0) + dt; if (S.dipClock < (W.dipEvery ?? 5)) return;
    const step = S.dipClock; S.dipClock = 0; const pol = warPolicy();
    S.rivals.forEach(rv => {
        const pid = rv.id, w = warOf(S, pid);
        rv.contact = w ? w.contact : borderTiles(S, rv.st).length > 0;
        const o0 = warObs(S, rv); // shared borders breed distrust (more so the more aggressive the neighbour), and any attitude drifts back to neutral
        rv.rel = clamp(relOf(rv) * (1 - 0.002 * step) - (rv.contact && !w ? 0.0002 * (1 + o0.aggro) * step : 0), -1, 1);
        const o = warObs(S, rv); rv.st.view = Object.assign({ tx: S.center.x, ty: S.center.y }, o); // what the neighbour's own automation can see of you (its army policy reads it)
        if (w) { if (!w.offer && pol.suePeace(o)) { w.offer = true; log(S, `🕊️ ${rv.name} proposes peace.`, true); Settlement.emit("changed", S); } return; }
        if (o.truce > 0 || !o.aggro) return;
        if (hash(Math.floor(S.time), 51 + pid, S.seed) < 0.25 && pol.declare(o) && startWar(S, pid, pid)) { log(S, `⚔️ ${rv.name} has declared war on you!`, true); }
    });
}

Settlement.on("tick", (S, dt, away) => { // only live play fights, and only the player's settlement holds wars
    if (away || S.pid || !S.rivals) return;
    if (S.war) Object.keys(S.war).forEach(pid => warStep(S, +pid, dt));
    diplomacyStep(S, dt);
});
