// Packs (mods.js): manifest checks, merging data, overrides of the simulation, the calendar and shocks, observing and fitting, and the macro pack run end to end.
const path = require("path"), root = path.join(__dirname, ".."), { loadNew } = require("./harness");
const FILES = ["kernel.js", "mods.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"];
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const J = JSON.stringify;
(async () => {
    // --- manifest checks and merging, with no pack loaded ---
    let { run } = await loadNew(root, FILES);
    const good = { api: 1, id: "t", data: { mode: "extend", files: ["a.json"] }, params: { p: { value: 1, min: 0, max: 2 } }, features: { "panel.x": false, hide: ["#a .b"] } };
    const errs = m => run(`Settlement.checkPack(${J(m)})`);
    ok(errs(good).length === 0, "a good manifest has no problems");
    ok(errs({ ...good, api: 2 }).length === 1, "an unknown api version is refused");
    ok(errs({ ...good, id: "Bad Id" }).length === 1, "an id with capitals or spaces is refused");
    ok(errs({ ...good, data: { mode: "merge", files: ["a.json"] } }).length === 1, "data.mode must be replace or extend");
    ok(errs({ ...good, params: { p: { value: 5, min: 0, max: 2 } } }).length === 1, "a param outside its own min and max is refused");
    ok(errs({ ...good, features: { hide: ["a { color: red }"] } }).length === 1, "a hide selector that is not a plain selector is refused");
    ok(errs({ ...good, time: { start: 1960, secondsPerYear: 0 } }).length === 1, "secondsPerYear must be positive");
    const merged = JSON.parse(run(`JSON.stringify(Settlement.mergeData(${J({ a: [{ id: "x", n: 1, k: { u: 1, v: 2 } }, { id: "y", n: 2 }, { id: "w" }], o: { p: 1, q: 2 }, s: [1, 2] })}, ${J({ a: [{ id: "x", k: { v: 9 } }, { id: "z", n: 3 }, { id: "y", $replace: true, m: 7 }], o: { q: 5 }, s: [3], $remove: { a: ["w"] } })}))`));
    ok(J(merged) === J({ a: [{ id: "x", n: 1, k: { u: 1, v: 9 } }, { id: "y", m: 7 }, { id: "z", n: 3 }], o: { p: 1, q: 5 }, s: [3] }), "extend merges lists by id (adding, merging, replacing), objects by key, replaces plain lists, and $remove deletes from the base first");
    ok(run(`Settlement.modData("{\\"a\\":1}")`) === '{"a":1}', "with no pack the rules text comes back untouched");
    ok(run(`(() => { const r = Settlement.parseSeries("# note\\nyear,value\\n2000,5\\n1990;3\\n", "x.csv"); return JSON.stringify(r); })()`) === "[[1990,3],[2000,5]]", "a CSV reference is read, sorted, and its header and comments skipped");

    // --- overrides of the simulation ---
    ({ run } = await loadNew(root, FILES));
    run(`__S = startNew(1); globalThis.__calls = [];
        Settlement.override("step", (S, dt, next) => { __calls.push("outer"); return next(S, dt); });
        Settlement.override("step", (S, dt, next) => { __calls.push("inner"); return next(S, dt); });
        Settlement.on("beforeStep", () => __calls.push("before")); Settlement.on("afterStep", () => __calls.push("after")); const t0 = __S.time; step(__S, 1); globalThis.__dt = __S.time - t0;`);
    ok(run("__calls.join()") === "before,inner,outer,after", "overrides chain, the one registered last outermost, and the before/after events surround them (" + run("__calls.join()") + ")");
    ok(run("__dt") === 1, "a wrapping override that calls next still lets the built-in step run");
    run(`globalThis.__r = Settlement.overrides.step.slice(); Settlement.overrides.step.length = 0; Settlement.override("step", (S, dt) => { S.time += 100; }); const t1 = __S.time; step(__S, 1); globalThis.__dt2 = __S.time - t1;`);
    ok(run("__dt2") === 100, "an override that does not call next replaces the step");
    run(`Settlement.overrides.step.length = 0; Settlement.override("step", () => { throw new Error("bad"); }); const t2 = __S.time; step(__S, 1); globalThis.__dt3 = __S.time - t2;`);
    ok(run("__dt3") === 1, "an override that throws is skipped and the step still runs once");
    run(`Settlement.overrides.step.length = 0; Settlement.override("flows", (S, dt, next) => { const f = next(S, dt); f.R.food.p += 1000; return f; });`);
    ok(run("flows(__S, 1).R.food.p >= 1000"), "flows can be wrapped too");

    // --- the macro pack end to end ---
    const load = async () => { const h = await loadNew(root, FILES, { mods: ["macro"] }); h.run(`__S = startNew(1, undefined, GP.newGame.presets[0].values)`); return h; };
    const years = (h, y) => { for (let i = 0; i < y * 20; i++) { h.clock.now += 1000; h.run(`advance(__S, ${h.clock.now})`); } };
    let h = await load(); run = h.run;
    ok(run("G.meta.title") === "World economy" && run("G.resources.length") === 1, "replace mode swaps the game's rules for the pack's");
    ok(run("JSON.stringify(__S.packs)") === '["macro"]', "a run started with a pack remembers it");
    ok(run("Settlement.packCheck(__S)") === null && /without mods|saved with/.test(run("(() => { const S = JSON.parse(JSON.stringify(__S)); delete S.packs; return Settlement.packCheck(S); })()")), "a save made without the pack is recognised as different");
    ok(run("Settlement.feature('panel.stock') === false && Settlement.feature('panel.nothing') === true && /#toggle-auto-btn/.test(Settlement.hideCss())"), "features switch panels off and hide selectors");
    ok(run("Settlement.reference('world_gdp_index') !== null && Settlement.reference('world_inflation') === null"), "a reference file that is missing and marked optional is left out, one that is there is read");
    years(h, 10);
    ok(Math.abs(run("Settlement.year(__S)") - 1970) < 0.06, "ten model years pass in 200 game seconds (" + run("Settlement.year(__S).toFixed(2)") + ")");
    const gdp10 = run("Math.exp(__S.macro.lnY)"), obs = run("__S.obs.gdp.length");
    ok(gdp10 > 125 && gdp10 < 160 && obs >= 38, `GDP grows (100 to ${gdp10.toFixed(0)}) and is recorded every quarter (${obs} points)`);
    ok(["gdp", "growth", "inflation", "unemployment", "share.adv", "share.chn", "share.row"].every(k => run(`!!__S.obs[${J(k)}]`)), "output, growth, inflation, unemployment and the blocs' shares are all recorded");
    ok(Math.abs(run("['share.adv','share.chn','share.row'].reduce((a, k) => a + __S.obs[k].slice(-1)[0][1], 0)") - 100) < 1e-6, "the blocs' shares add up to 100");
    const a = run("JSON.stringify(__S.obs)");
    const h2 = await load(); years(h2, 10);
    ok(h2.run("JSON.stringify(__S.obs)") === a, "the same pack and seed give exactly the same run");
    h2.run(`Settlement.setParams("macro", { "saving.adv": 0.1, alpha: 99 })`);
    ok(h2.run(`Settlement.param("macro", "saving.adv")`) === 0.1 && h2.run(`Settlement.param("macro", "alpha")`) === 0.6, "params can be set from outside and are held inside their bounds");
    h2.run(`Settlement.setParams("macro", { alpha: 0.35, "saving.adv": 0.1, "saving.chn": 0.1, "saving.row": 0.1 })`); h2.run(`__S = startNew(1, undefined, GP.newGame.presets[0].values)`); years(h2, 10);
    ok(h2.run("Math.exp(__S.macro.lnY)") < gdp10 * 0.98, `changing a param changes the run (saving 0.1 gives ${h2.run("Math.exp(__S.macro.lnY).toFixed(0)")} against ${gdp10.toFixed(0)})`);
    h2.run(`Settlement.resetParams("macro")`);
    ok(h2.run(`Settlement.param("macro", "saving.adv")`) === 0.22, "resetting restores the manifest values");
    ok(run(`Settlement.shockAt(1974.5, "inflation")`) > 0.03 && run(`Settlement.shockAt(1970, "demand")`) === 0 && run(`Settlement.shockAt(1985, "tfp:chn")`) > 0.015 && run(`Settlement.shockAt(1985, "tfp:adv")`) === 0, "dated events push only while they last and only on what they are aimed at");
    const h3 = await load(); years(h3, 50); // to 2010: the crisis of 2008-09 is in the past
    const v = (k, y) => h3.run(`(() => { const a = __S.obs[${J(k)}].find(p => p[0] >= ${y}); return a[1]; })()`);
    ok(v("growth", 2009.5) < v("growth", 2005) - 1, `growth is lower during the 2008 shock than before it (${v("growth", 2009.5).toFixed(2)} against ${v("growth", 2005).toFixed(2)})`);
    ok(v("unemployment", 2009.5) > v("unemployment", 2005) + 0.8, `unemployment rises with the gap (${v("unemployment", 2009.5).toFixed(1)} against ${v("unemployment", 2005).toFixed(1)})`);
    ok(v("inflation", 1975.5) > v("inflation", 1970) + 2, `the oil shock lifts inflation (${v("inflation", 1975.5).toFixed(1)} against ${v("inflation", 1970).toFixed(1)})`);
    ok(v("share.chn", 2009.5) > v("share.chn", 1980) + 5, `China's share of world output grows (${v("share.chn", 1980).toFixed(1)} to ${v("share.chn", 2009.5).toFixed(1)}%)`);
    const fe = JSON.parse(h3.run(`JSON.stringify(Settlement.fitError(__S, "gdp", "world_gdp_index"))`));
    ok(fe.n > 150 && fe.rmse > 0 && fe.rmse < 0.4, `the error against the reference trend is measured (${(fe.rmse * 100).toFixed(1)}% over ${fe.n} points)`);
    const fe2 = JSON.parse(h3.run(`JSON.stringify(Settlement.fitError(__S, "gdp", "world_gdp_index", { from: 2000 }))`));
    ok(fe2.n < fe.n && fe2.n > 30, "the error can be measured over part of the period only (a held-out stretch)");
    // randomness: off by default, repeatable from the seed, and part of the saved state
    const noisy = async () => { const n = await load(); n.run(`Settlement.setParams("macro", { noise: 1 })`); n.run(`__S = startNew(1, undefined, GP.newGame.presets[0].values)`); years(n, 10); return n; };
    const n1 = await noisy(), n2 = await noisy();
    ok(n1.run("JSON.stringify(__S.obs.gdp)") === n2.run("JSON.stringify(__S.obs.gdp)") && n1.run("JSON.stringify(__S.obs.gdp)") !== a.match(/"gdp":(\[\[.*?\]\])/)[1], "with noise on, a run is different from the plain one but repeats exactly from its seed");
    n1.run("__S = JSON.parse(JSON.stringify(__S)); loadState(__S);"); years(n1, 3); years(n2, 3);
    ok(n1.run("__S.macro.lnY") === n2.run("__S.macro.lnY"), "a saved and reloaded noisy run carries on exactly as one that was not interrupted");
    // projection: the band on the page and the tool's ensemble
    const band = JSON.parse(run(`JSON.stringify(Settlement.bandOf("gdp"))`));
    ok(band && band[0][0] >= 2023.9 && band[band.length - 1][0] >= 2059.9 && band.every(r => r[1] <= r[2] && r[2] <= r[3]) && band[band.length - 1][3] > band[band.length - 1][1], "a projection band from the end of the data, with the 10th below the median below the 90th");
    const pr = o => run(`JSON.stringify(Settlement.project("macro", ${J(o)}))`);
    ok(pr({ n: 12, seed: 3 }) === pr({ n: 12, seed: 3 }) && pr({ n: 12, seed: 3 }) !== pr({ n: 12, seed: 4 }), "an ensemble repeats from its seed and changes with it");
    const wide = JSON.parse(pr({ n: 40, noise: 3, to: 2040 })), narrow = JSON.parse(pr({ n: 40, noise: 0.3, to: 2040 })), spread = r => r.keys.gdp.slice(-1)[0][3] - r.keys.gdp.slice(-1)[0][1];
    ok(spread(wide) > spread(narrow) * 3, "more noise gives a wider band");
    h3.run("__S = JSON.parse(JSON.stringify(__S)); loadState(__S);"); years(h3, 2);
    ok(h3.run("__S.macro.b.adv.Y") > 0 && h3.run("Settlement.year(__S)") > 2011.9 && h3.run("!!Settlement.bandOf('gdp')"), "a saved and reloaded run carries on, and the band is worked out again");
    { // the pack's replacement rules pass the same data validator as gamedata.json
        const vm = require("vm"), fs = require("fs"), c = { window: {}, console }; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(root, "validate.js"), "utf8"), c);
        const out = c.window.validateGameData(JSON.parse(fs.readFileSync(path.join(root, "mods/macro/data.json"), "utf8"))).filter(o => o.level === "error");
        ok(out.length === 0, "the macro pack's rules pass the data validator" + (out.length ? ": " + out.map(o => o.where + " " + o.msg).join("; ") : ""));
    }
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(1); });
