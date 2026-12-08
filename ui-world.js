"use strict";
// The Neighbours and Colonies panels (the logic is in world.js and colony.js). They change the game only through act(), so they work in a second-screen window too.

const NBUI = { sig: "", pid: 1, give: "", get: "", qty: 10, offerSig: "" };
// --- COLONIES ---
// The panel shows once you have a port: every fleet pool (pools.js: colony boats, transport boats, ...) with its units (free, at sea, in the yard, berths) and a button
// to build one, and the colony boats' expeditions. Shore tiles in reach of your ports are ringed on the map; tap one and press Settle by sea.
const fleetDefs = () => (G.pools || []).filter(d => d.supply && d.supply.type === "built");
function buildColony() {
    const box = $("col-body"); if (!box || !fleetDefs().length) return;
    const rows = []; fleetDefs().forEach(d => {
        rows.push(mk("div", { className: "row-item" }, mk("div", { className: "row-info" }, mk("strong", { textContent: `${d.icon} ${d.name}` }), mk("span", { id: "col-" + d.id, className: "hint" }))),
            mk("div", { className: "button-row" }, mk("button", { id: "col-build-" + d.id, onclick: () => act("buildUnit", d.id) })));
        if (d.id === colonyPool()) rows.push(mk("div", { id: "col-trips", className: "stack-list" }));
        else if (d.desc) rows.push(mk("p", { className: "hint", textContent: d.desc }));
    });
    box.replaceChildren(...rows, mk("p", { id: "col-power", className: "hint" }), mk("p", { id: "col-hint", className: "hint" }));
    updateColony();
}
function updateColony() {
    const panel = $("colony-panel"), defs = fleetDefs(); if (!panel || !defs.length || !S) return;
    const info = defs.map(d => ({ d, p: poolPeek(S, d.id), pi: poolInfo(S, d.id) })), cp = colonyPool();
    const show = info.some(x => x.pi.cap > 0 || x.p.n > 0 || x.p.q.length > 0 || x.p.trips.length > 0);
    panel.classList.toggle("hidden", !show); if (!show) return;
    const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
    info.forEach(({ d, p, pi }) => {
        const cap = pi.cap;
        set("col-" + d.id, `${pi.free} free of ${pi.n} · ${pi.busy} ${d.role === "haul" ? "carrying" : "at sea"} · ${pi.queued} in the yard · ${cap} berth${cap === 1 ? "" : "s"}`);
        const b = $("col-build-" + d.id); if (b) { b.textContent = `Build a ${unitName(d)} (${costStr(d.supply.cost)}, ${dur(d.supply.seconds)})`; b.disabled = p.n + p.q.length >= cap || !afford(S, d.supply.cost); }
        if (d.id === cp) {
            set("col-count", `${pi.free}/${pi.n}`);
            const tr = $("col-trips"); if (tr) { tr.textContent = p.trips.map(t => t.landed ? `⛵ ${t.x},${t.y}: landed, home in ${dur(Math.max(0, t.back - S.time))}` : `⛵ ${t.x},${t.y}: lands in ${dur(Math.max(0, t.land - S.time))}`).concat(p.q.map(t => `🔨 a ${unitName(d)} is ready in ${dur(Math.max(0, t - S.time))}`)).join("\n"); tr.style.whiteSpace = "pre-line"; }
        }
    });
    const lp = militaryPower(S, "land"), sp = militaryPower(S, "sea"), anyWar = info.some(x => x.d.role === "war" && (x.pi.cap > 0 || x.p.n > 0));
    set("col-power", anyWar ? `⚔️ Strength: ${lp} on land, ${sp} at sea (berthed units only). Nothing fights yet.` : "");
    const nt = towns(S).length - 1, lk = nt ? ` Goods from your ${nt} colony town${nt === 1 ? "" : "s"} reach home at ${Math.round(colonyLink(S) * 100)}%; transport boats raise that.` : "";
    set("col-hint", `${seaReach(S).size} shore tiles are in reach of your ports (ringed on the map). Tap one and press Settle by sea; it costs the claim price plus a little per tile sailed.${nt || S.unlocked["bld:townhall"] ? " With Navigation, Found a town by sea adds a Town Hall to the price (12+ tiles from any town)." : ""}${lk}`);
    const free = poolInfo(S, cp).free, sb = $("sea-btn"); if (sb && sb.style.display !== "none" && selTile) { const [x, y] = selTile.split(",").map(Number), tg = seaTarget(S, x, y); if (tg) sb.disabled = free < 1 || !afford(S, tg.cost); }
    const tb = $("town-btn"); if (tb && tb.style.display !== "none" && selTile) { const [x, y] = selTile.split(",").map(Number), tt = seaTarget(S, x, y, true); if (tt) tb.disabled = free < 1 || !afford(S, tt.cost); }
}
function buildNeighbours() { // the structure of the panel; rebuilt only when neighbours, Market or the resource list change, so a dropdown is not reset under your finger
    const box = $("nb-body"); if (!box) return;
    const add = $("nb-add");
    const rs = S.rivals, mkt = canTrade(S), rl = G.resources.filter(r => tradable(r.id) && S.unlocked["res:" + r.id]).map(r => r.id);
    const sig = rs.map(r => r.name).join() + "|" + mkt + "|" + rl.join() + "|" + aiLevelOf(S) + "|" + aiSpreadOf(S);
    add.style.display = rs.length >= AIC().max ? "none" : "";
    $("nb-count").textContent = rs.length;
    if (sig === NBUI.sig) return; NBUI.sig = sig; NBUI.offerSig = "";
    if (!rl.includes(NBUI.give)) NBUI.give = rl[0] || ""; if (!rl.includes(NBUI.get) || NBUI.get === NBUI.give) NBUI.get = rl.find(k => k !== NBUI.give) || "";
    if (!rs[NBUI.pid - 1]) NBUI.pid = 1;
    const AL = aiLevels(), adesc = mk("p", { className: "hint", textContent: (AL[aiLevelOf(S)] || {}).desc || "" });
    const asel = mk("select", { onchange: e => { act("setAiLevel", +e.target.value); adesc.textContent = (AL[+e.target.value] || {}).desc || ""; } }, ...AL.map((l, i) => mk("option", { value: String(i), textContent: l.name })));
    asel.value = String(aiLevelOf(S));
    const SP = aiSpreads(), sdesc = mk("p", { className: "hint", textContent: (SP[aiSpreadOf(S)] || {}).desc || "" });
    const ssel = mk("select", { onchange: e => { act("setAiSpread", +e.target.value); sdesc.textContent = (SP[+e.target.value] || {}).desc || ""; } }, ...SP.map((l, i) => mk("option", { value: String(i), textContent: l.name })));
    ssel.value = String(aiSpreadOf(S));
    const kids = (AL.length ? [mk("div", { className: "ng-row" }, mk("span", { textContent: "AI skill" }), asel), adesc] : []).concat(SP.length ? [mk("div", { className: "ng-row" }, mk("span", { textContent: "New neighbours settle" }), ssel), sdesc] : []).concat(rs.map(r => mk("div", { className: "row-item" },
        mk("div", { className: "row-info" }, mk("strong", { textContent: `${r.icon} ${r.name}` }), mk("span", { id: "nb-info-" + r.id })),
        mk("div", { className: "button-row", style: "align-items:center;" }, mk("span", { className: "badge", id: "nb-deals-" + r.id, title: "trades made" }), ...(LINK.sat ? [] : [mk("button", { textContent: "📍", title: "Show on the map", onclick: () => { cam = { x: r.st.center.x + 0.5, y: r.st.center.y + 0.5 }; drawMap(); } })])))));
    if (!rs.length) kids.push(mk("span", { className: "hint", textContent: "No neighbours yet. Add an AI settlement on this map; it plays by the same rules, competes for land and, once it has a Market, trades." }));
    else if (!mkt) kids.push(mk("span", { className: "hint", textContent: "Build a Market (unlocked by Bartering) to trade with your neighbours." }));
    else {
        const sel = (items, cur, fn) => { const s = mk("select", { onchange: e => fn(e.target.value) }, ...items.map(([v, t]) => mk("option", { value: String(v), textContent: t }))); s.value = String(cur); return s; };
        const rn = k => `${RES[k].icon || ""} ${RES[k].name}`.trim();
        kids.push(mk("h3", { textContent: "Trade" }),
            mk("div", { className: "ng-row" }, mk("span", { textContent: "With" }), sel(rs.map(r => [r.id, r.name]), NBUI.pid, v => { NBUI.pid = +v; updateNeighbours(); })),
            mk("div", { className: "ng-row" }, mk("span", { textContent: "You give" }), sel(rl.map(k => [k, rn(k)]), NBUI.give, v => { NBUI.give = v; updateNeighbours(); })),
            mk("div", { className: "ng-row" }, mk("span", { textContent: "You get" }), sel(rl.map(k => [k, rn(k)]), NBUI.get, v => { NBUI.get = v; updateNeighbours(); })),
            mk("div", { className: "ng-row" }, mk("span", { textContent: "Amount to give" }), mk("input", { type: "number", min: 1, step: 1, value: NBUI.qty, onchange: e => { NBUI.qty = Math.max(1, Math.floor(+e.target.value) || 1); e.target.value = NBUI.qty; updateNeighbours(); } })),
            mk("p", { className: "hint", id: "nb-quote" }),
            mk("div", { className: "button-row" }, mk("button", { id: "nb-trade-btn", className: "btn-primary", textContent: "Trade", onclick: () => act("humanTrade", NBUI.pid, NBUI.give, NBUI.get, NBUI.qty) })),
            mk("div", { id: "nb-offers", className: "stack-list" }));
    }
    box.replaceChildren(...kids); updateNeighbours();
}
function updateNeighbours() { // the numbers, refreshed every tick without touching the controls
    const set = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
    S.rivals.forEach(r => {
        const st = r.st;
        set("nb-info-" + r.id, `${r.persName} · pop ${st.pop} · ${Object.keys(st.own).length} tiles · ${Object.keys(st.tech).length} techs · ${sum(st.bld)} structures${canTrade(st) ? " · 🏪 market" : ""}`);
        set("nb-deals-" + r.id, String(r.deals || 0));
    });
    const q = $("nb-quote"), btn = $("nb-trade-btn"), r = S.rivals[NBUI.pid - 1];
    if (q && r) {
        const t = tradeQuote(S, r.st, NBUI.give, NBUI.get, NBUI.qty);
        q.textContent = t.qty >= 1 ? `${r.name} would take ${t.qty}${t.qty < NBUI.qty ? " (the most they can do)" : ""} ${NBUI.give ? rname(NBUI.give) : ""} for ${n1(t.recv)} ${rname(NBUI.get)} (rate ${t.rate.toFixed(2)}).`
            : t.rate > 0 ? `${r.name} can't do that trade right now: they're short of ${rname(NBUI.get)}, full of ${rname(NBUI.give)}, or you have too little to give or no room to receive.` : "Pick two different goods.";
        btn.disabled = t.qty < 1;
    }
    const box = $("nb-offers"); if (!box) return;
    const os = S.offers.filter(o => o.until > S.time), sig = os.map(o => o.id).join();
    if (sig !== NBUI.offerSig) {
        NBUI.offerSig = sig;
        box.replaceChildren(...(os.length ? [mk("h3", { textContent: "Offers" })] : []), ...os.map(o => {
            const rv = S.rivals[o.pid - 1];
            return mk("div", { className: "row-item" }, mk("div", { className: "row-info" }, mk("strong", { textContent: rv.name }), mk("span", { textContent: `wants ${o.qty} ${rname(o.give)}, gives ${n1(o.recv)} ${rname(o.get)}` })),
                mk("div", { className: "button-row" }, mk("button", { textContent: "Accept", className: "btn-primary", onclick: () => act("acceptOffer", o.id) }), mk("button", { textContent: "Decline", onclick: () => act("declineOffer", o.id) })));
        }));
    }
}

Settlement.panel({
    id: "neighbours", order: 40, title: "Neighbours", col: "c", badge: "nb-count",
    html: `<div id="nb-body" class="stack-list"></div><div class="button-row" style="margin-top: 8px;"><button id="nb-add" ${actAttr("addRival")}>+ Add AI neighbour</button></div>`,
    build: buildNeighbours, update: updateNeighbours
});

Settlement.panel({
    id: "colony", order: 50, title: "Colonies", col: "c", badge: "col-count", cls: "hidden", // hidden until you have a port (updateColony)
    html: `<div id="col-body" class="stack-list"></div>`,
    build: buildColony, update: updateColony
});
