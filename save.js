"use strict";
// Saving and the secret-gist sync.

const KEY0 = "settlement_save_v2", CREDS = "settlement_gist_creds", FILE0 = "settlement_save.json";
let KEY = KEY0, FILE = FILE0;
function useSaveKeys() { const sfx = Settlement.storageSuffix ? Settlement.storageSuffix() : ""; KEY = KEY0 + sfx; FILE = sfx ? FILE0.replace(/\.json$/, sfx + ".json") : FILE0; } // a game started with mods is kept (here and in the gist) apart from the plain game

const creds = () => { try { return JSON.parse(localStorage.getItem(CREDS) || "{}") || {}; } catch (e) { return {}; } }; // blocked storage or a corrupt value must not stop start-up

let saveFailed = false;

function saveLocal() { // a second-screen window only shows a copy of the game: it must never overwrite the real save
    if (LINK.sat) return;
    try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; }
    catch (e) { if (!saveFailed) { saveFailed = true; log(S, "Could not save in this browser (" + e.message + "). Push to the cloud or free some browser storage."); } }
}

let saveProblem = null; // why the saved game could not be used at start-up; the New Game panel tells the player (main.js)

function checkSave(p, where) { // a parsed save from storage, the cloud or a file: returns it, or throws an Error whose message says in plain words why it cannot be used
    if (!p || typeof p !== "object" || p.version === undefined) throw new Error(`${where} is not a Settlement save.`);
    if (p.version !== SAVE_VERSION) throw new Error(`${where} was made by an incompatible version of the game (save format ${p.version}; this version needs ${SAVE_VERSION}).`);
    if (!p.own || !p.res || !p.bld) throw new Error(`${where} is damaged: parts of the settlement are missing.`);
    return p;
}

function readSave(text, where) { let p; try { p = JSON.parse(text); } catch (e) { throw new Error(`${where} is not a Settlement save (it is not valid JSON).`); } return checkSave(p, where); }

function loadLocal() { // the browser's own save, or null (and saveProblem says why, if there was one that could not be used)
    let raw = null; try { raw = localStorage.getItem(KEY); } catch (e) { console.error(e); }
    if (!raw) return null;
    try { return readSave(raw, "Your saved game"); }
    catch (e) { saveProblem = e.message; try { localStorage.setItem(KEY + "_unusable", raw); } catch (e2) { /* no room to keep a copy */ } return null; } // the unusable save is kept under another key, not overwritten silently
}

function exportSave() { // downloads the game as a .json file, for backups and for moving between browsers
    if (LINK.sat) return;
    if (!HOST.on) advance(S); // the worker's copy is already current
    saveLocal();
    const blob = new Blob([JSON.stringify(S)], { type: "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `settlement-${S.seed}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    note("Game exported to a file.");
}

async function adoptSave(p, cloudRev) { // replaces the running game with a checked save (from the cloud or a file)
    if (p.map) await ensureMap(p.map);
    S = p; S.cloudRev = cloudRev ?? S.rev; placing = selTile = null; loadState(S); recenter(); if (HOST.on) HOST.load(S); else advance(S); saveLocal(); renderAll(); renderDisplayUI();
}

async function importSave(file) { // a file the player chose: it must be a save of this version; it replaces the current game only after a confirmation
    if (LINK.sat || !file) return;
    try {
        const p = readSave(await file.text(), "That file");
        if (!confirm(`Replace your current game with the one in this file (seed ${p.seed}, saved ${new Date(p.lastTick).toLocaleString()})? Your current game will be lost unless you exported it.`)) return;
        await adoptSave(p, p.cloudRev); note("Game loaded from a file.");
    } catch (e) { alert("Could not load the file: " + e.message); }
}

function setStatus(msg, isErr) { const el = $("sync-status"); el.style.color = isErr ? "var(--danger)" : "var(--accent)"; el.textContent = msg; }

function syncUI() {
    const c = creds(), ok = !!(c.token && c.gistId);
    $("pull-gist-btn").style.display = $("push-gist-btn").style.display = ok ? "inline-block" : "none";
}

function loadCredsUI() { const c = creds(); $("gist-token").value = c.token || ""; $("gist-id").value = c.gistId || ""; }

function saveCreds() {
    try { localStorage.setItem(CREDS, JSON.stringify({ token: $("gist-token").value.trim(), gistId: $("gist-id").value.trim() })); } catch (e) { setStatus("Could not store the token in this browser: " + e.message, true); }
    syncUI();
}

function clearCreds() { // so the token need not stay on a shared or borrowed computer
    try { localStorage.removeItem(CREDS); } catch (e) { /* nothing stored */ } loadCredsUI(); syncUI(); setStatus("Token and gist ID forgotten on this device.");
}

const gistHeaders = c => ({ Authorization: `Bearer ${c.token}`, Accept: "application/vnd.github+json" });

async function gistGet(c) { // the save in the gist, or null if there is none yet
    const r = await fetch(`https://api.github.com/gists/${c.gistId}`, { headers: gistHeaders(c) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const f = (await r.json()).files[FILE];
    if (!f) return null;
    let text = f.content;
    if (f.truncated) { // the API gives at most 1 MB of a file and cuts the rest off (a long game is bigger than that); the whole file is at raw_url. A secret gist's address is its own key, so no token is sent:
        // that would make the browser ask the host's permission first, which it may not give.
        const rr = await fetch(f.raw_url);
        if (!rr.ok) throw new Error(`the cloud save is over 1 MB and could not be fetched in full (HTTP ${rr.status}); Export saves it to a file`);
        text = await rr.text();
    }
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { throw new Error(`the cloud save could not be read (${e.message})`); }
}

// Conflict rule: rev counts player actions. cloudRev = the rev we last pulled/pushed.
// If the cloud's rev is higher than that, another device made progress we haven't seen.
async function push(auto) {
    if (LINK.sat) return;
    const c = creds(); if (!c.token || !c.gistId) return;
    if (auto && S.rev <= S.cloudRev) return; // nothing new to send
    try {
        if (!auto) setStatus("Checking cloud save...");
        const cloud = await gistGet(c);
        if (cloud && cloud.version === SAVE_VERSION && cloud.rev > S.cloudRev) {
            if (auto) return setStatus("Auto-sync skipped: cloud has progress from another device.", true);
            if (!confirm(`Cloud save has progress from another device (saved ${new Date(cloud.lastTick).toLocaleString()}). Overwrite it with this device?`)) return setStatus("Push cancelled.");
        }
        if (!HOST.on) advance(S);
        saveLocal();
        const r = await fetch(`https://api.github.com/gists/${c.gistId}`, {
            method: "PATCH", headers: { ...gistHeaders(c), "Content-Type": "application/json" },
            body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(S) } } })
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        S.cloudRev = S.rev; if (HOST.on) HOST.send({ t: "cloudRev", v: S.cloudRev }); saveLocal();
        setStatus(`Synced at ${new Date().toLocaleTimeString()}.`);
    } catch (e) { setStatus("Push failed: " + e.message, true); }
}

async function pull() {
    const c = creds(); if (!c.token || !c.gistId) return setStatus("Enter token and gist ID first.", true);
    try {
        setStatus("Fetching cloud save...");
        const cloud = await gistGet(c);
        if (!cloud) throw new Error("No save in the gist yet. Push one first.");
        checkSave(cloud, "The cloud save");
        if (S.rev > S.cloudRev && !confirm("This device has progress that hasn't been pushed. Replace it with the cloud save?")) return setStatus("Pull cancelled.");
        await adoptSave(cloud);
        setStatus("Loaded cloud save.");
    } catch (e) { setStatus("Pull failed: " + e.message, true); }
}
