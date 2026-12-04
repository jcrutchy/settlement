// Resource flow lines: zoomed in, every worked deposit tile gets a route to its nearest depot with pulses along it. Checks the routes against the hauling
// model, when the lines show, and that the pulses move. Uses the page layer with a recording canvas.
const path = require("path"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, ["kernel.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js", "pools.js", "colony.js", "ui.js", "save.js"], { ui: true });
    const W = 390, H = 520, orig = ctx.document.getElementById; ctx.document.getElementById = id => id === "map" ? { clientWidth: W, clientHeight: H } : orig(id);
    ctx.performance = { now: () => Date.now() }; ctx.window.performance = ctx.performance; // the harness pins the clock at 0
    const rec = () => { const r = { strokes: 0, dashes: [], offsets: [] }; ctx.__c = new Proxy({}, { get: (t, k) => k === "stroke" ? () => r.strokes++ : k === "setLineDash" ? d => r.dashes.push(d) : () => {}, set: (t, k, v) => { if (k === "lineDashOffset") r.offsets.push(v); return true; } }); return r; };

    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values }); for (let i = 0; i < 400; i++) { step(S, 1); runAuto(S, true); }`);
    const n = run("flowRoutes().length"), free = run("G.map.freeRadius");
    ok(n > 0, `after a few minutes of play there are ${n} flow routes`);
    ok(run("flowRoutes().every(r => { const p = S.own[K(r.x1, r.y1)]; return p && isDepot(p.b) && r.len === dist({ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }) && r.far === (r.len > G.map.freeRadius) && r.flow > 0 && r.loss >= 0 && r.loss <= 1 && (r.loss > 0) === r.far; })"), "every route ends at a depot, its length is the hauling distance, far means beyond the free radius, and loss grows from there");
    ok(run("flowRoutes().every(r => { const t = S.own[K(r.x0, r.y0)]; return t && !isDepot(t.b); })"), "every route starts on one of your own tiles");

    run("SETTINGS.layout.flows = undefined");
    ok(run("(zoom = 8, flowsOn())") === false && run("(zoom = 20, flowsOn())") === true, "the lines show only when zoomed in (and not in the far view)");
    run("SETTINGS.layout.flows = false"); ok(run("flowsOn()") === false, "and can be switched off in the Display settings"); run("SETTINGS.layout.flows = undefined");

    run("zoom = 20; cam = { x: S.center.x + 0.5, y: S.center.y + 0.5 }");
    let r = rec(); run(`drawFlows(__c, ${W}, ${H})`);
    ok(r.strokes >= 2 && r.dashes.some(d => d.length === 2 && d[0] > 0) && r.offsets.length > 0, `drawing a frame strokes ${r.strokes} lines, including dashed pulses`);
    const a = r.offsets.slice(); const t0 = Date.now(); while (Date.now() - t0 < 40); r = rec(); run(`drawFlows(__c, ${W}, ${H})`);
    ok(r.offsets.length === a.length && r.offsets.some((v, i) => v !== a[i]), "the pulses move from one frame to the next");

    run("cam = { x: S.center.x + 5000, y: S.center.y + 5000 }"); r = rec(); run(`drawFlows(__c, ${W}, ${H})`);
    ok(r.strokes === 0, "routes outside the view are not drawn");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
