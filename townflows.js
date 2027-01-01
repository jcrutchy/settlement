"use strict";
// What each town makes and uses. The split itself changes nothing; carts (below) use it. The totals are flows() split by where the work and the people are:
// a job goes to the towns holding its workplaces (or, without slots, its deposit tiles), needs and everything else go by housing.
function townFlows(S) {
    const tw = towns(S), lk = townLinks(S), near = t => { let bi = 0, bd = Infinity; tw.forEach((q, i) => { const d = dist(t, q); if (d < bd) { bd = d; bi = i; } }); return bi; };
    const zero = () => tw.map(() => 0), homes = zero(), slots = {}, land = {}; homes[0] = 1;
    const bump = (m, id, i, v) => { (m[id] || (m[id] = zero()))[i] += v; };
    owned(S).forEach(t => {
        const i = near(t), terr = terrainAt(t.x, t.y);
        G.deposits.forEach(d => { if (dterr(d).includes(terr)) bump(land, d.id, i, 1); });
        if (!t.b || t.b === "center") return;
        const n = t.n || 1; bump(slots, t.b, i, n);
        bOf(t.b).effects.forEach(e => { if (e.type === "housing") homes[i] += e.value * n; });
    });
    const share = w => { const s = w.reduce((a, v) => a + v, 0); return s ? w.map(v => v / s) : null; };
    const home = share(homes), made = {}, used = {}, R = flows(S, 1).R;
    const add = (m, k, sh, v) => sh.forEach((f, i) => bump(m, k, i, f * v));
    G.jobs.forEach(j => {
        const n = S.jobs[j.id]; if (!n) return;
        const sh = (j.slots && slots[j.slots.building] && share(slots[j.slots.building])) || (j.deposit && land[j.deposit] && share(land[j.deposit])) || home;
        for (const k in j.outputs) add(made, k, sh, n * j.outputs[k]);
        for (const k in j.inputs || {}) add(used, k, sh, n * j.inputs[k]);
    });
    for (const k in G.pop.needs) add(used, k, home, S.pop * G.pop.needs[k]);
    const out = tw.map((t, i) => ({ x: t.x, y: t.y, link: lk[i], people: home[i], made: {}, used: {} }));
    G.resources.forEach(r => {
        [["made", made, R[r.id].p], ["used", used, R[r.id].c]].forEach(([key, w, total]) => {
            if (!(total > 0)) return;
            const sh = (w[r.id] && share(w[r.id])) || home;
            out.forEach((o, i) => { if (sh[i] > 0) o[key][r.id] = total * sh[i]; });
        });
    });
    return out;
}
const townLine = m => Object.entries(m).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${RES[k].icon || RES[k].name} ${v.toFixed(1)}`).join("  ") || "nothing";
// Carts: a town joined by land keeps what it makes beyond its own use in a local store, and carts haul that home at a limited rate (much faster by road).
// A full store wastes the excess. Carters add capacity, shared among the towns by how much each makes and has waiting. S.carts = { t, at: { "x,y": { rate, stock, cap, moved } } }. Yours only: neighbours still share at once.
const cartSlow = (S, t) => 1 + G.map.carts.slow * Math.max(0, travelFrom(S, [S.center])(t) - cartRule().free); // longer trips, fewer deliveries
const cartRate = (S, t) => { const C = G.map.carts, road = nb4.some(([dx, dy]) => (S.own[K(t.x + dx, t.y + dy)] || {}).r); return (road ? C.road : C.track) * (S.tech.wheelwrighting ? 1.5 : 1) * (S.tech.paving && road ? 1.5 : 1); };
function cartStep(S, dt) {
    if (S.pid || !G.map.carts || !(S.carts || towns(S).length > 1)) return;
    const C = S.carts || (S.carts = { t: 0, at: {} });
    if (S.time >= C.t) { // who makes what is worked out again every 10 s
        C.t = S.time + 10; const reach = landReach(S), at = {}, mult = (S.tech.wheelwrighting ? 1.5 : 1) * (S.tech.paving ? 1.5 : 1), sum = o => Object.values(o).reduce((s, v) => s + v, 0);
        townFlows(S).forEach((t, i) => {
            const key = K(t.x, t.y); if (!i || !reach.has(key)) return;
            const rate = {}; for (const k in t.made) { const v = t.made[k] - (t.used[k] || 0); if (v > 0) rate[k] = v; }
            at[key] = { rate, stock: (C.at[key] || {}).stock || {}, cap: cartRate(S, t) / cartSlow(S, t), moved: 0 };
        });
        for (const key in C.at) if (!at[key]) for (const k in C.at[key].stock) S.res[k] = Math.min(capOf(S, k), S.res[k] + C.at[key].stock[k]); // the town is gone
        C.at = at;
        const load = a => sum(a.rate) + sum(a.stock) / 100, total = Object.values(at).reduce((s, a) => s + load(a), 0);
        if (S.auto && S.auto.idle) cartHire(S, Object.values(at).reduce((s, a) => s + Math.max(0, sum(a.rate) * 1.1 - a.cap), 0) / (G.map.carts.carter * mult));
        for (const key in at) { const a = at[key]; a.base = a.cap; a.add = (total ? load(a) / total : 0) * G.map.carts.carter * mult / cartSlow(S, S.own[key]); } // add: what each carter is worth to this town
    }
    for (const key in C.at) {
        const a = C.at[key];
        if (a.add !== undefined) a.cap = a.base + a.add * (S.jobs.carter || 0);
        for (const k in a.rate) { const v = Math.min(S.res[k], a.rate[k] * dt); S.res[k] -= v; a.stock[k] = Math.min(G.map.carts.store, (a.stock[k] || 0) + v); }
        const room = {}; let want = 0; for (const k in a.stock) { room[k] = Math.max(0, Math.min(a.stock[k], capOf(S, k) - S.res[k])); want += room[k]; }
        const f = want ? Math.min(1, a.cap * dt / want) : 0; a.moved = want * f / dt;
        for (const k in room) { S.res[k] += room[k] * f; a.stock[k] -= room[k] * f; }
    }
}
// With idle settlers on automatic, hire towards what the carts lack (at most a tenth of everyone), a fifth of the gap at a time, from the biggest job that does not feed you.
function cartHire(S, short) {
    if (!S.unlocked["job:carter"]) return;
    const have = S.jobs.carter || 0, gap = Math.min(Math.floor(S.pop * 0.1), Math.ceil(short)) - have, step = Math.sign(gap) * Math.ceil(Math.abs(gap) / 5);
    if (step < 0) S.jobs.carter = have + step; // they go back to being idle
    if (step > 0) {
        const n = Math.min(step, Math.max(0, getIdle(S)));
        const from = G.jobs.filter(j => j.id !== "carter" && !Object.keys(j.outputs).some(k => G.pop.needs[k])).sort((a, b) => (S.jobs[b.id] || 0) - (S.jobs[a.id] || 0))[0];
        const moved = from ? Math.min(step - n, S.jobs[from.id] || 0) : 0; if (moved) S.jobs[from.id] -= moved;
        S.jobs.carter = have + n + moved;
    }
    if (step) S.rev++;
}
Settlement.on("afterStep", cartStep);
const cartLine = (S, t) => { const a = S.carts && S.carts.at[K(t.x, t.y)]; return a ? `\nCarts: ${a.moved.toFixed(1)} of ${a.cap.toFixed(1)} /s · waiting: ${townLine(a.stock)}` : ""; };
// Carts on the map: dots running from each town to the capital along the cheapest way over your land. Red: the road is full and goods are queueing. Amber: the capital's stores are full.
function cartRoute(S, from) { // tiles from a town to the capital, or null
    const walk = travelFrom(S, [S.center]), path = [from];
    for (let p = from; p.x !== S.center.x || p.y !== S.center.y;) {
        let next = null, best = walk(p);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const t = S.own[K(p.x + dx, p.y + dy)]; if (t && walk(t) < best) { best = walk(t); next = t; } }
        if (!next) return null;
        path.push(p = next);
    }
    return path;
}
const cartsOn = () => !!S && !!S.carts && zoom >= ZFAR && SETTINGS.layout.flows !== false && Object.keys(S.carts.at).length > 0;
function drawCarts(c, W, H) {
    if (!cartsOn()) return;
    const z = zoom, now = performance.now() / 1000, X = p => (p.x + 0.5 - cam.x) * z + W / 2, Y = p => (p.y + 0.5 - cam.y) * z + H / 2;
    c.save();
    for (const key in S.carts.at) {
        const a = S.carts.at[key], town = S.own[key], path = town && cartRoute(S, town); if (!path || path.length < 2) continue;
        const queue = Object.values(a.stock).reduce((s, v) => s + v, 0), busy = queue > a.cap * 5;
        const color = !busy ? "#ffe9a8" : a.moved >= a.cap * 0.95 ? "#ff5a46" : "#ffb02e";
        c.strokeStyle = color; c.globalAlpha = 0.45; c.lineWidth = Math.max(1, z * 0.08); c.beginPath(); path.forEach((p, i) => i ? c.lineTo(X(p), Y(p)) : c.moveTo(X(p), Y(p))); c.stroke();
        c.globalAlpha = 1; c.fillStyle = color;
        const n = a.moved > 0.05 ? Math.min(12, Math.ceil(a.moved / 2)) : 0, len = path.length - 1;
        for (let i = 0; i < n; i++) {
            const d = (now * 2 + i * len / n) % len, j = Math.floor(d), f = d - j, p = path[j], q = path[j + 1];
            c.beginPath(); c.arc(X(p) + (X(q) - X(p)) * f, Y(p) + (Y(q) - Y(p)) * f, Math.max(2, z * 0.16), 0, 6.2832); c.fill();
        }
    }
    c.restore();
}
if (Settlement.panel) Settlement.panel({
    id: "townflows", title: "Towns", col: "b", order: 44, cls: "hidden", domId: "townflows-panel", // hidden until there is a second town
    html: `<div id="townflows-list"></div>`,
    update() {
        const box = $("townflows-list"), panel = $("townflows-panel"); if (!box || !panel || !S) return;
        const many = towns(S).length > 1; panel.classList.toggle("hidden", !many); if (!many) return;
        const text = townFlows(S).map((t, i) => `${i ? "🏛️ Town " + (i + 1) : "🏕️ Capital"} (${t.x},${t.y}) · ${Math.round(100 * t.people)}% of homes${t.link < 1 ? ` · ${Math.round(100 * t.link)}% reaches the capital` : ""}\nMakes /s: ${townLine(t.made)}\nUses /s: ${townLine(t.used)}${cartLine(S, t)}`).join("\n\n");
        if (box.textContent !== text) { box.textContent = text; box.style.whiteSpace = "pre-line"; }
    }
});
