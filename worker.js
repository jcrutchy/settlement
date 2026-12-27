"use strict";
// The game in a Web Worker: this thread owns the state and runs the clock. host.js is the page's side.
//   page -> worker  { t: "init", files: [[name, source]], data }  the engine modules (modules.json "engine") and gamedata.json
//                   { t: "map", meta, bytes }     a real-world map, before a state that uses it
//                   { t: "load", S, epoch }       play this state from now on
//                   { t: "cmd", name, args }      a player command
//                   { t: "log", msg } / { t: "cloudRev", v } / { t: "wake" }
//   worker -> page  { t: "ready" } / { t: "error", msg } / { t: "state", S, epoch, full, unlocked, automated, events, cmd }

let S = null, epoch = 0, timer = null, ticks = 0, events = [], full = false, automated = false;

function send(extra) {
    postMessage({ t: "state", S, epoch, full, unlocked: false, automated, events, ...extra });
    events = []; full = false; automated = false;
}

function tick() {
    if (!S) return;
    RUN(S).acted = false;
    const unlocked = advance(S);
    if (RUN(S).acted) automated = true;
    if (++ticks % 60 === 0) { sanity(S); (S.rivals || []).forEach(r => sanity(r.st)); }
    send({ unlocked });
}

const HANDLERS = {
    init(m) {
        // importScripts, not eval: the modules share their top-level const and let, as they do on the page
        for (const [name, src] of m.files) { const u = URL.createObjectURL(new Blob([src + "\n//# sourceURL=" + name], { type: "text/javascript" })); importScripts(u); URL.revokeObjectURL(u); }
        loadData(m.data);
        Settlement.on("built", (st, t) => { if (st === S) events.push(["built", { x: t.x, y: t.y }]); });
        Settlement.on("demolished", st => { if (st === S) events.push(["demolished"]); });
        Settlement.on("changed", st => { if (st !== S) return; if (RUN(S).autoNote) automated = true; else full = true; });
        Settlement.on("away", () => { full = true; });
        postMessage({ t: "ready" });
    },
    map(m) { if (!MAPS[m.meta.id]) registerMap(m.meta, m.bytes); },
    load(m) {
        S = m.S; epoch = m.epoch; events = []; loadState(S); advance(S); full = true; send();
        if (!timer) timer = setInterval(guard(tick), 1000);
    },
    cmd(m) { if (!S) return; queueCommand(S, m.name, m.args); runCommands(S); full = true; send({ cmd: m.name }); },
    log(m) { if (S) { log(S, m.msg); send(); } },
    cloudRev(m) { if (S) S.cloudRev = m.v; },
    wake() { tick(); }
};

const guard = fn => (...a) => { try { fn(...a); } catch (e) { postMessage({ t: "error", msg: String((e && e.stack) || e) }); } };
onmessage = e => guard(HANDLERS[e.data.t])(e.data);
