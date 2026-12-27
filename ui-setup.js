"use strict";
// Set-up screens: the New Game dialog, the Automation controls (a drop-down and an optional panel), the Display drop-down with the panel layout editor,
// and the hooks that keep the page in step with the engine.

// gamedata.json "newGame" lists presets and options. "rule" options override any number in the data by dotted path
// (arrays of objects are searched by id, e.g. resources.food.spoil); the overrides are saved with the run.
function openNewGame() {
    const ng = GP.newGame || { presets: [], options: [] }, box = $("newgame-body"), vals = ngVals = {};
    const housingOf = id => GP.buildings.find(b => b.id === id).effects.filter(e => e.type === "housing").reduce((a, e) => a + e.value, 0);
    let preset = ng.presets[0] ? ng.presets[0].id : null;
    const fill = () => { const p = ng.presets.find(x => x.id === preset) || { values: {} }; ng.options.forEach(o => { vals[o.id] = p.values[o.id] !== undefined ? p.values[o.id] : optDefault(o); }); };
    const draw = () => {
        const warn = mk("p", { className: "hint", style: "color:#fca5a5;" });
        const upd = () => { const room = ng.options.filter(o => o.kind === "building").reduce((a, o) => a + (+vals[o.id] || 0) * housingOf(o.building), 0), n = +vals.settlers || 0; warn.textContent = n > room ? `${n} settlers but housing for only ${room}: the extra ${n - room} will drift away. Add huts or lower the settlers.` : ""; };
        const pick = mk("select", { onchange: e => { preset = e.target.value; fill(); draw(); } }, ...ng.presets.map(p => mk("option", { value: p.id, textContent: p.name })));
        pick.value = preset;
        const mapInfo = () => MAPLIST.find(m => m.id === vals.map);
        const choice = (o, items) => mk("select", { onchange: e => { vals[o.id] = e.target.value; if (o.kind === "map") { vals.mapstart = ""; vals.wrap = false; } draw(); } }, ...items.map(([v, n]) => mk("option", { value: v, textContent: n, selected: v === (vals[o.id] || "") })));
        const field = o => {
            if (o.kind === "map") return mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), choice(o, [["", "Generated (endless)"], ...MAPLIST.map(m => [m.id, m.name])]));
            if (o.kind === "expand") { const L = ((G.automation && G.automation.expansion) || {}).levels || [], cur = String(vals[o.id] ?? G.automation.expansion.default ?? 1); return L.length ? mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), mk("select", { onchange: e => { vals[o.id] = +e.target.value; } }, ...L.map((l, i) => mk("option", { value: String(i), textContent: l.name, selected: String(i) === cur })))) : mk("span"); }
            if (o.kind === "aispread") { const L = aiSpreads(), cur = String(vals[o.id] ?? aiSpreadDefault()); return L.length ? mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), mk("select", { onchange: e => { vals[o.id] = +e.target.value; } }, ...L.map((l, i) => mk("option", { value: String(i), textContent: l.name, selected: String(i) === cur })))) : mk("span"); }
            if (o.kind === "pressure") return mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), mk("select", { onchange: e => { vals[o.id] = +e.target.value; } }, ...PRESSURE_LEVELS.map((n, i) => mk("option", { value: String(i), textContent: n, selected: i === +(vals[o.id] ?? 1) }))));
            if (o.kind === "ailevel") { const L = aiLevels(), cur = String(vals[o.id] ?? aiDefault()); return L.length ? mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), mk("select", { onchange: e => { vals[o.id] = +e.target.value; } }, ...L.map((l, i) => mk("option", { value: String(i), textContent: l.name, selected: String(i) === cur })))) : mk("span"); }
            if (o.kind === "mapstart") return mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), choice(o, [["", "Random (from the seed)"], ...((mapInfo() || { starts: [] }).starts.map(n => [n, n]))]));
            const input = o.kind === "auto" || o.type === "bool"
                ? mk("input", { type: "checkbox", checked: !!vals[o.id], onchange: e => { vals[o.id] = e.target.checked; } })
                : mk("input", { type: "number", min: o.min, max: o.max, step: o.step || 1, value: vals[o.id], onchange: e => { const n = parseFloat(e.target.value); vals[o.id] = isFinite(n) ? Math.max(o.min, Math.min(o.max, n)) : optDefault(o); e.target.value = vals[o.id]; upd(); } });
            return mk("div", { className: "ng-row" }, mk("span", { textContent: o.label }), input);
        };
        const shown = ng.options.filter(o => o.kind === "map" ? MAPLIST.length : o.kind === "mapstart" ? vals.map && mapInfo() : o.kind === "wrap" ? vals.map && mapInfo() && mapInfo().wrap : true);
        const groups = [...new Set(shown.map(o => o.group || "Options"))], p = ng.presets.find(x => x.id === preset);
        box.replaceChildren(mk("div", { className: "ng-row" }, mk("span", { textContent: "Preset" }), pick), mk("p", { className: "hint", textContent: p ? p.desc : "" }),
            ...groups.flatMap(g => [mk("h3", { textContent: g }), ...shown.filter(o => (o.group || "Options") === g).map(field)]), warn);
        upd();
    };
    fill(); draw(); $("newgame-panel").classList.remove("hidden"); window.scrollTo(0, 0);
}

// --- AUTOMATION: idle assignment, purchase priorities, resource focus and the expansion level ---
// Drawn into the header drop-down (#auto-body) and, when the player has placed it, into the Automation panel (#autop-body). Changes go through act().

function renderAutoUI() {
    if (!S) return;
    ["auto-body", "autop-body"].forEach(id => { const box = $(id); if (box) fillAutoUI(box); });
}

function fillAutoUI(box) {
    const sig = JSON.stringify([S.auto, S.autoOrder, S.autoFocus, S.autoExpand, G.resources.filter(r => S.unlocked["res:" + r.id]).length]);
    if (box._sig === sig) return; box._sig = sig; // unchanged: leave the controls alone, or an open dropdown would close under the player's finger
    const opts = {}; ((GP.newGame && GP.newGame.options) || []).filter(o => o.kind === "auto").forEach(o => opts[o.auto] = o);
    const cb = key => mk("label", { className: "hint", style: "display:flex;gap:8px;align-items:center;margin:4px 0;" }, mk("input", { type: "checkbox", checked: !!(S.auto || {})[key], onchange: e => act("setAuto", key, e.target.checked) }), (opts[key] || { label: key }).label);
    const order = autoOrder(S), move = (i, d) => { const o = order.slice(); [o[i], o[i + d]] = [o[i + d], o[i]]; act("setAutoOrder", o); renderAutoUI(); };
    const rows = order.map((cat, i) => mk("div", { className: "ng-row" }, cb(AUTO_KEYS[cat]), mk("span", {}, mk("button", { textContent: "▲", disabled: i === 0, onclick: () => move(i, -1) }), " ", mk("button", { textContent: "▼", disabled: i === order.length - 1, onclick: () => move(i, 1) }))));
    const focus = G.resources.filter(r => S.unlocked["res:" + r.id]).map(r => {
        const sel = mk("select", { onchange: e => act("setAutoFocus", r.id, +e.target.value) }, ...["Low", "Normal", "High"].map((n, v) => mk("option", { value: String(v), textContent: n })));
        sel.value = String((S.autoFocus || {})[r.id] ?? 1);
        return mk("div", { className: "ng-row" }, mk("span", { textContent: `${r.icon || ""} ${r.name}` }), sel);
    });
    const E = (G.automation && G.automation.expansion) || { levels: [] }, level = v => E.levels[v] || {};
    const xdesc = mk("p", { className: "hint", textContent: level(S.autoExpand ?? E.default ?? 1).desc || "" });
    const xsel = mk("select", { onchange: e => { act("setAutoExpand", +e.target.value); xdesc.textContent = level(+e.target.value).desc || ""; } }, ...E.levels.map((l, v) => mk("option", { value: String(v), textContent: l.name })));
    xsel.value = String(S.autoExpand ?? E.default ?? 1);
    const expand = E.levels.length ? [mk("h3", { textContent: "Expansion (how readily land is claimed)" }), mk("div", { className: "ng-row" }, mk("span", { textContent: "Land claiming" }), xsel), xdesc] : [];
    box.replaceChildren(cb("idle"), mk("h3", { textContent: "Purchase priorities (top is first)" }), ...rows,
        mk("p", { className: "hint", textContent: "A purchase being saved up for is not spent on anything below it." }), ...expand,
        mk("h3", { textContent: "Resource focus (which jobs idle settlers prefer)" }), ...focus);
}

Settlement.panel({
    id: "automation", order: 99, title: "Automation", col: "h", // off the page until the player places it; the header button still opens the drop-down
    html: `<p class="hint">For casual play. Works while the game is open, and is saved with this run.</p><div id="autop-body"></div>`,
    build: renderAutoUI
});

// --- DISPLAY: graphics, map height, resource bar, and the panel layout ---

function renderDisplayUI() {
    const box = $("display-body"), rd = curRenderer();
    const row = (label, w) => mk("div", { className: "fld", style: "margin:8px 0;" }, mk("span", { className: "hint", textContent: label + " " }), w);
    const pick = mk("select", { onchange: async e => { SETTINGS.render.renderer = e.target.value; await useRenderer(); saveSettings(); renderDisplayUI(); } },
        ...SETTINGS.available.map(([id, name]) => mk("option", { value: id, textContent: name })));
    pick.value = SETTINGS.render.renderer;
    const setOpt = (o, v) => { (SETTINGS.render.options[SETTINGS.render.renderer] = SETTINGS.render.options[SETTINGS.render.renderer] || {})[o.id] = v; saveSettings(); drawMap(); };
    const ctl = o => { // one renderer option: a checkbox, or a list of choices ({ type: "select", choices: [[value, label], ...] })
        const cur = optsOf(rd)[o.id];
        if (o.type === "select") { const sel = mk("select", { onchange: e => setOpt(o, e.target.value) }, ...o.choices.map(([v, name]) => mk("option", { value: v, textContent: name }))); sel.value = cur; return mk("label", { className: "hint", style: "display:block;margin:6px 0;" }, o.label + " ", sel); }
        return mk("label", { className: "hint", style: "display:block;margin:4px 0;" }, mk("input", { type: "checkbox", checked: !!cur, onchange: e => setOpt(o, e.target.checked) }), " " + o.label);
    };
    const groups = []; // options with the same group name sit together in a fold-out; options without one are listed plainly
    ((rd && rd.options) || []).forEach(o => { let g = groups.find(x => x.name === (o.group || "")); if (!g) groups.push(g = { name: o.group || "", list: [] }); g.list.push(o); });
    const opts = groups.map((g, i) => g.name ? mk("details", { open: i === 0, style: "margin:6px 0;" }, mk("summary", { className: "hint", style: "cursor:pointer;font-weight:600;", textContent: g.name }), ...g.list.map(ctl)) : mk("div", {}, ...g.list.map(ctl)));
    const height = mk("input", { type: "range", min: 30, max: 90, value: SETTINGS.layout.mapHeightVh, oninput: e => { SETTINGS.layout.mapHeightVh = +e.target.value; applyLayout(); drawMap(); }, onchange: saveSettings });
    const resPick = mk("select", { onchange: e => { SETTINGS.layout.resources = e.target.value; applyLayout(); saveSettings(); } }, ...[["auto", "Auto (bar on narrow screens)"], ["bar", "Compact top bar"], ["boxes", "Boxes"]].map(([id, name]) => mk("option", { value: id, textContent: name })));
    resPick.value = SETTINGS.layout.resources;
    const widePick = mk("select", { onchange: e => { SETTINGS.layout.mapWidth = +e.target.value; applyLayout(); drawMap(); saveSettings(); } }, ...[[1, "One column"], [2, "Two columns"], [3, "Full width"]].map(([id, name]) => mk("option", { value: id, textContent: name })));
    widePick.value = SETTINGS.layout.mapWidth || 1;
    const flowCb = mk("label", { className: "hint", style: "display:block;margin:4px 0;" }, mk("input", { type: "checkbox", checked: SETTINGS.layout.flows !== false, onchange: e => { SETTINGS.layout.flows = e.target.checked; saveSettings(); drawMap(); } }), " Resource flow lines when zoomed in");
    const stickyCb = mk("label", { className: "hint", style: "display:block;margin:4px 0;" }, mk("input", { type: "checkbox", checked: !!SETTINGS.layout.stickyMap, onchange: e => { SETTINGS.layout.stickyMap = e.target.checked; applyLayout(); saveSettings(); } }), " Keep the map in view while scrolling (wide screens)");
    box.replaceChildren(row("Graphics", pick), ...opts, flowCb, stickyCb, row("Map height", height), row("Map width (wide screens)", widePick), row("Resources", resPick), ...layoutEditor());
    renderAutoUI();
}

function layoutEditor() { // where each panel sits: a column, the second screen, or nowhere
    const cols = layoutCols(), out = [];
    const redo = () => renderDisplayUI();
    out.push(mk("h3", { textContent: "Panels" }), mk("p", { className: "hint", textContent: "Pick a column for each panel, or put it on the second screen (its own window, press Open second screen). Columns sit side by side on wide screens and stack on narrow ones." }));
    PCOLS.forEach(c => {
        if (!cols[c].length) return;
        out.push(mk("div", { className: "hint", style: "margin-top:8px;font-weight:600;", textContent: PCOL_NAMES[c] }));
        cols[c].forEach((id, i) => {
            const p = panelOf(id), where = mk("select", { onchange: e => { panelMove(id, e.target.value); redo(); } }, ...PCOLS.filter(k => !(k === "x" && p.primaryOnly)).map(k => mk("option", { value: k, textContent: PCOL_NAMES[k], selected: k === c })));
            out.push(mk("div", { className: "ng-row" }, mk("span", { textContent: p.title || id }), mk("span", {}, where, " ",
                mk("button", { textContent: "▲", disabled: i === 0, onclick: () => { panelShift(id, -1); redo(); } }), " ",
                mk("button", { textContent: "▼", disabled: i === cols[c].length - 1, onclick: () => { panelShift(id, 1); redo(); } }))));
        });
    });
    out.push(mk("div", { className: "button-row", style: "margin-top:10px;" },
        ...(canPop() ? [mk("button", { textContent: "Open second screen", onclick: openSecondScreen })] : []),
        mk("button", { textContent: "Reset layout", onclick: () => { layoutReset(); redo(); } })));
    return out;
}

// --- NEW RUNS AND ENGINE EVENTS ---

function newRun(seed, vals) { // a fresh run replaces the current one; the stats history starts again
    H = null; if (!(Settlement.activeIds && Settlement.activeIds().length)) { localStorage.removeItem(HKEY); localStorage.removeItem(HKEY0); } placing = selTile = null; // (a run with mods has no history of its own to clear)
    S = startNew(seed, S, vals); recenter();
    if (HOST.on) HOST.load(S);
}
Settlement.on("log", st => { if (st === S) renderLogs(); });
Settlement.on("changed", st => { if (st !== S) return; if (RUN(S).autoNote) panelsStale = true; else renderAll(); });
Settlement.on("dirty", st => { if (st === S) renderDynamic(); });
Settlement.on("built", (st, t) => { if (st === S) { selTile = K(t.x, t.y); placing = null; } });
Settlement.on("demolished", st => { if (st === S) placing = null; });
