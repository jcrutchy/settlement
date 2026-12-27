"use strict";
// The page's side of worker.js (on with ?worker in the address). While HOST.on, S here is a copy that is replaced after every tick and command:
// the page draws it and saves it, and never changes it itself. Anything that would change the game goes through HOST.send.

const HOST = { on: false, w: null, epoch: 0 };
const MAPRAW = {}; // what registerMap was given, to pass a real-world map on to the worker

HOST.send = m => HOST.w.postMessage(m);

HOST.load = function (st) { // a new game or a loaded save
    if (st.map && MAPRAW[st.map]) HOST.send({ t: "map", ...MAPRAW[st.map] });
    HOST.send({ t: "load", S: st, epoch: ++HOST.epoch });
};

function note(msg) { HOST.on ? HOST.send({ t: "log", msg }) : log(S, msg); } // a line in the game log, from the page

HOST.apply = function (m) {
    if (m.epoch !== HOST.epoch) return; // left over from a game that has since been replaced
    const top = S.logs[0];
    adoptState(S, m.S);
    m.events.forEach(([name, t]) => { if (name === "built") selTile = K(t.x, t.y); placing = null; });
    if (m.cmd && m.cmd.startsWith("set")) saveLocal();
    if (!document.hidden) { m.full ? renderAll() : renderTick(m.unlocked, m.automated); if (S.logs[0] !== top) renderLogs(); }
    else if (m.full || m.automated) panelsStale = true;
    sampleHist(); LINK.publish(m.full);
};

HOST.start = function () { // resolves true once the worker runs the game; false leaves it on the page
    const names = Settlement.engine || [], src = Settlement.sources || {};
    if (typeof Worker === "undefined" || !names.length || !names.every(n => src[n])) return Promise.resolve(false);
    if (((Settlement.picked || {}).list || []).length) { console.warn("Settlement: mods are on, so the game stays on the page"); return Promise.resolve(false); }
    return new Promise(done => {
        const fail = why => { console.error("Settlement: the worker could not start, so the game stays on the page. " + why); if (HOST.w) HOST.w.terminate(); HOST.w = null; done(false); };
        try { HOST.w = new Worker("worker.js"); } catch (e) { return fail(e.message); }
        HOST.w.onerror = e => HOST.on ? console.error("Settlement worker:", e.message) : fail(e.message);
        HOST.w.onmessage = e => {
            const m = e.data;
            if (m.t === "ready") { HOST.on = true; HOST.load(S); done(true); }
            else if (m.t === "state") PERF.t("apply", () => HOST.apply(m));
            else if (m.t === "error") HOST.on ? console.error("Settlement worker: " + m.msg) : fail(m.msg);
        };
        HOST.send({ t: "init", files: names.map(n => [n, src[n]]), data: Settlement.gameData });
    });
};
