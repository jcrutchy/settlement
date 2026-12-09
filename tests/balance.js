// node tests/balance.js run <preset> <seed> [hours]   one soak run, saved to tests/balance/<preset>-<seed>.json (about 70 s for 8 h)
// node tests/balance.js report [--save]               one-page summary of every saved run, compared with tests/balance/baseline.json; --save makes the current runs the new baseline
// Use the relaxed preset: standard and hard start with nobody and need a player, so a headless soak cannot play them. (Neighbours do not change the player's soak result, so they are not soaked here.)
// Soaks always run with every automation on ("what a fully lazy player gets"). Run the same seeds and presets before and after a content or rules change.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const dir = path.join(__dirname, "balance"), base = path.join(dir, "baseline.json");
const hm = s => `${Math.floor(s / 3600)}h${String(Math.round(s % 3600 / 60)).padStart(2, "0")}`;
const [cmd, a1, a2, a3] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });

if (cmd === "run") {
    const preset = a1 || "relaxed", seed = a2 || "1", hours = a3 || "8", out = path.join(dir, `${preset}-${seed}.json`);
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, "soak.js"), "--hours", hours, "--seeds", seed, "--preset", preset, "--auto", "all", "--json", out], { stdio: "inherit" });
    process.exit(r.status || 0);
} else if (cmd === "report") {
    const runs = fs.readdirSync(dir).filter(f => f.endsWith(".json") && f !== "baseline.json").sort().flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f))).map(x => ({ key: f.replace(".json", ""), ...x })));
    if (!runs.length) { console.log("no runs saved: node tests/balance.js run <preset> <seed>"); process.exit(1); }
    const old = fs.existsSync(base) ? Object.fromEntries(JSON.parse(fs.readFileSync(base)).map(x => [x.key, x])) : {};
    const pc = (n, d) => Math.round(100 * n / Math.max(1, d)), dlt = (n, o, f) => o === undefined ? "" : (n === o ? "" : ` (was ${f ? f(o) : o})`);
    const lines = ["# Balance report", "", `${runs[0].hours} h simulated, all automation on. Baseline: ${Object.keys(old).length ? "tests/balance/baseline.json" : "none yet"}.`, "",
        "| run | pop | idle | army (soldiers / ships, ready) | bldgs | techs | levels | techs done (50% / last) | longest stall | policies | happy | health | secure | culture |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
    for (const x of runs) { const o = old[x.key], g = x.gauge;
        lines.push(`| ${x.key} | ${Math.round(x.pop)}${dlt(Math.round(x.pop), o && Math.round(o.pop))} | ${pc(x.idle, x.pop)}%${dlt(pc(x.idle, x.pop), o && pc(o.idle, o.pop), v => v + "%")} | ${x.army ? `${x.army.soldiers} / ${x.army.ships}, ${x.army.ready}%` : "n/a"} | ${x.buildings} | ${x.techs}/${x.techs + x.availTech}${dlt(x.techs, o && o.techs)} | ${x.levels ?? "n/a"}${dlt(x.levels, o && o.levels)} | ${hm(x.techPct.p50)} / ${hm(x.techPct.last)}${o ? ` (was ${hm(o.techPct.last)})` : ""} | ${hm(x.stall)} at ${hm(x.stallAt)} | ${x.policies}${dlt(x.policies, o && o.policies)} | ${g.happiness.toFixed(2)} | ${g.health.toFixed(2)} | ${g.security.toFixed(2)} | ${g.culture.toFixed(2)} |`); }
    const tally = k => { const m = {}; runs.forEach(x => x[k].forEach(s => { const [n, p] = s.split(" "); (m[n] = m[n] || []).push(+p.replace("%", "")); })); return Object.entries(m).map(([n, v]) => [n, v.length, Math.round(v.reduce((a, b) => a + b, 0) / v.length)]).sort((a, b) => b[1] - a[1] || b[2] - a[2]); };
    lines.push("", `**Often empty** (more than 25% of the time; runs affected of ${runs.length}, average % of time): ` + (tally("empty").map(([n, c, p]) => `${n} ${c}/${runs.length} ${p}%`).join(", ") || "none"));
    lines.push("", `**Often at capacity**: ` + (tally("full").map(([n, c, p]) => `${n} ${c}/${runs.length} ${p}%`).join(", ") || "none"));
    const flags = [];
    runs.forEach(x => { if (x.violations) flags.push(`${x.key}: ${x.violations} invariant violation(s)`); if (x.availTech === 0 && !x.availRepeat && x.techPct.last < x.hours * 3600 * 0.5) flags.push(`${x.key}: tech tree exhausted at ${hm(x.techPct.last)}, ${hm(x.hours * 3600 - x.techPct.last)} with nothing to research`); if (x.idle / Math.max(1, x.pop) > 0.4) flags.push(`${x.key}: ${pc(x.idle, x.pop)}% of settlers idle at the end`); if (x.policies === 0) flags.push(`${x.key}: no policies adopted`); });
    lines.push("", "**Flags**", ...(flags.length ? flags.map(f => "- " + f) : ["- none"]));
    const text = lines.join("\n"); console.log(text); fs.writeFileSync(path.join(dir, "REPORT.md"), text + "\n");
    if (process.argv.includes("--save")) { fs.writeFileSync(base, JSON.stringify(runs, null, 1)); console.log("\nbaseline saved"); }
} else { console.log("usage: node tests/balance.js run <preset> <seed> [hours] | report [--save]"); process.exit(1); }
