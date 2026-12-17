"use strict";
// Performance overlay. Add ?perf to the page address (index.html?perf) and a small panel shows what the page costs, so a laggy long game can be measured
// on any device without DevTools. Without ?perf this file does nothing: PERF.t(name, fn) just calls fn.
//   phases   how long each part of the one-second loop takes (last, average and worst of the last two minutes), and the whole tick; rows p:<id> are single panels, flows the rates (the overlay shows the 20 costliest, Copy has all)
//   late     how far behind the one-second timer runs: if this grows, the page is too busy to keep up (that is what lag feels like)
//   fps      frames a second the browser actually draws; long tasks = stalls of 50 ms or more
//   map      mapDraw is every repaint of the map canvas, mapBase only the repaints of the cached picture (see ui-map.js); the counters show how many
//            frames rebuilt that picture whole, slid it (a drag past the margin repaints only the strip that came into view), patched it (a tile or building changed: only its area is repainted) and how many frames drew it (a healthy pan or flow-line animation is nearly all reuse)
//   growth   DOM nodes, JS heap (Chrome only), localStorage size and the history rows, each with its change since the overlay started:
//            anything that keeps rising with the length of a game is a leak or an ever-growing list
// "Copy" puts the whole report on the clipboard as JSON, to paste into a chat.
const PERF = (() => {
    const on = typeof location !== "undefined" && typeof performance !== "undefined" && new URLSearchParams(location.search).has("perf");
    const KEEP = 120, ph = {}, base = {}, ctr = {};
    let box = null, text = null, last = 0, late = [], frames = 0, fps = 0, fpsT = 0, longN = 0, longMs = 0, started = 0, shown = 0;

    function t(name, fn) {
        if (!on) return fn();
        const a = performance.now();
        try { return fn(); } finally { const d = performance.now() - a, L = ph[name] || (ph[name] = { n: 0, v: [] }); L.n++; L.v.push(d); if (L.v.length > KEEP) L.v.shift(); }
    }

    const n = name => { if (on) ctr[name] = (ctr[name] || 0) + 1; }; // counts an event (the map's picture rebuilt or reused)

    const stat = L => { const v = L.v, s = v.reduce((a, x) => a + x, 0); return { n: L.n, last: v[v.length - 1], avg: s / v.length, max: Math.max(...v) }; };

    function storage() { // characters held per localStorage key (about twice that in bytes)
        const o = {}; let all = 0;
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), n = k.length + (localStorage.getItem(k) || "").length; o[k] = n; all += n; } } catch (e) { /* no storage */ }
        return { total: all, keys: o };
    }

    function gauges() { // what could grow with the length of a game
        const g = {}, st = storage();
        g.dom = document.getElementsByTagName("*").length;
        g.heapMB = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null;
        g.storageKB = Math.round(st.total / 1024);
        g.historyRows = typeof H !== "undefined" && H ? H.tiers.map(x => x.length).join("/") : "-";
        g.logs = S && S.logs ? S.logs.length : 0;
        g.warLog = S && S.warLog ? S.warLog.length : 0;
        g.tiles = typeof ownedCount === "function" && S ? ownedCount(S) : 0;
        g.gameMin = S ? Math.round(S.time / 60) : 0;
        return { g, st };
    }

    function report() {
        const { g, st } = gauges(), p = {};
        for (const k in ph) p[k] = stat(ph[k]);
        const lm = late.length ? Math.max(...late) : 0, la = late.length ? late.reduce((a, x) => a + x, 0) / late.length : 0;
        return { when: new Date().toISOString(), page: location.pathname, ua: navigator.userAgent, wallMin: Math.round((performance.now() - started) / 60000 * 10) / 10,
            gauges: g, growth: Object.fromEntries(Object.keys(g).filter(k => typeof g[k] === "number" && typeof base[k] === "number").map(k => [k, Math.round((g[k] - base[k]) * 10) / 10])),
            phasesMs: Object.fromEntries(Object.keys(p).map(k => [k, { n: p[k].n, last: +p[k].last.toFixed(2), avg: +p[k].avg.toFixed(2), max: +p[k].max.toFixed(2) }])),
            timerLateMs: { avg: +la.toFixed(1), max: +lm.toFixed(1) }, counts: { ...ctr }, fps, longTasks: longN, longTaskMs: Math.round(longMs), storageKeysKB: Object.fromEntries(Object.keys(st.keys).map(k => [k, Math.round(st.keys[k] / 1024)])) };
    }

    function draw() {
        const r = report(), rows = Object.keys(r.phasesMs).sort((a, b) => r.phasesMs[b].avg - r.phasesMs[a].avg).slice(0, 20).map(k => {
            const s = r.phasesMs[k]; return `${k.padEnd(13)}${s.avg.toFixed(1).padStart(6)} avg ${s.max.toFixed(1).padStart(6)} max`;
        });
        const gr = r.growth, gx = k => (gr[k] > 0 ? "+" : "") + (gr[k] ?? 0);
        text.textContent = [`perf  game ${r.gauges.gameMin} min, page ${r.wallMin} min`, ...rows,
            `timer late ${r.timerLateMs.avg} avg ${r.timerLateMs.max} max ms`, `fps ${r.fps}  long tasks ${r.longTasks} (${r.longTaskMs} ms)`, `map picture: ${r.counts.mapBuild || 0} rebuilt, ${r.counts.mapShift || 0} slid, ${r.counts.mapPatch || 0} patched, ${r.counts.mapBlit || 0} drawn`,
            `dom ${r.gauges.dom} (${gx("dom")})  heap ${r.gauges.heapMB ?? "n/a"} MB (${gx("heapMB")})`,
            `storage ${r.gauges.storageKB} KB (${gx("storageKB")})  history ${r.gauges.historyRows}`, `tiles ${r.gauges.tiles}  logs ${r.gauges.logs}  wars ${r.gauges.warLog}`].join("\n");
        return r;
    }

    function mount() {
        box = document.createElement("div");
        box.style.cssText = "position:fixed;left:4px;bottom:4px;z-index:99999;background:rgba(10,12,16,.88);color:#9fe870;font:11px/1.35 ui-monospace,monospace;padding:6px 8px;border:1px solid #30363d;border-radius:6px;max-width:92vw";
        text = document.createElement("pre"); text.style.cssText = "margin:0;white-space:pre";
        const row = document.createElement("div"), btn = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.style.cssText = "margin:4px 4px 0 0;font:inherit;padding:2px 8px"; b.onclick = fn; row.append(b); };
        btn("Copy", async () => { const j = JSON.stringify(draw(), null, 1); try { await navigator.clipboard.writeText(j); } catch (e) { const a = document.createElement("textarea"); a.value = j; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); } });
        btn("Reset", () => { for (const k in ph) delete ph[k]; for (const k in ctr) delete ctr[k]; late = []; longN = longMs = 0; Object.assign(base, gauges().g); });
        btn("Hide", () => { box.style.display = "none"; });
        box.append(text, row); document.body.append(box);
    }

    function frame(ts) { frames++; if (ts - fpsT >= 2000) { fps = Math.round(frames * 1000 / (ts - fpsT) * 10) / 10; frames = 0; fpsT = ts; } requestAnimationFrame(frame); }

    function start() { // called once the game is running
        if (!on || box) return;
        started = performance.now(); mount(); Object.assign(base, gauges().g);
        requestAnimationFrame(ts => { fpsT = ts; frame(ts); });
        try { new PerformanceObserver(l => l.getEntries().forEach(e => { longN++; longMs += e.duration; })).observe({ entryTypes: ["longtask"] }); } catch (e) { /* not supported (Safari, Firefox) */ }
    }

    function tick() { // end of every one-second tick
        if (!on) return;
        const now = performance.now(); if (last) { late.push(Math.abs(now - last - 1000)); if (late.length > KEEP) late.shift(); } last = now;
        if (box && now - shown >= 2000) { shown = now; draw(); }
    }

    return { on, t, n, start, tick, report };
})();
