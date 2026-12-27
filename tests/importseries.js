// tools/importseries.js: a World Bank indicator CSV (the layout of the Bank's downloads) turned into a reference trend a pack can read.
const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process"), root = path.join(__dirname, ".."), { loadNew } = require("./harness");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "imp-")), inp = path.join(dir, "API_X_DS2_en_csv_v2_1.csv"), out = path.join(dir, "out.csv");
    fs.writeFileSync(inp, '\uFEFF"Data Source","World Development Indicators",\n\n"Last Updated Date","2025-01-28",\n\n"Country Name","Country Code","Indicator Name","Indicator Code","1960","1961","1962","1963",\n"Australia","AUS","GDP, test (constant US$)","NY.TEST","10","","12","15",\n"World","WLD","GDP, test (constant US$)","NY.TEST","200","210","231","250.5",\n');
    const run = (...a) => spawnSync("node", [path.join(root, "tools/importseries.js"), ...a], { encoding: "utf8" });
    let r = run(inp, "WLD", out); const txt = fs.readFileSync(out, "utf8");
    ok(r.status === 0 && /^# Source: World Bank/m.test(txt) && /last updated 2025-01-28/.test(txt) && /^1960,200$/m.test(txt) && /^1963,250.5$/m.test(txt), "a row is picked out by its code and written with its source");
    r = run(inp, "AUS", out); ok(/^1960,10$/m.test(fs.readFileSync(out, "utf8")) && !/^1961,/m.test(fs.readFileSync(out, "utf8")), "a year with no value is left out");
    run(inp, "WLD", out, "--rebase", "1961"); const rb = fs.readFileSync(out, "utf8");
    ok(/^1961,100$/m.test(rb) && /^1962,110$/m.test(rb) && /index, 1961 = 100/.test(rb), "--rebase makes an index");
    run(inp, "WLD", out, "--from", "1962"); ok(!/^1961,/m.test(fs.readFileSync(out, "utf8")) && /^1962,231$/m.test(fs.readFileSync(out, "utf8")), "--from keeps only later years");
    ok(run(inp, "XXX", out).status === 1 && run(path.join(root, "README.md"), "WLD", out).status === 1, "an unknown code or a file of another kind is refused");
    const { run: vm } = await loadNew(root, ["kernel.js", "mods.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js"]); run(inp, "WLD", out);
    ok(vm(`JSON.stringify(Settlement.parseSeries(${JSON.stringify(fs.readFileSync(out, "utf8"))}, "x.csv"))`) === "[[1960,200],[1961,210],[1962,231],[1963,250.5]]", "a pack reads what the tool wrote");
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(1); });
