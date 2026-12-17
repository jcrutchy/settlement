// Saving: a save of another version (or a damaged or foreign file) is refused with a plain reason, never half-loaded; the unusable save is kept under another key;
// a game exported to JSON can be imported again; importing something wrong changes nothing. Page layer with plain stand-ins for the elements.
const path = require("path"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true }), alerts = []; ctx.alert = m => alerts.push(m);
    run(`S = startNew(26, null, GP.newGame.presets.find(p => p.id === "relaxed").values)`);
    const good = run("JSON.stringify(S)"), other = run(`JSON.stringify(startNew(77, null, GP.newGame.presets.find(p => p.id === "relaxed").values))`);
    const why = (text, where = "X") => { ctx.__t = text; return run(`(() => { try { readSave(__t, ${JSON.stringify(where)}); return "ok"; } catch (e) { return e.message; } })()`); };

    ok(why(good) === "ok", "a save of this version is accepted");
    ok(/incompatible version/.test(why(JSON.stringify({ ...JSON.parse(good), version: run("SAVE_VERSION") - 1 }))) && /save format 3/.test(why(JSON.stringify({ ...JSON.parse(good), version: 3 }))), "a save of another version is refused, naming both versions");
    ok(/not valid JSON/.test(why("{nope")) && /not a Settlement save/.test(why("null")) && /not a Settlement save/.test(why("{}")), "text that is not a save is refused");
    const dmg = JSON.parse(good); delete dmg.own; ok(/damaged/.test(why(JSON.stringify(dmg))), "a save with parts missing is refused as damaged");
    ok(/^Your saved game was made/.test(why(JSON.stringify({ ...JSON.parse(good), version: 1 }), "Your saved game")), "and the message starts with whatever the caller called it");

    ctx.__old = JSON.stringify({ ...JSON.parse(good), version: 3 }); run(`localStorage.setItem(KEY, __old)`);
    ok(run("loadLocal()") === null && /incompatible/.test(run("saveProblem")) && run("localStorage.getItem(KEY + '_unusable')") === ctx.__old, "an old local save is not loaded, the reason is kept for the New Game panel and the old save is kept under another key");
    run("saveProblem = null; localStorage.setItem(KEY, " + JSON.stringify(good) + ")");
    ok(run("loadLocal().seed") === 26 && run("saveProblem") === null, "a good local save loads with no complaint");
    run("localStorage.removeItem(KEY)"); ok(run("loadLocal()") === null && run("saveProblem") === null, "no save at all is not a problem either");

    run(`S = startNew(26, null, GP.newGame.presets.find(p => p.id === "relaxed").values)`);
    await run(`importSave({ text: async () => "{nope" })`); ok(alerts.length === 1 && /Could not load the file/.test(alerts[0]) && run("S.seed") === 26, "importing a bad file shows why and leaves the game as it was");
    await run(`importSave({ text: async () => ${JSON.stringify(JSON.stringify({ ...JSON.parse(other), version: 3 }))} })`); ok(alerts.length === 2 && /incompatible/.test(alerts[1]) && run("S.seed") === 26, "so does a file from an incompatible version");
    ctx.__other = other; await run(`importSave({ text: async () => __other })`); ok(alerts.length === 2 && run("S.seed") === 77, "a good file replaces the game");
    ok(run("(() => { const t = JSON.parse(JSON.stringify(S)); return t.version === SAVE_VERSION && !!t.own && !!t.res; })()"), "and what is running is a valid save again (it can be exported)");

    // the gist: GitHub's API cuts a file off at 1 MB, which is why a long game's "Push" failed with "Unexpected end of JSON input" (the check of the cloud's save parsed the cut-off text)
    const bigSave = JSON.parse(other); bigSave.rev = 40; bigSave.pad = "x".repeat(1500000); const bigText = JSON.stringify(bigSave), file = run("FILE"), calls = [];
    const gist = (spec) => async (url, opts) => { calls.push({ url, opts }); const r = spec(url, opts); return { ok: r.status === undefined || r.status < 400, status: r.status || 200, json: async () => r.json, text: async () => r.text }; };
    run(`localStorage.setItem(CREDS, JSON.stringify({ token: "tok", gistId: "g1" }))`);
    ctx.fetch = gist(u => u.includes("api.github.com") ? { json: { files: { [file]: { content: bigText.slice(0, 1048576), truncated: true, raw_url: "https://gist.githubusercontent.com/raw/1/save.json" } } } } : { text: bigText });
    const cloud = JSON.parse(JSON.stringify(await run("gistGet(creds())")));
    ok(cloud && cloud.rev === 40 && cloud.pad.length === 1500000, "a save the API cut off at 1 MB is read in full from raw_url");
    ok(calls.length === 2 && calls[1].url === "https://gist.githubusercontent.com/raw/1/save.json" && !(calls[1].opts && calls[1].opts.headers), "and the second request carries no token (so the browser need not ask the host's permission first)");
    ctx.fetch = gist(u => u.includes("api.github.com") ? { json: { files: { [file]: { content: "{\"rev\":1", truncated: true, raw_url: "https://x/raw" } } } } : { status: 404 });
    ok(/over 1 MB.*HTTP 404.*Export/.test(await run("gistGet(creds()).then(() => 'ok', e => e.message)")), "if the full file cannot be fetched, the reason says so and points at Export");
    ctx.fetch = gist(() => ({ json: { files: { [file]: { content: "{\"rev\":1" } } } }));
    ok(/could not be read/.test(await run("gistGet(creds()).then(() => 'ok', e => e.message)")), "a damaged cloud save says so in plain words, not 'Unexpected end of JSON input'");
    ctx.fetch = gist(() => ({ json: { files: {} } })); ok(await run("gistGet(creds())") === null, "a gist with no save yet gives null");
    // a whole push against a truncated gist: the check passes (the cloud is not ahead), then the PATCH sends the full save
    run(`S = startNew(26, null, GP.newGame.presets.find(p => p.id === "relaxed").values); S.rev = 41; S.cloudRev = 40`); calls.length = 0;
    ctx.fetch = gist((u, o) => o && o.method === "PATCH" ? { json: {} } : u.includes("api.github.com") ? { json: { files: { [file]: { content: bigText.slice(0, 1048576), truncated: true, raw_url: "https://gist.githubusercontent.com/raw/1/save.json" } } } } : { text: bigText });
    await run("push(false)");
    const patch = calls.find(c => c.opts && c.opts.method === "PATCH");
    ok(patch && JSON.parse(JSON.parse(patch.opts.body).files[file].content).seed === 26 && run("S.cloudRev") === 41 && /^Synced/.test(run('document.getElementById ? $("sync-status").textContent : ""')), "a push against a gist whose save is over 1 MB checks it, then sends the whole save and reports success");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
