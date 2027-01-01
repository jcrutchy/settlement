"use strict";
// Pressures: problems that grow with success, at one severity (S.pressure 0..3; unset, as in older saves, is Harmless). The first is pollution.
const PRESSURE_LEVELS = ["Harmless", "Gentle", "Harsh", "Brutal"], POLL_FOOD = [0, 0.15, 0.35, 0.6], POLL_HEALTH = [0, 0.08, 0.2, 0.35];
const pressureLevel = S => RUN(S).quiet ? Math.min(2, S.pressure || 0) : (S.pressure || 0); // while you are away nothing is worse than Harsh
const POLL = new WeakMap();
function pollution(S) { // { at: { "x,y": 0..1 }, homes, fields }: smoke from workshops, taken up by woodland, groves and the Great Forest. Redone every 10 s of game time.
    const key = sum(S.bld) + "|" + S.claims + "|" + Math.floor(S.time / 10) + "|" + !!(S.works && S.works.done.great_forest), had = POLL.get(S.own); if (had && had.key === key) return had;
    const at = {}, ts = Object.values(S.own), spread = (t, r, v) => { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const f = 1 - Math.hypot(i, j) / (r + 1); if (f <= 0) continue; const k = (t.x + i) + "," + (t.y + j), n = (at[k] || 0) + v * f; if (n > 0) at[k] = n; else delete at[k]; } };
    ts.forEach(t => { if (isWorkshop(t.b)) spread(t, 3, 0.25); });
    ts.forEach(t => { const e = t.b && t.b !== "center" && bOf(t.b).effects.find(q => q.type === "clean"); if (e) spread(t, e.value, -0.5); });
    const forest = S.works && S.works.done.great_forest ? 0.5 : 1;
    for (const k in at) { const [x, y] = k.split(",").map(Number); at[k] = Math.min(1, at[k]) * forest * (terrainAt(x, y) === "forest" ? 0.6 : 1); }
    const mean = list => list.length ? list.reduce((a, t) => a + (at[t.x + "," + t.y] || 0), 0) / list.length : 0;
    const farms = ts.filter(t => t.b === "farm"), homes = mean(ts.filter(t => isHome(t.b)));
    const net = { key, at, homes, fields: farms.length ? mean(farms) : homes }; POLL.set(S.own, net); return net;
}
const sickNow = S => (S.outbreak || 0) > S.time;
const pollHealth = S => S.pid || !S.pressure ? 0 : -(POLL_HEALTH[pressureLevel(S)] * Math.min(1, pollution(S).homes * 2) + (sickNow(S) ? 0.2 : 0));

// Droughts and wet seasons: the last 4 minutes of every 20 are a spell, known 2 minutes ahead. Worked out from the clock alone, so replays agree.
const SPELL_EVERY = 1200, SPELL_LEN = 240, SPELL_WARN = 120, DRY = [0, 0.15, 0.3, 0.45], WET = 0.15;
function spell(time) { // { kind: "drought" | "wet", now, in: seconds until it starts or ends }, or null
    const n = Math.floor(time / SPELL_EVERY), t = time - n * SPELL_EVERY, start = SPELL_EVERY - SPELL_LEN;
    if (t < start - SPELL_WARN) return null;
    return { kind: (n * 7 + 3) % 5 < 3 ? "drought" : "wet", now: t >= start, in: t >= start ? SPELL_EVERY - t : start - t };
}
function spellFood(S) { // what the weather does to food right now (1: nothing). Farms beside a river or lake, and the Great Aqueduct, soften a drought.
    const w = !S.pid && S.pressure ? spell(S.time) : null; if (!w || !w.now) return 1;
    if (w.kind === "wet") return 1 + WET;
    const farms = Object.values(S.own).filter(t => t.b === "farm"), watered = farms.length ? farms.filter(freshBy).length / farms.length : 0;
    return 1 - DRY[pressureLevel(S)] * (1 - watered) * (S.works && S.works.done.great_aqueduct ? 0.5 : 1);
}
Settlement.on("afterStep", (S, dt) => { // tell the player when one is coming and when it starts
    if (S.pid || !S.pressure) return;
    const w = spell(S.time), was = spell(S.time - dt); if (!w || (was && was.now === w.now)) return;
    const dry = w.kind === "drought";
    log(S, w.now ? (dry ? "Drought: the fields are drying out." : "A wet season: the crops are thriving.") : (dry ? "A drought is coming in two minutes. Fill the stores." : "A wet season is coming in two minutes."), dry);
});

Settlement.override("flows", (S, dt, next) => {
    const r = next(S, dt);
    if (r.R.food) r.R.food.p *= spellFood(S);
    if (!S.pid && S.pressure && r.R.food) r.R.food.p *= 1 - POLL_FOOD[pressureLevel(S)] * Math.min(1, pollution(S).fields * 2);
    return r;
});
Settlement.on("afterStep", (S, dt) => { // Harsh and Brutal: outbreaks among smoky homes; only Brutal, and only while you are there, kills
    if (S.pid || pressureLevel(S) < 2) return;
    const h = pollution(S).homes;
    if (!sickNow(S) && h > 0.15) { S.sick = (S.sick || 0) + h * dt / 480; if (S.sick >= 1) { S.sick = 0; S.outbreak = S.time + 120; log(S, "Sickness is spreading through the smoky quarters. Plant groves near homes.", true); } }
    if (sickNow(S) && pressureLevel(S) === 3 && S.pop > 20) {
        S.pollDead = (S.pollDead || 0) + S.pop * 0.0004 * dt;
        const n = Math.floor(S.pollDead); if (n > 0) { S.pollDead -= n; for (let i = 0; i < n; i++) { S.pop--; trimJobs(S); } S.deaths = (S.deaths || 0) + n; }
    }
});
function setPressure(S, v) { v = Math.max(0, Math.min(3, Math.floor(+v) || 0)); S.pressure = v; S.outbreak = 0; S.sick = 0; S.rev++; return true; }
Settlement.on("newgame", (S, opts, val) => { const o = opts.find(x => x.kind === "pressure"); if (o) setPressure(S, val(o)); });
function cleanTile(S, cand) { const at = pollution(S).at, homes = owned(S).filter(t => isHome(t.b)); // a grove goes where it clears the most smoke from homes
    const score = t => homes.reduce((n, h) => n + (dist(t, h) <= 3 ? at[h.x + "," + h.y] || 0 : 0), 0);
    return cand.reduce((a, t) => score(t) > score(a) ? t : a, cand[0]);
}
function siteFor(S, b, cand, tw) { // where auto-placing puts things while there is pollution to think about (null: no opinion)
    if (b.effects.some(e => e.type === "clean")) return cleanTile(S, cand);
    if (!S.pressure) return null;
    const pick = score => cand.reduce((a, t) => score(t) < score(a) ? t : a, cand[0]);
    if (isWorkshop(b.id)) { const people = owned(S).filter(t => isHome(t.b) || t.b === "farm"); return pick(t => people.reduce((n, h) => n + Math.max(0, 1 - dist(t, h) / 4), 0) + travelFrom(S, tw)(t) * 0.05); }
    if (b.id === "farm" || b.effects.some(e => e.type === "housing")) { const at = pollution(S).at; return pick(t => (at[t.x + "," + t.y] || 0) * 10 + travelFrom(S, tw)(t) * 0.3); }
    return null;
}
if (typeof AUTO_STEPS !== "undefined") { // auto welfare plants groves while homes are smoky: enough to cope, not to perfect
    const welfare = AUTO_STEPS.welfare;
    AUTO_STEPS.welfare = (S, R, rs, a) => { const g = bOf("grove"); return (S.pressure > 0 && pollution(S).homes > 0.2 && S.unlocked["bld:grove"] && canPlace(S, g) && buyBuilding(S, g, rs, R)) || welfare(S, R, rs, a); };
}
if (typeof ACTIONS !== "undefined") ACTIONS.setPressure = setPressure;

function drawPollution(c, W, H) { // a brown haze over land and water
    if (typeof window !== "undefined" && window.gpuSmoke) return; // the GPU pass draws it, moving
    const at = pollution(S).at; c.save(); c.fillStyle = "#6b4f2a";
    for (const k in at) {
        const i = k.indexOf(","), px = (+k.slice(0, i) - cam.x) * zoom + W / 2, py = (+k.slice(i + 1) - cam.y) * zoom + H / 2;
        if (px < -zoom || px > W || py < -zoom || py > H) continue;
        c.globalAlpha = 0.45 * at[k]; c.fillRect(px, py, zoom + 0.5, zoom + 0.5);
    }
    c.restore();
}
const spellText = S => { const w = S.pressure ? spell(S.time) : null; if (!w) return ""; const name = w.kind === "drought" ? "Drought" : "Wet season"; return ` · ${name} ${w.now ? "for" : "in"} ${Math.ceil(w.in / 60)} min${w.now ? `, food ${Math.round(100 * (spellFood(S) - 1))}%` : ""}`; };
if (Settlement.panel) Settlement.panel({
    id: "environment", title: "Environment", col: "b", order: 46,
    html: `<label>Pressures <select id="pressure-pick">${PRESSURE_LEVELS.map((n, i) => `<option value="${i}">${n}</option>`).join("")}</select></label><div id="poll-info"></div><div>Clear smoke with a <button type="button" class="pedia-link" data-help="bld:grove">Grove</button> or the <button type="button" class="pedia-link" data-help="work:great_forest">Great Forest</button>.</div>`,
    build() { $("pressure-pick").onchange = e => act("setPressure", e.target.value); },
    update() {
        const p = pollution(S), pc = v => Math.round(100 * v) + "%"; $("pressure-pick").value = String(S.pressure || 0);
        $("poll-info").textContent = `Smoke at homes ${pc(p.homes)}, at farms ${pc(p.fields)}${sickNow(S) ? " · sickness is spreading" : ""}${spellText(S)}`;
    }
});
