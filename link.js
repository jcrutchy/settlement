"use strict";
// Second screens. The main window owns the game: it simulates, saves and syncs. Any number of other windows of the same page (same browser, same site) can
// show some of its panels live: open ?screen=2 (whatever is placed on "Second screen" in Display) or ?panels=research,log.
//
//   main window  -> second screen   { t: "state", S, full }   a copy of the whole state once a second (it is small), and at once after any action;
//                                                              full says the structure changed, so lists are rebuilt and not only their numbers
//                                   { t: "layout" }           the arrangement of panels changed
//   second screen -> main window    { t: "hello" } / { t: "ping" } / { t: "bye" }   so the main window knows who is listening
//                                   { t: "act", name, args }  a button was pressed; runAct() in the main window does it (only names in ACTIONS are accepted)
//
// A second-screen window never advances the game, saves, or syncs: it only draws the copy it was sent (saveLocal and push refuse to run there).
// The page is throttled by the browser when the main window is hidden or minimised, so keep it visible (on the other monitor is fine).

const LINK_NAME = "settlement-link", LINK_STALE = 12000;

LINK.ch = null; LINK.id = Math.random().toString(36).slice(2, 8); LINK.listeners = new Map(); LINK.others = false; LINK.warnText = "⚠ Settlement is already open in another window. Both save to this browser and the last to save wins: close one (Display > Open second screen shows more panels in a safe copy).";

LINK.open = function () {
    if (typeof BroadcastChannel === "undefined") return false;
    if (!LINK.ch) { LINK.ch = new BroadcastChannel(LINK_NAME); LINK.ch.onmessage = e => LINK.receive(e.data || {}); }
    return true;
};

LINK.send = function (m) { if (LINK.ch) LINK.ch.postMessage({ ...m, from: LINK.id }); };

LINK.layoutChanged = function () { LINK.send({ t: "layout" }); };

LINK.publish = function (full) { // main window: send the state to whoever listens
    if (LINK.sat || !LINK.ch) return;
    const now = Date.now();
    LINK.listeners.forEach((seen, id) => { if (now - seen > LINK_STALE) LINK.listeners.delete(id); });
    if (!LINK.listeners.size || !S) return;
    LINK.send({ t: "state", S, full: !!(full || LINK.dirty) }); LINK.dirty = false;
};

LINK.receive = function (m) {
    if (m.from === LINK.id) return;
    if (LINK.sat) {
        if (m.t === "state") return LINK.onState(m);
        if (m.t === "layout") return LINK.onLayout();
        return;
    }
    if (m.t === "hello" || m.t === "ping") { LINK.listeners.set(m.from, Date.now()); if (m.t === "hello") LINK.publish(true); return; }
    if (m.t === "bye") { LINK.listeners.delete(m.from); return; }
    if (m.t === "act") { try { runAct(m.name, m.args || []); } catch (e) { console.error("Settlement: an action from a second screen failed", e); } return; }
    if (m.t === "who") { LINK.send({ t: "primary" }); return; }
    if (m.t === "primary") LINK.others = true;
};

// --- the second-screen window ---

LINK.worldSig = "";
LINK.ready = false;

LINK.onState = async function (m) {
    const st = m.S, sig = JSON.stringify([st.seed, st.map, st.wrap, st.rules]);
    if (sig !== LINK.worldSig) { // a different world (first state, or a new game in the main window): load its map and rules before drawing anything
        if (st.map) { try { await ensureMap(st.map); } catch (e) { return setSatStatus("Could not load the map: " + e.message); } }
        LINK.worldSig = sig; applyRules(st.rules); ensure(st);
    }
    S = st; rebuildWorld(S); LINK.lastState = Date.now();
    const first = !LINK.ready; LINK.ready = true; if (first) recenter(); // each window has its own camera
    setSatStatus("");
    if (first || m.full) renderAll(); else renderDynamic();
    if (first && MAPFULLPAGE) mapFull(true);
};

LINK.onLayout = async function () { await loadSettings(); applyLayout(); mountPanels(); if (S) renderAll(); };

function setSatStatus(msg) { const e = $("sat-status"); if (e) e.textContent = msg; }

async function startSatellite() { // what init() does in a second-screen window
    const q = new URLSearchParams(location.search), list = q.get("panels");
    LINK.sat = true; LINK.panels = list ? list.split(",").filter(Boolean) : null;
    MAPFULLPAGE = q.get("full") === "1" && !!LINK.panels && LINK.panels.length === 1 && LINK.panels[0] === "land"; // the map's own window: the map fills it
    document.body.classList.add("satellite");
    loadData(await (await fetchFresh("gamedata.json")).text()); await loadMapList();
    document.title = G.meta.title + (list ? " · " + list : " · second screen"); $("game-h1").textContent = document.title;
    await loadSettings(); mountPanels(); applyLayout(); await useRenderer(); bindDelegates(); bindLand();
    window.addEventListener("resize", applyLayout);
    if (!LINK.open()) return setSatStatus("This browser cannot link windows (no BroadcastChannel).");
    setSatStatus("Waiting for the game window. Open Settlement in another tab of this browser.");
    LINK.send({ t: "hello" });
    setInterval(() => { // keep saying hello: the main window may be opened (or reloaded) after this one
        LINK.send({ t: LINK.ready ? "ping" : "hello" });
        if (LINK.ready && Date.now() - LINK.lastState > 20000) setSatStatus("No news from the game window for a while. Is it open, and visible?");
    }, 4000);
    window.addEventListener("pagehide", () => LINK.send({ t: "bye" }));
}

function startLinkMain() { // the main window: open the channel, and warn if another window already runs the game
    if (!LINK.open()) return;
    LINK.send({ t: "who" });
    setTimeout(() => { if (LINK.others) { LINK.warned = true; renderDynamic(); } }, 600); // renderAlert shows the warning
}
