"use strict";
// Great Works: staged megaprojects that soak up surplus goods and free hands. One at a time, each on a tile you own. Data: G.greatWorks.
// S.works = { site: { id, key, stage, got: {res: n} } | null, done: { id: tileKey }, crew }. Crew members count as neither idle nor employed (getIdle).
const GW_FLOOR = 0.2; // builders leave this fraction of capacity (at most 100) in store
const worksOf = S => S.works || (S.works = { site: null, done: {}, crew: 0 });
const workDef = id => (G.greatWorks || []).find(w => w.id === id);
const workLevel = (S, id) => (S.works && (S.works.levels || {})[id]) || (S.works && S.works.done[id] ? 1 : 0);
function workStage(S, id, n) { // a repeatable work costs 60% more, and takes 30% longer, each time it has been raised
    const w = workDef(id), st = w && w.stages[n], l = workLevel(S, id); if (!st || !l) return st;
    const cost = {}; for (const k in st.cost) cost[k] = Math.round(st.cost[k] * Math.pow(1.6, l));
    return { crew: st.crew, time: st.time * Math.pow(1.3, l), cost };
}

function workNeeds(S) { // what the current stage still lacks, as much as a store can usefully hold
    const s = S.works && S.works.site, st = s && workStage(S, s.id, s.stage), m = {};
    for (const k in (st && st.cost) || {}) { const left = st.cost[k] - (s.got[k] || 0); if (left > 1e-6) m[k] = Math.min(left, capOf(S, k) * 0.6); }
    return m;
}
function stepWorks(S, dt) {
    const W = S.works; if (S.pid || !W || !W.site) return;
    const s = W.site, st = workStage(S, s.id, s.stage);
    if (!st) { W.site = null; W.crew = 0; return; }
    W.crew = 0; if (getIdle(S) < st.crew) releaseReserve(S, st.crew - getIdle(S));
    W.crew = Math.floor(Math.min(st.crew, getIdle(S)));
    let full = true;
    for (const k in st.cost) {
        const take = Math.max(0, Math.min(st.cost[k] / st.time * (W.crew / st.crew) * dt, st.cost[k] - (s.got[k] || 0), S.res[k] - Math.min(capOf(S, k) * GW_FLOOR, 100)));
        S.res[k] -= take; s.got[k] = (s.got[k] || 0) + take;
        if (s.got[k] < st.cost[k] - 1e-6) full = false;
    }
    if (!full) return;
    const w = workDef(s.id); s.stage++; s.got = {};
    if (s.stage < w.stages.length) return log(S, `${w.name}: stage ${s.stage} of ${w.stages.length} is finished.`);
    (W.levels = W.levels || {})[w.id] = workLevel(S, w.id) + 1; W.done[w.id] = s.key; W.site = null; W.crew = 0; S.rev++;
    log(S, `The ${w.name} is complete!`, true);
}

// why a work cannot start (null: it can); key is the chosen tile, or nothing for the free tile nearest home
function workBlock(S, id, key) {
    const W = worksOf(S), w = workDef(id);
    if (!w || (W.done[id] && !w.repeat)) return "Already built";
    if (W.site) return "One Great Work at a time";
    if (S.pop < w.pop) return `Needs ${w.pop} settlers`;
    return W.done[id] || workTile(S, key) ? null : "Needs a free, dry tile";
}
function workTile(S, key) {
    const ok = t => t && !t.b && !t.gw && TD[terrainAt(t.x, t.y)].buildable !== false;
    if (key && ok(S.own[key])) return key;
    let best, near = Infinity; for (const k in S.own) { const t = S.own[k]; if (!ok(t)) continue; const d = Math.hypot(t.x - S.center.x, t.y - S.center.y); if (d < near) { near = d; best = k; } }
    return best;
}
function startWork(S, id, key) {
    if (workBlock(S, id, key)) return false;
    const k = worksOf(S).done[id] || workTile(S, key); S.own[k].gw = id;
    worksOf(S).site = { id, key: k, stage: 0, got: {} }; S.rev++;
    log(S, `Work has begun on the ${workDef(id).name}.`, true);
    return true;
}
// Auto-play (off unless ticked): when there are hands to spare, start the cheapest work whose materials are all known. Neighbours never do.
function autoWork(S) {
    if (S.pid || worksOf(S).site) return false;
    const cost = w => workStage(S, w.id, 0).cost, total = w => Object.values(cost(w)).reduce((a, v) => a + v, 0);
    const next = (G.greatWorks || []).filter(w => !workBlock(S, w.id) && getFree(S) >= w.stages[0].crew && w.stages.every(s => Object.keys(s.cost).every(k => S.unlocked["res:" + k]))).sort((a, b) => total(a) - total(b))[0];
    return !!next && startWork(S, next.id);
}
if (typeof AUTO_STEPS !== "undefined") { AUTO_KEYS.works = "works"; AUTO_STEPS.works = autoWork; }
if (typeof ACTIONS !== "undefined") ACTIONS.startWork = startWork; // (absent headless)
Settlement.on("afterStep", stepWorks);

function drawWorks(c, W, H) { // over the cached map picture: an icon per work, and a progress bar on the one being built
    const w = S.works; if (!w || zoom < 4) return;
    const at = (key, id, frac) => {
        const [x, y] = key.split(",").map(Number), px = (x - cam.x) * zoom + W / 2, py = (y - cam.y) * zoom + H / 2, size = Math.max(14, zoom * 0.95);
        if (px < -size || px > W + size || py < -size || py > H + size) return;
        c.save(); c.textAlign = "center"; c.textBaseline = "bottom"; c.font = Math.round(size) + "px sans-serif";
        if (frac === undefined) { c.shadowColor = "#fde68a"; c.shadowBlur = 12; }
        c.fillText(workDef(id).icon, px + zoom / 2, py + zoom);
        if (frac !== undefined) { c.fillStyle = "#0f172a"; c.fillRect(px, py + zoom, zoom, 4); c.fillStyle = "#fbbf24"; c.fillRect(px, py + zoom, zoom * frac, 4); c.font = Math.round(size / 2) + "px sans-serif"; c.fillText("🏗️", px + zoom, py + zoom / 2); }
        c.restore();
    };
    for (const id in w.done) if (workDef(id)) at(w.done[id], id);
    if (w.site) at(w.site.key, w.site.id, workProgress(S, w.site));
}
function workProgress(S, s) {
    const w = workDef(s.id), c = workStage(S, s.id, s.stage).cost, ks = Object.keys(c);
    return (s.stage + ks.reduce((a, k) => a + (s.got[k] || 0) / c[k], 0) / ks.length) / w.stages.length;
}

if (Settlement.panel) Settlement.panel({
    id: "works", title: "Great Works", col: "b", order: 45, html: `<div id="works-list"></div>`,
    build() {
        $("works-list").innerHTML = (G.greatWorks || []).map(w => `<div style="margin:0 0 10px"><b>${w.icon} ${w.name}</b> <button type="button" class="pedia-link" data-help="work:${w.id}" aria-label="Help">?</button><div>${w.desc}</div><div id="gw-${w.id}"></div><button id="gwb-${w.id}" data-gw="${w.id}">Start</button></div>`).join("");
        $("works-list").onclick = e => { const b = e.target.closest("[data-gw]"); if (b) act("startWork", b.dataset.gw, selTile); };
    },
    update() {
        const W = worksOf(S);
        (G.greatWorks || []).forEach(w => {
            const el = $("gw-" + w.id), btn = $("gwb-" + w.id); if (!el || !btn) return;
            const s = W.site && W.site.id === w.id ? W.site : null, why = workBlock(S, w.id, selTile);
            btn.hidden = !!s || (!!W.done[w.id] && !w.repeat); btn.disabled = !!why; btn.textContent = why || "Start (selected tile, or nearest)";
            if (W.done[w.id] && !w.repeat) el.textContent = "✔ Complete";
            else if (s) { const st = workStage(S, w.id, s.stage); el.textContent = `Stage ${s.stage + 1}/${w.stages.length} · ${Math.round(100 * workProgress(S, s))}% · builders ${W.crew}/${st.crew} · ` + Object.entries(st.cost).map(([k, v]) => `${RES[k].name} ${Math.floor(s.got[k] || 0)}/${v}`).join(", "); }
            else el.textContent = (workLevel(S, w.id) ? `Level ${workLevel(S, w.id)}. ` : "") + "First stage: " + Object.entries(workStage(S, w.id, 0).cost).map(([k, v]) => `${v} ${RES[k].name.toLowerCase()}`).join(", ");
        });
    }
});
