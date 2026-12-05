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
    $("claim-tile-btn").onclick = claimTile;
    $("sea-btn").onclick = seaTile;
    $("move-btn").onclick = startMove; bindMap();
    $("demolish-btn").onclick = () => armed($("demolish-btn"), "Tap again: demolish", () => demolish(S, selTile), selTile);
    $("local-save-btn").onclick = () => { saveLocal(); log(S, "Game saved locally."); };
    $("hard-reset-btn").onclick = openNewGame;
    $("ng-cancel").onclick = () => $("newgame-panel").classList.add("hidden");
    $("ng-start").onclick = async () => {
        const t = $("seed-in").value.trim();
        if (ngVals.map) { try { $("ng-start").disabled = true; await ensureMap(ngVals.map); } catch (e) { alert("Could not load the map: " + e.message); return; } finally { $("ng-start").disabled = false; } }
        newRun(t ? toSeed(t) : randSeed(), ngVals); saveLocal(); $("newgame-panel").classList.add("hidden"); $("seed-in").value = "";
        renderAll(); renderDisplayUI(); log(S, `New run started (seed ${S.seed}).`);
    };
    window.addEventListener("pagehide", saveLocal);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) { saveLocal(); sampleHist(true); push(true); }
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
    registerMap(meta, new Uint8Array(await new Response(rr.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()));
}

const pageParams = () => typeof location !== "undefined" && typeof URLSearchParams !== "undefined" ? new URLSearchParams(location.search) : new Map();

async function init() {
    const q = pageParams(); if (q.has("screen") || q.has("panels")) return startSatellite(); // a second-screen window: shows a copy of the game, never runs it
    loadData(await (await fetchFresh("gamedata.json")).text()); await loadMapList();
    document.title = G.meta.title; $("game-h1").textContent = G.meta.title;
    S = loadLocal();
    if (S && S.map) await ensureMap(S.map); // a failure here stops the start-up with a message and leaves the save untouched
    if (S) { loadState(S); recenter(); } else newRun(randSeed());
    await loadSettings(); mountPanels(); applyLayout(); window.addEventListener("resize", applyLayout); await useRenderer(); renderDisplayUI();
    loadCredsUI(); syncUI(); bindEvents(); bindDelegates(); startLinkMain();
    advance(S); checkUnlocks(S); renderAll();
    let ticks = 0;
    setInterval(() => {
        const a = advance(S), b = runAuto(S);
        if (++ticks % 60 === 0) sanity(S);
        a || b ? renderAll() : renderDynamic();
        sampleHist(); LINK.publish(); // second-screen windows, if any, get the new state
    }, 1000);
    setInterval(saveLocal, G.meta.autoSaveMs);
}
Settlement.start = init;
