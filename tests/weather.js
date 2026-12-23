// Weather from events and seasonal fields. An event with sky data records S.sky when it fires (and one without does not); skyNow() eases it in and out and ends it; the overlay draws every kind at every zoom
// without a bad coordinate or an exception; clouds thicken in a storm and clear in a drought; fields change colour through the year, by hemisphere phase, and Painted draws them.
const path = require("path"), fs = require("fs"), root = path.join(__dirname, ".."), { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    for (const r of ["classic", "painted"]) require("vm").runInContext(fs.readFileSync(path.join(root, `render-${r}.js`), "utf8"), ctx);
    run("S = startNew(26, null, {})");
    const ev = id => `G.events.find(e => e.id === "${id}")`;
    ok(run("S.sky") === undefined || run("S.sky") === null, "a new game has clear skies");
    run(`S.time = 1000; fireEvent(S, ${ev("storm")})`); let s = run("S.sky"); ok(s && s.kind === "rain" && s.id === "storm" && s.t === 1000 && s.dur === 150, "a storm records its sky (rain, from now, for the time the data gives)");
    run(`S.sky = null; fireEvent(S, ${ev("bandits")})`); ok(!run("S.sky"), "an event with no sky data leaves the sky alone");
    run(`S.time = 1000; fireEvent(S, ${ev("hard_winter")})`); ok(run("S.sky.kind") === "snow" && run("S.sky.dur") === 480, "a hard winter snows for eight minutes");
    ok(JSON.stringify(run("S.sky")) === JSON.stringify(JSON.parse(JSON.stringify(run("S.sky")))), "and it is plain data, so it saves");
    const kAt = age => { run(`S.time = ${1000 + age}`); const n = run("skyNow()"); return n ? n.k : null; };
    ok(kAt(0) === 0 && kAt(240) === 1 && kAt(470) < 0.2 && kAt(470) > 0, "it eases in, stays full and eases out"); ok(kAt(480) === null && kAt(-5) === null, "and then it is over (and was not before it began)");
    ok(run("atmosphere({ weather: false }).sky") === null && (run(`S.time = 1240; atmosphere({}).sky`) || {}).kind === "snow", "the weather can be switched off, and atmosphere() carries it");

    // drawn
    const cnt = {}, mk = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : k === "measureText" ? () => ({ width: 10 }) : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "createImageData" ? (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) : (...a) => { cnt[k] = (cnt[k] || 0) + 1; if (a.some(v => typeof v === "number" && !isFinite(v))) cnt.bad = (cnt.bad || 0) + 1; }, set: (t, k, v) => { t[k] = v; if (k === "fillStyle") (cnt.fills = cnt.fills || []).push(v); return true; } });
    const place = list => { ctx.__l = list; run(`S.own = {}; for (const [x, y, b] of __l) S.own[K(x, y)] = { x, y, b }; S.rev++; S.rivals = []`); };
    place([[0, 0, "center"], ...[1, 2, 3, 4, 5, 6].map(x => [x, 0, "hut"]), ...[1, 2, 3, 4].map(x => [x, 1, "hut"])]);
    const sky = (kind, id, age) => run(`S.time = 5000; S.sky = { id: "${id}", kind: "${kind}", t: 5000 - ${age}, dur: 400, seed: 7 }`);
    const go = (z, o) => { for (const k in cnt) delete cnt[k]; ctx.__c = mk(); ctx.__o = { wildlife: false, ...o }; run(`SETTINGS.render.renderer = "painted"; SETTINGS.render.options.painted = __o; zoom = ${z}; cam = { x: 3.5, y: 0.5 }; globalThis.__a = atmosphere(optsOf(RENDERERS.painted)); drawAtmosphere(__c, 800, 500, __a, ${z >= 6})`); return { ...cnt }; };
    for (const [kind, id] of [["rain", "storm"], ["rain", "flood"], ["snow", "hard_winter"], ["mist", "mild_winter"], ["dry", "drought"], ["fire", "fire"], ["dust", "earthquake"], ["eclipse", "eclipse"], ["comet", "comet"], ["festive", "fair"]]) {
        sky(kind, id, 200); let bad = 0, thrown = false; for (const z of [2, 6, 14, 40, 120]) { const r = go(z); bad += r.bad || 0; }
        thrown = !!run(`FXOFF.weather || false`); ok(bad === 0 && !thrown, `${id} (${kind}) draws at every zoom without a bad coordinate or an exception`); run("delete FXOFF.weather");
    }
    sky("rain", "storm", 200); ok(go(40).stroke >= 1, "rain is strokes"); sky("snow", "hard_winter", 200); ok(go(40).fillRect >= 50, "snow is flakes");
    sky("fire", "fire", 200); const fireA = go(50); ok(fireA.quadraticCurveTo >= 5, "fire is flames, on some of your buildings"); sky("fire", "fire", 200); ok(go(8).quadraticCurveTo === undefined, "but not a speck at a far zoom");
    ok(run("skyFires(__a).length") >= 1 && run("skyFires(__a).length") <= 5 && run("skyFires(__a).every(t => t.b && t.b !== 'center')"), "a handful of buildings burn, never the town centre");
    sky("festive", "fair", 200); const fe = go(40); ok(fe.quadraticCurveTo >= 5 && fe.fillRect >= 10, "a festival is bunting between the buildings and sparks over the town"); sky("festive", "fair", 200); ok((go(8).quadraticCurveTo || 0) === 0, "bunting only when you can see it");
    sky("rain", "storm", 200); run("SETTINGS.render.options.painted = {}; for (const k in FXOFF) delete FXOFF[k]"); ok(run("skyOn()") === true, "weather keeps the map repainting while it lasts"); run("S.sky = null"); run(`SETTINGS.render.options.painted = { clouds: "off", life: false, wildlife: false }`); ok(run("skyOn()") === false, "and not when it is over");
    sky("dry", "drought", 200); const dry = run(`(() => { const a = atmosphere({ clouds: "shadow" }); return a.sky.k; })()`); ok(dry === 1, "a drought is at full strength after the first eighth of its time");

    // clouds in weather (they need offscreen canvases: stand-ins that record what they are given)
    const oce = ctx.document.createElement; ctx.document.createElement = tag => tag === "canvas" ? { width: 1, height: 1, getContext: () => mk() } : oce(tag); run("CLD.tex = undefined");
    const alphas = (kind, id, o) => { sky(kind, id, 200); for (const k in cnt) delete cnt[k]; const rec = mk(), as = []; const orig = rec; ctx.__c = new Proxy(orig, { set: (t, k, v) => { if (k === "globalAlpha") as.push(v); t[k] = v; return true; } }); run(`SETTINGS.render.options.painted = ${JSON.stringify(o)}; zoom = 12; cam = { x: 3.5, y: 0.5 }; S.time = 5000; drawClouds(__c, 800, 500, atmosphere(optsOf(RENDERERS.painted)))`); return as.filter(v => v > 0).reduce((a, b) => a + b, 0); };
    const clear = (() => { run("S.sky = null"); const as = []; ctx.__c = new Proxy(mk(), { set: (t, k, v) => { if (k === "globalAlpha") as.push(v); t[k] = v; return true; } }); run(`SETTINGS.render.options.painted = { clouds: "shadow" }; zoom = 12; cam = { x: 3.5, y: 0.5 }; S.time = 5000; drawClouds(__c, 800, 500, atmosphere(optsOf(RENDERERS.painted)))`); return as.filter(v => v > 0).reduce((a, b) => a + b, 0); })();
    ok(alphas("rain", "storm", { clouds: "shadow" }) > clear, "clouds' shadows thicken in a storm"); ok(alphas("dry", "drought", { clouds: "shadow" }) < clear, "and clear in a drought"); ok(alphas("mist", "mild_winter", { clouds: "off" }) > 0, "a mild winter's mist brings cloud even with clouds switched off");

    // data
    const vm = require("vm"), vctx = { window: {}, console }; vm.createContext(vctx); vm.runInContext(fs.readFileSync(path.join(root, "validate.js"), "utf8"), vctx);
    const data = () => JSON.parse(fs.readFileSync(path.join(root, "gamedata.json"), "utf8")), check = d => vctx.window.validateGameData(d).filter(o => o.level === "error").map(o => o.where + ": " + o.msg).join(" | ");
    let d = data(); ok(check(d) === "" && d.events.filter(e => e.sky).length >= 12, "the data has sky for the events that have weather, and passes validation");
    d = data(); d.events.find(e => e.id === "storm").sky.kind = "hail"; ok(/sky.kind must be one of/.test(check(d)), "a sky kind that does not exist is caught"); d = data(); d.events.find(e => e.id === "storm").sky.dur = 0; ok(/sky.dur/.test(check(d)), "as is a duration of nothing");

    // fields through the year
    run("SETTINGS.render.renderer = 'painted'; SETTINGS.render.options.painted = { seasons: 'normal', clouds: 'off', life: false }; S.sky = null");
    place([[0, 0, "center"], [1, 0, "farm"], [2, 0, "hut"]]);
    const fills = t => { run(`S.time = ${t}; ATMO = atmosphere(optsOf(RENDERERS.painted))`); for (const k in cnt) delete cnt[k]; ctx.__c = mk(); run(`SETTINGS.render.renderer = "painted"; zoom = 40; cam = { x: 1.5, y: 0.5 }; BASE && (BASE.cv = null, BASE.key = ""); RENDERERS.painted.draw({ ctx: __c, W: 600, H: 400, cam, zoom, time: 0, world: WORLD, opts: optsOf(RENDERERS.painted) })`); return (cnt.fills || []).join("|"); };
    const young = fills(190), ripe = fills(500), winter = fills(1100);
    ok(/rgb\(1[2-4]\d,1[67]\d,[78]\d\)/.test(young), "in spring a field is the green of young shoots");
    ok(/rgb\(205,174,79\)/.test(ripe), "by midsummer it is ripe gold");
    ok(/rgb\(1[6-9]\d,1[6-9]\d,1[6-9]\d\)/.test(winter) && !/rgb\(205,174,79\)/.test(winter), "and in deep winter it is bare soil under snow");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
