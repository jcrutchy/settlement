"use strict";
// Startup: wiring and the one-second loop. Settlement.start() is called by the loader once every module (and mod) is in.

function bindEvents() {
    $("toggle-sync-btn").onclick = () => $("sync-panel").classList.toggle("hidden");
    $("toggle-help-btn").onclick = () => $("help-panel").classList.toggle("hidden");
    $("toggle-display-btn").onclick = () => $("display-panel").classList.toggle("hidden");
    $("toggle-auto-btn").onclick = () => { $("auto-panel").classList.toggle("hidden"); renderAutoUI(); };
    $("gist-token").oninput = $("gist-id").oninput = saveCreds;
    $("clear-creds-btn").onclick = () => armed($("clear-creds-btn"), "Tap again: forget token", clearCreds, "creds");
    $("push-gist-btn").onclick = () => push(false);
    $("pull-gist-btn").onclick = pull;
    bindLand();
    $("local-save-btn").onclick = () => { saveLocal(); note("Game saved locally."); };
    $("hard-reset-btn").onclick = openNewGame;
    $("export-btn").onclick = exportSave;
    $("import-btn").onclick = () => $("import-file").click();
    $("import-file").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; await importSave(f); };
    $("ng-cancel").onclick = () => { $("newgame-panel").classList.add("hidden"); $("ng-note").style.display = "none"; };
    $("ng-start").onclick = async () => {
        const t = $("seed-in").value.trim();
        if (ngVals.map) { try { $("ng-start").disabled = true; await ensureMap(ngVals.map); } catch (e) { alert("Could not load the map: " + e.message); return; } finally { $("ng-start").disabled = false; } }
        newRun(t ? toSeed(t) : randSeed(), ngVals); saveLocal(); $("newgame-panel").classList.add("hidden"); $("ng-note").style.display = "none"; $("seed-in").value = "";
        renderAll(); renderDisplayUI(); note(`New run started (seed ${S.seed}).`);
    };
    window.addEventListener("pagehide", saveLocal);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) { saveLocal(); sampleHist(true); push(true); }
        else if (HOST.on) { HOST.send({ t: "wake" }); renderAll(); }
        else advance(S) ? renderAll() : renderDynamic();
    });
}

async function fetchFresh(u) { // revalidate with the server; use the cached copy when offline
    try { const r = await fetch(u, { cache: "no-cache" }); if (r.ok) return r; } catch (e) { /* offline */ }
    return fetch(u, { cache: "force-cache" });
}

let MAPLIST = []; // real-world maps on offer (maps/index.json), for the New Game panel

async function loadMapList() { try { const r = await fetchFresh("maps/index.json"); MAPLIST = r.ok ? await r.json() : []; } catch (e) { MAPLIST = []; } }

async function ensureMap(id) { // reads a real-world map's raster once and hands it to the engine (map.js registerMap)
    if (MAPS[id]) return;
    if (typeof DecompressionStream === "undefined") throw new Error("this browser cannot read the map file (it needs DecompressionStream)");
    const mr = await fetchFresh(`maps/${id}.json`); if (!mr.ok) throw new Error(`map "${id}" not found (HTTP ${mr.status})`);
    const meta = await mr.json(), rr = await fetchFresh("maps/" + meta.file); if (!rr.ok) throw new Error(`map file ${meta.file} not found (HTTP ${rr.status})`);
    const bytes = new Uint8Array(await new Response(rr.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    MAPRAW[id] = { meta, bytes }; registerMap(meta, bytes);
}

const pageParams = () => typeof location !== "undefined" && typeof URLSearchParams !== "undefined" ? new URLSearchParams(location.search) : new Map();

async function init() {
    const q = pageParams(); if (q.has("screen") || q.has("panels")) return startSatellite(); // a second-screen window: shows a copy of the game, never runs it
    { const base = await (await fetchFresh("gamedata.json")).text(); Settlement.gameData = base; loadData(Settlement.modData ? Settlement.modData(base) : base); } if (Settlement.injectStyles) Settlement.injectStyles(); useSaveKeys(); await loadMapList();
    document.title = G.meta.title; $("game-h1").textContent = G.meta.title;
    S = loadLocal();
    if (S && S.map) await ensureMap(S.map); // a failure here stops the start-up with a message and leaves the save untouched
    if (S) { try { const pc = Settlement.packCheck && Settlement.packCheck(S); if (pc) throw new Error(pc); loadState(S); recenter(); } catch (e) { console.error(e); saveProblem = "Your saved game could not be loaded (" + e.message + ")."; S = null; try { localStorage.setItem(KEY + "_unusable", localStorage.getItem(KEY)); } catch (e2) { /* no room to keep a copy */ } } }
    if (!S) newRun(randSeed());
    await loadSettings(); mountPanels(); applyLayout(); window.addEventListener("resize", applyLayout); await useRenderer(); renderDisplayUI();
    loadCredsUI(); syncUI(); bindEvents(); bindDelegates(); startLinkMain();
    advance(S); checkUnlocks(S); renderAll();
    if (saveProblem) { // an old or damaged save: a fresh game is already running behind; the New Game panel says why and lets the player choose its settings
        openNewGame(); const n = $("ng-note"); n.textContent = saveProblem + " Saves are not carried over between incompatible versions, so a new game has been started. Choose its settings below, or press Cancel to keep this random one."; n.style.display = ""; saveProblem = null;
    }
    let ticks = 0;
    PERF.start(); // the ?perf overlay; does nothing without ?perf in the address
    if (pageParams().has("worker")) await HOST.start(); // the game runs in a Web Worker
    setInterval(() => PERF.t("tick", () => {
        if (HOST.on) { PERF.t("atmo", atmoTick); PERF.tick(); return; } // the worker keeps the clock; HOST.apply draws what it sends
        RUN(S).acted = false;
        const a = PERF.t("advance", () => advance(S)), b = RUN(S).acted; // advance includes your automation
        if (++ticks % 60 === 0) PERF.t("sanity", () => { sanity(S); (S.rivals || []).forEach(r => sanity(r.st)); });
        renderTick(a, b);
        PERF.t("atmo", atmoTick); // the time of day and season, if the renderer shows them
        PERF.t("history", () => sampleHist()); PERF.t("link", () => LINK.publish()); // second-screen windows, if any, get the new state
        PERF.tick();
    }), 1000);
    setInterval(() => PERF.t("save", saveLocal), G.meta.autoSaveMs);
}
Settlement.start = init;
