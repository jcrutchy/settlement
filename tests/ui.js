// The UI layer without a browser: the panel registry and layout, act() and the action whitelist, second-screen state copies, the live sanity check,
// and a guard against two files declaring the same global name (the risk of sharing one global scope). Page layer with plain stand-ins for the elements.
const fs = require("fs"), path = require("path"), root = path.join(__dirname, ".."), { loadNew } = require("./harness"), { allFiles, pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    // --- no two files declare the same top-level name (a duplicate function silently replaces the first; a duplicate let/const stops the page) ---
    const seen = {};
    for (const f of [...allFiles(root), "render-classic.js", "render-painted.js"]) {
        fs.readFileSync(path.join(root, f), "utf8").split("\n").forEach((line, i) => {
            const m = line.match(/^(?:async\s+)?(function\*?|const|let|var|class)\s+(.*)/); if (!m) return;
            const names = [];
            if (m[1] === "const" || m[1] === "let" || m[1] === "var") { // a declaration list: take the names before each top-level "=" or ","
                let depth = 0, cur = "", inInit = false;
                for (const ch of m[2]) { if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth--; if (depth === 0 && ch === ",") { inInit = false; if (cur.trim()) names.push(cur.trim()); cur = ""; continue; } if (depth === 0 && ch === "=" && !inInit) { inInit = true; if (cur.trim()) names.push(cur.trim()); cur = ""; continue; } if (!inInit) cur += ch; if (depth === 0 && ch === ";") break; }
                if (!inInit && cur.trim()) names.push(cur.trim().replace(/;$/, ""));
            } else names.push((m[2].match(/^([A-Za-z_$][\w$]*)/) || [])[1]);
            names.filter(n => /^[A-Za-z_$][\w$]*$/.test(n)).forEach(n => (seen[n] = seen[n] || []).push(f + ":" + (i + 1)));
        });
    }
    const dups = Object.entries(seen).filter(([, v]) => new Set(v.map(x => x.split(":")[0])).size > 1 || v.length > 1);
    ok(dups.length === 0, `no top-level name is declared twice (${Object.keys(seen).length} names)` + (dups.length ? ": " + dups.map(([k, v]) => k + " " + v.join(" ")).join("; ") : ""));

    const { ctx, clock, run } = await loadNew(root, pageFiles(root), { ui: true });
    run(`S = startNew(11, null, GP.newGame.presets.find(p => p.id === "neighbours").values)`);
    for (let i = 0; i < 600; i++) { clock.now += 1000; run("advance(S, " + clock.now + "); runAuto(S)"); }
    run("mountPanels(); renderAll();");

    // --- registry and layout ---
    const ids = JSON.parse(run("JSON.stringify(PANELS.map(p => p.id))"));
    ok(["resbar", "stock", "pop", "land", "deposits", "log", "goals", "research", "policy", "build", "neighbours", "colony", "automation"].every(i => ids.includes(i)), "every built-in panel is registered (" + ids.join(", ") + ")");
    const d = JSON.parse(run("JSON.stringify(layoutCols())"));
    ok(d.a.join() === "resbar,stock,pop" && d.b.join() === "land,deposits,works,environment" && d.c.join() === "log,goals,research,neighbours,colony,policy,build" && d.h.join() === "automation" && !d.x.length, "default layout puts panels where the definitions say");
    ok(run("PANELS.filter(p => p.mounted).length") === 14 && run("panelOf('automation').mounted") === false, "only panels on screen are mounted (automation waits in the limbo)");
    run(`SETTINGS.layout.cols = { a: ["research", "ghost", "stock"], c: ["stock"], h: [] }`);
    const e = JSON.parse(run("JSON.stringify(layoutCols())"));
    ok(e.a.join() === "research,stock,resbar,pop" && !e.c.includes("stock") && e.b.includes("land"), "a saved layout wins; unknown ids and duplicates are dropped; panels it doesn't know go to their own column");
    run(`delete SETTINGS.layout.cols; panelMove("research", "x"); panelShift("log", 1);`);
    const m = JSON.parse(run("JSON.stringify(layoutCols())"));
    ok(m.x.join() === "research" && !m.c.includes("research") && m.c.join().startsWith("goals,log"), "panelMove and panelShift rearrange, and the arrangement is saved");
    ok(/"cols"/.test(run('localStorage.getItem("settlement_settings")')), "the arrangement is written to settings");
    run("panelFold('pop')"); ok(run("SETTINGS.layout.folded.pop") === true, "folding is remembered"); run("layoutReset()");
    ok(run("SETTINGS.layout.cols === undefined && !SETTINGS.layout.folded") , "reset layout restores the defaults");

    // --- a mod panel, and a panel that throws ---
    run(`let __built = 0, __upd = 0; Settlement.panel({ id: "modp", title: "Mod", col: "c", html: "<p></p>", build() { __built++; }, update() { __upd++; } });
         Settlement.panel({ id: "badp", title: "Bad", col: "c", update() { throw new Error("boom"); } }); mountPanels(); renderAll();`);
    ok(run("__built") >= 1 && run("__upd") >= 1, "a mod can add a panel with Settlement.panel");
    ok(run("panelOf('badp').error instanceof Error") && run("panelOf('modp').error") === undefined, "a panel that throws is isolated and the others still update");
    run(`PANELS.splice(PANELS.findIndex(p => p.id === "badp"), 1); PANELS.splice(PANELS.findIndex(p => p.id === "modp"), 1); mountPanels();`);

    // --- actions ---
    let threw = false; try { run(`runAct("eval", ["1"])`); } catch (x) { threw = true; } ok(threw, "an action name outside ACTIONS is refused");
    const f0 = run("S.res.wood"); run(`act("gather", "wood")`); ok(run("S.res.wood") > f0, "act() runs an action in the main window");
    run(`act("setAuto", "idle", true)`); ok(run("S.auto.idle") === true, "settings changed from a panel go through actions too");
    run(`UIACT.gather("wood")`); ok(true, "the old UIACT names still work");

    // --- second screen: a copy of the state renders the same numbers; actions are forwarded; nothing is saved ---
    run("renderAll()");
    const read = () => JSON.parse(run(`JSON.stringify(["res-val-food", "res-val-wood", "idle-pop", "pop-counter", "tech-count", "land-counter"].map(i => $(i).textContent))`));
    const mainText = read(), mainBars = run(`$("rb-pop").textContent`);
    const copy = run("JSON.stringify(S)");
    run(`LINK.sat = true; LINK.panels = ["stock", "pop", "research", "build"]; mountPanels(); HTML_CACHE.clear();`);
    ctx.__copy = JSON.parse(copy); await run(`LINK.onState({ S: __copy, full: true })`);
    ok(run("S === __copy"), "a second screen takes the copy it is sent as its state");
    ok(JSON.stringify(read().slice(0, 5)) === JSON.stringify(mainText.slice(0, 5)), `the copy renders the same numbers (${read().slice(0, 4).join(" | ")})`);
    run(`LINK.sent = []; LINK.send = m => LINK.sent.push(m);`);
    const g0 = run("S.res.wood"); run(`act("gather", "wood")`);
    ok(run("LINK.sent.length") === 1 && run("LINK.sent[0].t") === "act" && run("S.res.wood") === g0, "in a second screen an action is sent, not run");
    run(`localStorage.removeItem("settlement_save_v2"); saveLocal(); push(false);`);
    ok(run(`localStorage.getItem("settlement_save_v2")`) === null, "a second screen never saves");
    run(`LINK.panels = ["land"]; mountPanels();`);
    ok(run("panelOf('land').mounted") === true, "the Land panel (the map) can be shown in a second screen");
    run(`LINK.sent = []; act("claimAt", 1, 2); act("expedition", 3, 4, false); act("moveBuilding", "1,1", "2,2"); act("demolish", "1,1");`);
    ok(JSON.stringify(JSON.parse(run("JSON.stringify(LINK.sent.map(m => m.name))"))) === '["claimAt","expedition","moveBuilding","demolish"]', "map actions from a second screen are forwarded to the main window, not run there");
    run(`LINK.sat = false; LINK.panels = null;`);

    // --- live sanity check ---
    run(`S = startNew(3, null, {}); S.res.food = NaN; S.res.wood = -5; S.pop = Infinity;`);
    ok(run("sanity(S)") === 3 && run("Number.isFinite(S.res.food) && S.res.wood === 0 && S.pop === 0"), "sanity() repairs NaN, negative and infinite numbers and reports how many");
    ok(/Repaired 3/.test(run("S.logs[0]")), "and says so in the log");
    ok(run("sanity(S)") === 0, "a healthy settlement is left alone");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
