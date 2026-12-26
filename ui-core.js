"use strict";
// UI core: shared helpers, display settings, the panel registry with its layout, and act(), the one door through which the page changes the game.
//
// Panels. Everything in the three columns is a panel: a small object handed to Settlement.panel({ ... }) (the built-in ones are in ui-panels.js, ui-map.js and
// ui-world.js; a mod may register its own the same way):
//   id        short name; the section gets the class "p-<id>" and the element id "<id>-panel"
//   title     heading (a panel with headless: true has no heading and fills its own section)
//   order     optional position among the panels of its column before the player arranges them (lower first; default 50)
//   col       where it sits until the player moves it: "a", "b" or "c" (the three columns), "x" (second screen) or "h" (hidden)
//   badge     optional id of a small counter shown in the heading
//   html      the static markup of the panel's body; build() and update() fill it in
//   build()   called by renderAll: the structure (lists whose rows change when something unlocks)
//   update(r) called by renderDynamic every second with the result of flows(S, 1): numbers, disabled states
//   primaryOnly  true for a panel that cannot live in a second-screen window (none of the built-in ones now)
//   when()    optional: the panel is on the page only while this returns true (the Indicators panel: only when a pack draws charts)
//   ctl       true for a headless panel that should still get the fold and open-in-own-window buttons (the resource bar)
// Only panels that are on screen are built and updated; the rest wait in the hidden "limbo" element, still in the page so their ids resolve.

let S, placing = null, selTile = null, armedBtn = null, armTimer = null, armedCtx = null, ngVals = {}, cam = { x: 0, y: 0 }, zoom = 28;

const $ = id => document.getElementById(id);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const mk = (tag, p = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, p); e.append(...kids); return e; };

// The link to other windows of the game (second screens). link.js fills it in; sat is true in a second-screen window, which only shows a copy of the game.
const LINK = { sat: false, dirty: false, panels: null };

const actAttr = (name, ...args) => `data-act="${name}" data-args="${esc(JSON.stringify(args))}"`; // generated buttons name an action instead of carrying a script

function armed(btn, label, fn, ctx) { // two-tap confirm that works on phones (no native dialogs); ctx ties it to what was selected when armed
    if (armedBtn === btn && armedCtx === ctx) { clearTimeout(armTimer); armedBtn = null; btn.textContent = btn.dataset.orig; return fn(); }
    if (armedBtn) armedBtn.textContent = armedBtn.dataset.orig;
    armedBtn = btn; armedCtx = ctx; btn.dataset.orig = btn.dataset.orig || btn.textContent; btn.textContent = label;
    clearTimeout(armTimer); armTimer = setTimeout(() => { armedBtn = null; btn.textContent = btn.dataset.orig; }, 8000);
}

// Markup is only replaced when it actually changed: a rebuilt list would throw away the very button the player is about to press (a click needs the
// same element at press and release) and make the page jump. Only containers written solely by renderAll may use this; numbers inside them are
// refreshed in place by renderDynamic.
const HTML_CACHE = new Map();
function setHTML(id, html) { if (HTML_CACHE.get(id) === html) return false; HTML_CACHE.set(id, html); $(id).innerHTML = html; return true; }

// --- SETTINGS (graphics and layout; saved in this browser, defaults from settings.json) ---

const RENDERERS = (window.SettlementRenderers = window.SettlementRenderers || {}), SKEY = "settlement_settings";

let SETTINGS = { available: [["classic", "Classic"]], render: { renderer: "classic", options: {} }, layout: { mapHeightVh: 55, resources: "auto" } };

const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify({ render: SETTINGS.render, layout: SETTINGS.layout })); } catch (e) { /* ignore */ } };

const applyLayout = () => { // resources: "bar" is the compact Civ-style top bar, "boxes" the stockpile cards, "auto" picks the bar on narrow screens
    const m = $("map"); if (m) m.style.height = SETTINGS.layout.mapHeightVh + "vh";
    const r = SETTINGS.layout.resources;
    document.body.classList.toggle("resbar-mode", !LINK.sat && (r === "bar" || (r === "auto" && window.innerWidth < 900))); // a second screen has no mode: its stockpile boxes stay, and the bar shows if placed there
    document.body.classList.toggle("sticky-map", !!SETTINGS.layout.stickyMap);
    for (const n of [2, 3]) document.body.classList.toggle("mapw-" + n, !LINK.sat && SETTINGS.layout.mapWidth === n);
};

async function loadSettings() {
    let d = {}; try { const r = await fetchFresh("settings.json"); if (r.ok) d = await r.json(); } catch (e) { /* defaults */ }
    let u = {}; try { u = JSON.parse(localStorage.getItem(SKEY)) || {}; } catch (e) { /* ignore */ }
    const dr = d.render || SETTINGS.render, ur = u.render || {};
    SETTINGS = { available: d.available || SETTINGS.available, render: { renderer: ur.renderer || dr.renderer || "classic", options: { ...(dr.options || {}), ...(ur.options || {}) } }, layout: { ...SETTINGS.layout, ...(d.layout || {}), ...(u.layout || {}) } };
}

// --- THE PANEL REGISTRY AND LAYOUT ---

const PANELS = [], PCOLS = ["a", "b", "c", "x", "h"], PCOL_NAMES = { a: "Column 1", b: "Column 2 (map)", c: "Column 3", x: "Second screen", h: "Hidden" };

Settlement.panel = def => { // registering an id again replaces the earlier panel, so a mod can swap a built-in one
    const i = PANELS.findIndex(p => p.id === def.id);
    if (i >= 0) PANELS[i] = def; else PANELS.push(def);
    return def;
};

const modsQuery = () => Settlement.picked && Settlement.picked.source === "url" ? "&mods=" + encodeURIComponent(Settlement.picked.list.join(",")) : ""; // a window opened from here runs the same mods when they were chosen in the address

const panelOn = p => (!p.when || p.when()) && (!Settlement.feature || Settlement.feature("panel." + p.id) !== false); // a pack can take a panel off the page (features: { "panel.war": false })

const panelOf = id => PANELS.find(p => p.id === id && panelOn(p));

function layoutCols() { // { a: [ids], b: [...], c: [...], x: [...], h: [...] }: the saved arrangement, with any panel it doesn't know yet (a new version, a mod) in its own default column
    const saved = SETTINGS.layout.cols || {}, seen = new Set(), out = {};
    PCOLS.forEach(c => { out[c] = (Array.isArray(saved[c]) ? saved[c] : []).filter(id => { const ok = panelOf(id) && !seen.has(id); if (ok) seen.add(id); return ok; }); });
    [...PANELS].sort((p, q) => (p.order ?? 50) - (q.order ?? 50)).forEach(p => { if (!seen.has(p.id) && panelOn(p)) out[PCOLS.includes(p.col) ? p.col : "c"].push(p.id); });
    return out;
}

const canPop = () => !LINK.sat && typeof BroadcastChannel !== "undefined" && !(typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches); // a phone has no second window to open

function panelEl(p) { // the section of a panel, made once and moved between columns afterwards
    if (p.el) return p.el;
    const s = p.el = document.createElement("section");
    s.id = (p.domId || p.id + "-panel"); s.className = "panel p-" + p.id + (p.cls ? " " + p.cls : ""); s.dataset.panel = p.id;
    const ctl = `<span class="pctl">${canPop() ? '<button class="btn-icon" data-pc="pop" title="Open in its own window">⧉</button>' : ""}<button class="btn-icon" data-pc="fold" title="Fold">▾</button></span>`;
    s.innerHTML = p.headless ? (p.html || "") + (p.ctl ? ctl : "") : `<div class="section-header"><h2>${esc(p.title)}</h2><span class="hright">${p.badge ? `<span id="${p.badge}" class="badge"></span>` : ""}${ctl}</span></div><div class="pbody">${p.html || ""}</div>`;
    return s;
}

function mountPanels() { // puts every panel where the layout says (or, in a second-screen window, where this window was asked to show it)
    const cols = LINK.sat ? { x: satPanels() } : layoutCols(), folded = SETTINGS.layout.folded || {}, limbo = $("limbo");
    PANELS.forEach(p => { p.mounted = false; });
    (LINK.sat ? ["x"] : ["a", "b", "c"]).forEach(c => { // the main window shows columns 1 to 3, a second-screen window only its own column
        const box = $("col-" + c); if (!box) return;
        const els = (cols[c] || []).map(panelOf).filter(p => p && !(LINK.sat && p.primaryOnly)).map(p => { p.mounted = true; const el = panelEl(p); el.classList.toggle("folded", !!folded[p.id]); return el; });
        box.replaceChildren(...els);
    });
    PANELS.filter(p => !p.mounted).forEach(p => limbo.append(panelEl(p)));
    const root = document.querySelector ? document.querySelector(".cols") : null;
    if (root) root.classList.toggle("custom", !!SETTINGS.layout.cols);
}

function satPanels() { return LINK.panels || layoutCols().x; }

function layoutRefresh() { // after any change to the arrangement: show it, save it, tell the other windows
    mountPanels(); if (S) renderAll();
    saveSettings(); if (LINK.layoutChanged) LINK.layoutChanged();
}

function panelMove(id, col) { // to the end of another column
    const c = layoutCols(); PCOLS.forEach(k => { c[k] = c[k].filter(x => x !== id); }); c[col].push(id);
    SETTINGS.layout.cols = c; layoutRefresh();
}

function panelShift(id, d) { // one place up or down within its column
    const c = layoutCols(), k = PCOLS.find(q => c[q].includes(id)), i = c[k].indexOf(id), j = i + d;
    if (j < 0 || j >= c[k].length) return;
    [c[k][i], c[k][j]] = [c[k][j], c[k][i]]; SETTINGS.layout.cols = c; layoutRefresh();
}

function layoutReset() { delete SETTINGS.layout.cols; delete SETTINGS.layout.folded; layoutRefresh(); }

function panelFold(id) {
    const f = SETTINGS.layout.folded = SETTINGS.layout.folded || {}; f[id] = !f[id]; if (!f[id]) delete f[id];
    const p = panelOf(id); if (p && p.el) p.el.classList.toggle("folded", !!f[id]);
    saveSettings(); if (LINK.layoutChanged) LINK.layoutChanged();
}

function popOut(ids) { // a second window showing just these panels
    const mapOnly = ids.length === 1 && ids[0] === "land"; // the map gets a big window that it fills (?full=1), and is moved to another monitor where the browser allows it
    const w = window.open(location.pathname + "?panels=" + ids.join(",") + (mapOnly ? "&full=1" : "") + modsQuery(), "settlement-" + ids.join("-"), mapOnly ? "popup,width=1280,height=800" : "popup,width=460,height=760");
    if (!w) return log(S, "The browser blocked the new window. Allow pop-ups for this page and try again.");
    if (mapOnly && typeof window.getScreenDetails === "function") window.getScreenDetails().then(d => { // Chrome asks once for permission to see the monitors; if it is refused the window just stays where it opened
        const o = d.screens.find(s => s !== d.currentScreen); if (!o) return;
        try { w.moveTo(o.availLeft, o.availTop); w.resizeTo(o.availWidth, o.availHeight); } catch (e) { /* ignore */ }
    }).catch(() => {});
}

function openSecondScreen() { // a second window showing everything placed on "Second screen"
    const w = window.open(location.pathname + "?screen=2" + modsQuery(), "settlement-screen2", "popup,width=900,height=800");
    if (!w) log(S, "The browser blocked the new window. Allow pop-ups for this page and try again.");
}

// --- RENDERING ---

const timed = (name, fn) => typeof PERF !== "undefined" ? PERF.t(name, fn) : fn(); // ?perf shows what each panel costs (rows "p:<id>")
function runPanel(p, fn, arg) { // one panel failing (a broken mod, say) must not stop the others
    timed("p:" + p.id, () => { try { fn.call(p, arg); } catch (e) { if (!p.error) console.error(`Settlement: panel "${p.id}" failed`, e); p.error = e; } });
}

// Rebuilding every panel is costly and automation changes something most seconds, so its changes are gathered up and drawn every few seconds.
// The player's own actions, and anything newly unlocked, are still drawn at once.
const REBUILD_EVERY_MS = 3000;
let panelsStale = false, panelsBuiltAt = 0, panelsUnlocked = 0;

function renderTick(unlocked, automated) { // the once-a-second redraw
    if (automated) panelsStale = true;
    const due = unlocked || (panelsStale && (Date.now() - panelsBuiltAt >= REBUILD_EVERY_MS || Object.keys(S.unlocked).length !== panelsUnlocked));
    due ? timed("renderAll", renderAll) : timed("renderDynamic", renderDynamic);
}

function renderAll() { // the structure of everything on screen, then the numbers
    panelsStale = false; panelsBuiltAt = Date.now(); panelsUnlocked = Object.keys(S.unlocked).length;
    LINK.dirty = true;
    PANELS.forEach(p => { if (p.mounted && p.build) runPanel(p, p.build); });
    renderDynamic();
}

function renderDynamic() { // the numbers, refreshed every tick without touching the controls
    const r = timed("flows", () => flows(S, 1));
    renderAlert(r.R);
    PANELS.forEach(p => { if (p.mounted && p.update) runPanel(p, p.update, r); });
    listFilterApply(); // keep any typed filter applied to the refreshed lists
}

// --- ACTIONS ---
// Everything the player does to the game from a panel goes through act(name, ...args). In the main window it runs at once; in a second-screen window it is
// sent to the main window, which runs it and sends back the new state. Only the names in ACTIONS are accepted, whoever asks.

const touch = () => { S.rev++; saveLocal(); }; // a setting changed by hand: count it as progress for cloud sync and save

const ACTIONS = {
    gather: (S, id) => gather(S, id),
    research: (S, id) => research(S, id),
    togglePolicy: (S, id) => togglePolicy(S, id),
    build: (S, id) => build(S, id),
    adjustJob: (S, id, d) => adjustJob(S, id, d),
    buildBoat: S => buildBoat(S),
    claimAt: (S, x, y) => claimAt(S, x, y),
    expedition: (S, x, y, town) => expedition(S, x, y, !!town),
    buildRoad: (S, x, y) => buildRoad(S, x, y),
    moveBuilding: (S, from, to) => moveBuilding(S, from, to),
    demolish: (S, key) => demolish(S, key),
    buildUnit: (S, pool) => buildUnit(S, pool),
    disbandUnit: (S, pool) => disbandUnit(S, pool),
    declareWar: (S, pid) => declareWar(S, pid),
    proposePeace: (S, pid) => proposePeace(S, pid),
    acceptPeace: (S, pid) => acceptPeace(S, pid),
    humanTrade: (S, pid, give, get, qty) => humanTrade(S, pid, give, get, qty),
    acceptOffer: (S, id) => acceptOffer(S, id),
    declineOffer: (S, id) => declineOffer(S, id),
    addRival: S => { if (!addRival(S)) log(S, "There's no room to settle another neighbour."); },
    setAiLevel: (S, v) => { setAiLevel(S, v); saveLocal(); },
    setAiSpread: (S, v) => { setAiSpread(S, v); saveLocal(); },
    setAuto: (S, key, on) => { S.auto = S.auto || {}; S.auto[key] = !!on; touch(); },
    setAutoOrder: (S, order) => { S.autoOrder = order; touch(); },
    setAutoFocus: (S, id, v) => { S.autoFocus = S.autoFocus || {}; S.autoFocus[id] = v; touch(); },
    setAutoExpand: (S, v) => { S.autoExpand = v; touch(); }
};

function act(name, ...args) {
    if (LINK.sat) return LINK.send({ t: "act", name, args });
    return runAct(name, args);
}

function runAct(name, args) { // in the main window: what a click, or a message from a second screen, ends up calling
    const fn = ACTIONS[name]; if (!fn) throw new Error("unknown action: " + name);
    const r = fn(S, ...args);
    renderAll(); if (LINK.publish) LINK.publish(true);
    return r;
}

const UIACT = Object.fromEntries(["gather", "research", "togglePolicy", "build", "adjustJob"].map(n => [n, (...a) => act(n, ...a)])); // kept for scripts and tests that call the old names

function bindDelegates() { // buttons carry data-act (a game action) or data-pc (a panel control); one listener serves them all, however often the markup is rebuilt
    document.addEventListener("click", e => {
        const t = e.target && e.target.closest ? e.target.closest("[data-act],[data-pc]") : null;
        if (!t || t.disabled) return;
        if (t.dataset.act) return act(t.dataset.act, ...JSON.parse(t.dataset.args || "[]"));
        const sec = t.closest("[data-panel]"), id = sec && sec.dataset.panel;
        if (t.dataset.pc === "fold") panelFold(id); else if (t.dataset.pc === "pop") popOut([id]);
    });
    bindHelp(); // the "?" buttons and the help pages (help.js)
    bindListFilters(); // the filter boxes above the long lists (listfilter.js)
}
