// A pack in the whole page: the stub page started with the macro pack, as the loader would (replaced rules, hidden panels, the Indicators panel, a run that carries on by itself).
const { loadNew } = require("./harness"); const fs = require("fs"), vm = require("vm");
const ROOT = process.argv[2] || require("path").join(__dirname, ".."), FILES = require("./files").allFiles(ROOT);
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, clock, run } = await loadNew(ROOT, FILES, { ui: true, mods: ["macro"] });
    for (const f of ["render-classic.js", "render-painted.js"]) vm.runInContext(fs.readFileSync(ROOT + "/" + f, "utf8"), ctx);
    await run("Settlement.start()"); for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
    ok(run("typeof S === 'object' && !!S && !!S.macro && G.meta.title === 'World economy'"), "the page starts on the pack's rules and set up its model");
    ok(run("panelOf('indicators') && panelOf('indicators').mounted === true"), "the Indicators panel is on the page");
    ok(run("panelOf('stock') === undefined && panelOf('build') === undefined && panelOf('neighbours') === undefined"), "the panels the pack switched off are not on the page");
    for (let i = 0; i < 400; i++) { clock.now += 1000; run("{ RUN(S).acted = false; const a = advance(S), b = RUN(S).acted; a || b ? renderAll() : renderDynamic(); }"); }
    ok(run("Settlement.year(S)") > 1979.9, "the page loop runs the model by itself (" + run("Settlement.year(S).toFixed(1)") + ")");
    const svg = run("document.getElementById('ind-body').innerHTML");
    ok(/<svg/.test(svg) && /polyline/.test(svg) && /placeholder data/.test(svg), "the Indicators panel draws the model against the reference and says the reference is a placeholder");
    ok(/<polygon/.test(svg) && /shaded: 10th to 90th percentile/.test(svg), "it draws the projection band and says what the shading is");
    ok((svg.match(/<svg/g) || []).length === 5 && /Advanced/.test(svg) && /China/.test(svg), "it draws all five charts, the shares chart with a legend");
    ok(run("Settlement.styleTexts().some(t => /#toggle-auto-btn/.test(t)) && typeof Settlement.injectStyles === 'function'"), "a pack's styles and hidden selectors are handed to the page");
    run("saveLocal()"); const saved = run("localStorage.getItem(KEY)");
    ok(saved && JSON.parse(saved).packs[0] === "macro", "a save records the pack it was made with");
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(1); });
