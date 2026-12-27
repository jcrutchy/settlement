// Choosing mods from the address (?mods=a,b or ?mod=a&mod=b) instead of modules.json: the pure rule (Settlement.pickMods) and the real page loader (tests/loader.js) end to end.
const path = require("path"), fs = require("fs"), { execFileSync } = require("child_process"), root = path.join(__dirname, ".."), { loadNew } = require("./harness");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { run } = await loadNew(root, ["kernel.js", "mods.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js"]), pick = (l, q) => JSON.parse(run(`JSON.stringify(Settlement.pickMods(${JSON.stringify(l)}, ${JSON.stringify(q)}))`));
    ok(JSON.stringify(pick(["a"], "")) === JSON.stringify({ list: ["a"], source: "modules.json", rejected: [] }), "with no mods in the address the list from modules.json is used");
    ok(pick(["a"], "?panels=stock&x=1").source === "modules.json", "other parameters do not count");
    ok(JSON.stringify(pick(["a"], "?mods=macro").list) === '["macro"]' && pick(["a"], "?mods=macro").source === "url", "?mods=macro replaces the list");
    ok(JSON.stringify(pick([], "?mods=macro,milestones.js").list) === '["macro","mods/milestones.js"]', "names are comma separated; name.js is a single script under mods/");
    ok(JSON.stringify(pick([], "?mod=macro&mod=other").list) === '["macro","other"]', "?mod= can be repeated");
    ok(JSON.stringify(pick(["a"], "?mods=").list) === "[]", "?mods= with nothing means no mods at all");
    ok(JSON.stringify(pick([], "?mods=macro%2Cother&mod=macro").list) === '["macro","other"]', "encoded commas work and a name given twice loads once");
    const bad = pick([], "?mods=../../evil,http://x.example/a.js,mods/x.js,macro,UPPER");
    ok(JSON.stringify(bad.list) === '["macro"]' && bad.rejected.length === 4, "anything that is not a plain name (paths, addresses, capitals) is refused: " + JSON.stringify(bad.rejected));
    // the real loader
    const base = JSON.parse(fs.readFileSync(path.join(root, "modules.json"), "utf8")), withMacro = JSON.stringify({ ...base, mods: ["macro"] });
    const load = (manifest, search) => { const out = execFileSync("node", [path.join(__dirname, "loader.js"), root, manifest || "", search || ""], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); return { booted: /PASS loader booted/.test(out), packs: JSON.parse(out.match(/active packs: (\[.*?\])/)[1]), key: out.match(/save key: (\S+)/)[1] }; };
    let r = load("", "");
    ok(r.booted && r.packs.length === 0 && r.key === "settlement_save_v2", "the plain page boots with no packs and the plain save key");
    r = load("", "?mods=macro");
    ok(r.booted && r.packs[0] === "macro" && r.key === "settlement_save_v2_macro", "?mods=macro boots the macro pack and keeps its save apart");
    r = load(withMacro, "");
    ok(r.booted && r.packs[0] === "macro", "a pack listed in modules.json still loads");
    r = load(withMacro, "?mods=");
    ok(r.booted && r.packs.length === 0 && r.key === "settlement_save_v2", "?mods= switches off what modules.json lists");
    r = load("", "?mods=../../evil,nosuchpack,macro");
    ok(r.booted && r.packs.length === 1 && r.packs[0] === "macro", "bad and missing names are skipped and the rest load");
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(1); });
