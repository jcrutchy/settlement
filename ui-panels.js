"use strict";
// The built-in game panels (stockpiles, population, research, structures, goals, policies, log), the top resource bar and the starvation alert.

const jobText = j => (j.inputs ? ioStr(j.inputs) + " → " : "") + ioStr(j.outputs)
    + (j.slots ? ` · needs ${G.buildings.find(b => b.id === j.slots.building).name} (${j.slots.per} workers each)` : "")
    + (j.deposit && S.dep[j.deposit].cap <= 0 ? ` · you own no ${[].concat(DEP[j.deposit].terrain).join("/")} tiles yet` : "");

let lastLogs = "";

function renderLogs() { // rewritten only when a line changed, so the scroll position stays put
    const h = S.logs.map(l => `<div class="log-entry">${esc(l)}</div>`).join("");
    if (h !== lastLogs) { lastLogs = h; $("log-panel").innerHTML = h; }
}

function renderAlert(R) { // warn before the village starves
    let msg = "";
    for (const k in G.pop.needs) {
        const net = R[k].p - R[k].c, left = S.res[k];
        if (S.pop > 0 && left <= 0.5 && net <= 0) msg = `⚠ Out of ${RES[k].name}! Settlers will start leaving.`;
        else if (net < 0 && left / -net < 120) msg = `⚠ ${RES[k].name} runs out in ${dur(left / -net)}.`;
    }
    if (LINK.warned) msg = LINK.warnText + (msg ? " " + msg : "");
    const el = $("alert"); el.textContent = msg; el.style.display = msg ? "" : "none";
}

function renderGoals() { // the locked things closest to unlocking
    const need = [];
    [["res", G.resources, "resource"], ["job", G.jobs, "role"], ["bld", G.buildings, "structure"], ["tech", G.techs, "technology"]].forEach(([k, list, label]) =>
        list.forEach(x => { if (!S.unlocked[k + ":" + x.id]) need.push({ x, label, key: k + ":" + x.id, p: prog(S, x.requires) }); }));
    need.sort((a, b) => b.p - a.p);
    setHTML("goals", need.length ? need.slice(0, 4).map(n => `<div class="row-item has-help">${helpBtn(n.key)}<div class="row-info"><strong>${esc(((n.x.icon || "") + " " + n.x.name).trim())}</strong><span>${n.label} · needs ${esc(needText(S, n.x.requires))}</span></div><span class="badge">${Math.round(n.p * 100)}%</span></div>`).join("") : `<span class="hint">Everything is unlocked.</span>`);
}

const fxBits = o => { const pc = v => (v > 0 ? "+" : "") + Math.round(v * 100) + "%"; return [o.growth ? `${pc(o.growth)} arrivals` : "", o.output ? `${pc(o.output)} output` : ""].filter(Boolean).join(", "); };

const tierFx = t => { // short text for the Population panel: what a tier pays out when supplied, and costs when short
    const pc = v => (v > 0 ? "+" : "") + Math.round(v * 100) + "%", bit = o => [o.growth ? `${pc(o.growth)} arrivals` : "", o.output ? `${pc(o.output)} output` : ""].filter(Boolean).join(", ");
    return [bit(t.effects || {}) && `supplied: ${bit(t.effects)}`, bit(t.lack || {}) && `short: ${bit(t.lack)}`].filter(Boolean).join(" · ") || "no effect";
};


const upkeepStr = o => Object.entries(o || {}).map(([k, v]) => `${+(S.pop * v * 60).toFixed(1)}/min ${RES[k].name.toLowerCase()}`).join(" + ");

function renderPolicies() {
    const list = (G.policies || []).filter(p => S.unlocked["pol:" + p.id]);
    $("policy-panel").classList.toggle("hidden", !list.length);
    setHTML("policy-list", (G.policyGroups || []).map(g => {
        const ps = list.filter(p => p.group === g.id); if (!ps.length) return "";
        return `<h3 class="muted" style="margin:10px 0 4px;">${esc(g.name)} <small id="pol-slots-${g.id}"></small></h3>` + ps.map(p => `<div class="row-item has-help">${helpBtn("pol:" + p.id)}<div class="row-info"><strong>${esc(p.icon + " " + p.name)}</strong><span id="pol-desc-${p.id}"></span></div><button id="pol-btn-${p.id}" ${actAttr("togglePolicy", p.id)}>Adopt</button></div>`).join("");
    }).join(""));
}

function updatePolicies() {
    (G.policyGroups || []).forEach(g => { const el = $("pol-slots-" + g.id); if (el) el.textContent = `${groupPols(S, g.id).length}/${groupSlots(S, g.id)} slots`; });
    (G.policies || []).forEach(p => {
        const d = $("pol-desc-" + p.id); if (!d) return;
        const on = S.pol[p.id], other = !on && groupFull(S, p.group);
        d.textContent = `${p.desc} (${effText(p.effects)}) · Cost: ${costStr(p.cost)}${p.upkeep ? " · Upkeep: " + upkeepStr(p.upkeep) : ""}${on && on.str < 0.99 ? " · LAPSING " + Math.round(on.str * 100) + "%: upkeep unpaid" : ""}`;
        const b = $("pol-btn-" + p.id); b.textContent = on ? "Revoke" : other ? "Replace" : "Adopt"; b.disabled = !on && !afford(S, p.cost);
        b.className = on ? "btn-primary" : "";
    });
}

let lastConds = "";

function renderConds() { // timed conditions from events, shown at the top of the Population panel
    const h = S.mods.map(m => `<div class="row-item"><div class="row-info"><strong>${esc((m.icon + " " + m.name).trim())}</strong><span>${esc(effText(m.effects))} · ${dur(m.left)} left</span></div></div>`).join("");
    if (h !== lastConds) { lastConds = h; $("conds-list").innerHTML = h; }
}

let selBar = null;

function buildBar() {
    const rs = G.resources.filter(r => S.unlocked["res:" + r.id]);
    setHTML("resbar-items", `<span class="ri" data-k="pop">👥<b id="rb-pop"></b></span>` + (G.gauges || []).map(g => `<span class="ri" data-k="g:${g.id}">${g.icon || ""}<b id="rb-g-${g.id}"></b></span>`).join("")
        + rs.map(r => `<span class="ri" data-k="r:${r.id}">${r.icon}<b id="rb-v-${r.id}"></b><small id="rb-n-${r.id}"></small></span>`).join(""));
    $("resbar-items").onclick = e => { const t = e.target.closest(".ri"); if (t) { selBar = selBar === t.dataset.k ? null : t.dataset.k; renderDynamic(); } };
}

function renderBar(R) {
    const set = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; }, nf = v => (Math.abs(v) >= 100 ? fmt(Math.abs(v)) : Math.abs(v).toFixed(1));
    const pp = poolInfo(S, "settlers"); // settlers are the first pool: count, capacity (housing), assigned and free
    set("rb-pop", `${pp.n}/${pp.cap}`);
    (G.gauges || []).forEach(g => set("rb-g-" + g.id, Math.round(S.gauge[g.id] * 100) + "%"));
    G.resources.forEach(r => {
        const b = $("rb-v-" + r.id); if (!b) return;
        const x = R[r.id], net = x.p - x.c, cap = capOf(S, r.id);
        set("rb-v-" + r.id, fmt(S.res[r.id])); set("rb-n-" + r.id, Math.abs(net) < 0.05 ? "" : (net > 0 ? "+" : "−") + nf(net));
        b.className = S.res[r.id] >= cap - 0.01 && net >= 0 ? "full" : S.res[r.id] < 1 && net < 0 ? "low" : "";
        $("rb-n-" + r.id).className = net > 0.05 ? "pos" : net < -0.05 ? "neg" : "";
    });
    let d = "";
    if (selBar === "pop") d = `Population ${poolInfo(S, "settlers").n} of ${poolInfo(S, "settlers").cap} housing · ${poolInfo(S, "settlers").free} idle`;
    else if (selBar && selBar.startsWith("g:")) { const g = G.gauges.find(x => "g:" + x.id === selBar); d = `${g.name} ${Math.round(S.gauge[g.id] * 100)}% · below ${Math.round(g.low.at * 100)}%: ${fxBits(g.low)}${g.high ? " · above " + Math.round(g.high.at * 100) + "%: " + fxBits(g.high) : ""}`; }
    else if (selBar && selBar.startsWith("r:")) { const r = RES[selBar.slice(2)], x = R[r.id], net = x.p - x.c, cap = capOf(S, r.id); d = `${r.icon} ${r.name} ${fmt(S.res[r.id])} / ${fmt(cap)} · made ${x.p.toFixed(1)}/s · used ${x.c.toFixed(1)}/s · net ${net > 0 ? "+" : ""}${net.toFixed(1)}/s${net > 0 && S.res[r.id] < cap ? " · full in " + dur((cap - S.res[r.id]) / net) : net < 0 && S.res[r.id] > 0 ? " · empty in " + dur(S.res[r.id] / -net) : ""}`; }
    else { const act = [...Object.keys(S.pol).map(id => polOf(id).name), ...S.mods.map(m => `${m.name} (${dur(m.left)})`)]; d = act.length ? "Active: " + act.join(" · ") : "Tap a resource for details"; }
    set("resbar-detail", d);
    const hb = $("resbar-help"); if (hb) { const k = selBar && selBar.startsWith("r:") ? "res:" + selBar.slice(2) : ""; hb.hidden = !k; hb.dataset.help = k; } // a "?" for the selected resource
    const bi = $("resbar-items"); if (bi && bi.children && bi.children.length) for (const e of Array.from(bi.children)) e.classList.toggle("sel", e.dataset.k === selBar);
}

// --- PANELS ---

const unlockedRes = () => G.resources.filter(r => S.unlocked["res:" + r.id]);

Settlement.panel({
    id: "resbar", title: "Resource bar", order: 0, col: "a", headless: true, cls: "resbar", ctl: true, domId: "resbar", // shown when Display > Resources is the bar (automatic on narrow screens), or on a second screen
    html: `<div id="resbar-items" class="resbar-items"></div><div class="resbar-row"><div id="resbar-detail" class="resbar-detail"></div><button type="button" id="resbar-help" class="help-btn" data-help="" title="Help" aria-label="Help" hidden>?</button></div>`,
    build: buildBar, update: ({ R }) => renderBar(R)
});

Settlement.panel({ id: "log", order: 10, title: "Log", col: "c", headless: true, cls: "log-box", domId: "log-panel", build: renderLogs, update: renderLogs });

Settlement.panel({
    id: "stock", order: 10, title: "Stockpiles", col: "a",
    html: `<div id="resources-list" class="grid-list"></div><div id="manual-actions" class="button-row" style="margin-top: 12px;"></div>`,
    build() {
        const rs = unlockedRes(), badge = "font-size:0.65rem;padding:1px 4px;";
        setHTML("resources-list", rs.map(r => `<div class="stat-card">${helpBtn("res:" + r.id)}<div class="stat-card-content"><span>${r.icon} ${esc(r.name)}</span><strong id="res-val-${r.id}">0</strong><div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;"><span class="rate-badge positive" style="${badge}" id="res-prod-${r.id}"></span><span class="rate-badge negative" style="${badge}" id="res-cons-${r.id}"></span><span class="rate-badge neutral" style="${badge}" id="res-net-${r.id}"></span></div></div></div>`).join(""));
        setHTML("manual-actions", rs.filter(r => r.manual).map(r => `<button ${actAttr("gather", r.id)}>+ Gather ${esc(r.name)}</button>`).join(""));
    },
    update({ R }) {
        const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
        G.resources.forEach(r => {
            const x = R[r.id], net = x.p - x.c;
            set("res-val-" + r.id, fmt(S.res[r.id]) + " / " + fmt(capOf(S, r.id)));
            set("res-prod-" + r.id, "P: +" + x.p.toFixed(1));
            set("res-cons-" + r.id, "C: -" + x.c.toFixed(1));
            const n = $("res-net-" + r.id);
            if (n) { const full = net > 0 && S.res[r.id] >= capOf(S, r.id) - 0.01; n.textContent = full ? "FULL, wasting" : "Net: " + (net > 0 ? "+" : "") + net.toFixed(1); n.className = "rate-badge " + (net > 0 ? "positive" : net < 0 ? "negative" : "neutral"); }
        });
    }
});

Settlement.panel({
    id: "pop", order: 20, title: "Population", col: "a", badge: "pop-counter",
    html: `<p class="hint">Idle villagers: <strong id="idle-pop">0</strong> <span id="needs-hint"></span></p>
<div id="conds-list" class="stack-list"></div>
<div id="gauges-list" class="stack-list"></div>
<div id="tiers-list" class="stack-list"></div>
${filterBar("jobs-list", false)}<div id="jobs-list" class="stack-list"></div>`,
    build() {
        const row = (x, kind) => `<div class="row-item${kind === "tier" ? " has-help" : ""}">${kind === "tier" ? helpBtn("tier:" + x.id) : ""}<div class="row-info"><strong>${esc(((x.icon || "") + " " + x.name).trim())}</strong><span id="${kind}-info-${x.id}"></span></div><span class="badge" id="${kind}-val-${x.id}">0%</span></div>`;
        setHTML("tiers-list", (G.pop.tiers || []).filter(t => S.unlocked["tier:" + t.id]).map(t => row(t, "tier")).join(""));
        setHTML("gauges-list", (G.gauges || []).map(g => row(g, "gauge")).join(""));
        setHTML("jobs-list", G.jobs.filter(j => S.unlocked["job:" + j.id]).map(j => `<div class="row-item has-help">${helpBtn("job:" + j.id)}<div class="row-info"><strong>${esc(j.name)}</strong><span id="job-info-${j.id}"></span></div><div class="button-row" style="align-items:center;"><button ${actAttr("adjustJob", j.id, -1)}>-</button><span class="badge" id="job-val-${j.id}">0</span><button id="job-add-${j.id}" ${actAttr("adjustJob", j.id, 1)}>+</button></div></div>`).join(""));
    },
    update({ R, T, mood }) {
        const set = (id, t) => { const e = $(id); if (e) e.textContent = t; }, pool = poolInfo(S, "settlers");
        renderConds();
        set("pop-counter", `${pool.n} / ${pool.cap}`);
        set("idle-pop", getIdle(S));
        set("needs-hint", `(each villager consumes ${ioStr(G.pop.needs)})`);
        const gsig = gaugeSignals(S, { R, mood });
        (G.gauges || []).forEach(g => {
            const v = S.gauge[g.id], tg = gaugeTarget(S, g, gsig), now = fxBits(gaugeFx(S, g)), arrow = tg > v + 0.005 ? "▲" : tg < v - 0.005 ? "▼" : "•";
            set("gauge-val-" + g.id, Math.round(v * 100) + "%");
            set("gauge-info-" + g.id, `${arrow} heading to ${Math.round(tg * 100)}%${now ? " · now " + now : ""} · below ${Math.round(g.low.at * 100)}%: ${fxBits(g.low)}${g.high ? " · above " + Math.round(g.high.at * 100) + "%: " + fxBits(g.high) : ""}`);
        });
        (G.pop.tiers || []).forEach(t => { if (T[t.id] === undefined) return; set("tier-val-" + t.id, Math.round(T[t.id] * 100) + "%"); set("tier-info-" + t.id, `each villager uses ${ioStr(t.needs)} · ${tierFx(t)}`); });
        G.jobs.forEach(j => {
            set("job-val-" + j.id, j.slots ? `${S.jobs[j.id]}/${slotCap(S, j)}` : S.jobs[j.id]); set("job-info-" + j.id, jobText(j));
            const a = $("job-add-" + j.id); if (a) a.disabled = getIdle(S) < 1 || S.jobs[j.id] >= slotCap(S, j);
        });
    }
});

Settlement.panel({
    id: "goals", order: 20, title: "Next unlocks", col: "c",
    html: `<div id="goals" class="stack-list"></div>`,
    update: renderGoals
});

Settlement.panel({
    id: "research", order: 30, title: "Research", col: "c", badge: "tech-count",
    html: `${filterBar("tech-list", true)}<div id="tech-list" class="stack-list"></div>`,
    build() {
        const techs = G.techs.filter(q => S.unlocked["tech:" + q.id] && !techDone(S, q));
        setHTML("tech-list", techs.length ? techs.map(q => `<div class="row-item has-help">${helpBtn("tech:" + q.id)}<div class="row-info"><strong>${esc(q.name)}${q.repeat ? ` · level ${techLvl(S, q.id)} → ${techLvl(S, q.id) + 1}` : ""}</strong><span>${esc(q.desc || "")} Cost: ${esc(costStr(techCost(S, q)))}</span></div><button id="tech-btn-${q.id}" ${actAttr("research", q.id)}>Research</button></div>`).join("") : `<span class="hint">Nothing to research right now. More appears as you build.</span>`);
    },
    update() {
        const e = $("tech-count"); if (e) e.textContent = `${G.techs.filter(q => techLvl(S, q.id) > 0).length} / ${G.techs.length} known`;
        G.techs.forEach(q => { const b = $("tech-btn-" + q.id); if (b) b.disabled = !afford(S, techCost(S, q)); });
    }
});

Settlement.panel({
    id: "policy", order: 60, title: "Policies", col: "c", cls: "hidden", // hidden until the first policy unlocks (renderPolicies)
    html: `<p class="hint">Each group has a few slots (one to begin with; a high Culture opens more, and a full group gives up its weakest policy for a new one). Adopting costs knowledge; running costs knowledge per settler, so a policy gets dearer as you grow. Unpaid, it fades.</p><div id="policy-list"></div>`,
    build: renderPolicies, update: updatePolicies
});

Settlement.panel({
    id: "build", order: 70, title: "Structures", col: "c",
    html: `${filterBar("buildings-list", true)}<div id="buildings-list" class="stack-list"></div>`,
    build() {
        setHTML("buildings-list", G.buildings.filter(b => S.unlocked["bld:" + b.id]).map(b => `<div class="row-item has-help">${helpBtn("bld:" + b.id)}<div class="row-info"><strong id="bld-name-${b.id}"></strong><span id="bld-desc-${b.id}"></span></div><button id="bld-btn-${b.id}" ${actAttr("build", b.id)}>Build</button></div>`).join(""));
    },
    update() {
        const set = (id, t) => { const e = $(id); if (e && e._t !== t) { e._t = t; e.textContent = t; } }; // (writing the same text again still costs the browser a layout)
        G.buildings.forEach(b => {
            if (!S.unlocked["bld:" + b.id]) return; // not in the list yet
            const c = costOf(S, b);
            set("bld-name-" + b.id, `${b.name} (${S.bld[b.id]})`);
            set("bld-desc-" + b.id, `${b.desc} • Cost: ${costStr(c)}${b.upkeep ? " • Upkeep: " + upStr(b.upkeep) + (S.bld[b.id] && S.cond[b.id] !== undefined && S.cond[b.id] < 0.995 ? " • Condition " + Math.round(S.cond[b.id] * 100) + "%" : "") : ""}${b.terrain ? " • On: " + b.terrain.join("/") : ""}${b.near ? " • Next to: " + b.near.join("/") : ""}${canPlace(S, b) ? "" : " • no free tile suits it: claim more land"}`);
            const btn = $("bld-btn-" + b.id); if (btn) btn.disabled = !(afford(S, c) && canPlace(S, b));
        });
    }
});
