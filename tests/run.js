// node tests/run.js   Runs every layer on its own, then everything together. No dependencies; needs only Node.
// engine      kernel + rules + map + sim + actions, in a context with NO page globals (so any use of the page, or of a global S, fails)
// automation  + automation.js          world: + world.js (AI neighbours, trade, catch-up, save/load)
// node tests/run.js --quick   skips the four slowest layers (about 40 s instead of 3 min); run the full set before committing.
// page        all modules in a stub page, started through Settlement.start()   loader: the real index.html loader   mod: the example mod
const { spawnSync } = require("child_process"), path = require("path");
const ENGINE = ["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js"], AUTO = [...ENGINE, "automation.js"], WORLD = [...AUTO, "world.js"];
const root = path.join(__dirname, ".."), J = JSON.stringify;
const steps = [
    ["engine (alone)", "compare.js", [J(ENGINE), "false", root, "manual"]],
    ["engine + automation", "compare.js", [J(AUTO), "false", root, "manual,solo"]],
    ["engine + automation + world", "compare.js", [J(WORLD), "false", root, "manual,solo,neighbours"], true],
    ["page layer", "page.js", [root]], ["ui layer", "ui.js", []], ["real index.html loader", "loader.js", [root]], ["example mod", "mod.js", []], ["economy rules", "economy.js", [], true], ["context help", "help.js", []], ["population model", "popmodel.js", []], ["planner tuning table", "tune.js", []], ["packs (mods.js)", "packs.js", []], ["pack in the page", "packpage.js", []], ["mods from the address", "urlmods.js", []], ["series importer", "importseries.js", []], ["earth map", "earth.js", []], ["expansion level", "expansion.js", [], true], ["AI skill", "ailevel.js", [], true], ["world view", "zoom.js", []], ["full screen map", "fullscreen.js", []], ["paths and roads", "roads.js", []], ["roads speed up hauling", "roadhaul.js", []], ["weather and fields", "weather.js", []], ["map cache", "mapcache.js", []], ["renderers", "renderers.js", []], ["sun, time and season", "atmosphere.js", []], ["AI spread", "aispread.js", []], ["flow lines", "flows.js", []], ["pools", "pools.js", []], ["colonies", "colony.js", []], ["sea automation", "autosea.js", []], ["colony UI", "colonyui.js", []], ["saving", "save.js", []], ["water claims", "waterclaim.js", []], ["towns", "towns.js", []], ["road tiles", "roadtiles.js", []], ["land villages", "village.js", []], ["town flows", "townflows.js", []], ["weather spells", "weather_spells.js", []], ["repeatable techs", "repeat.js", []], ["policy slots and eras", "slots.js", []], ["stats and war records", "stats.js", []], ["sea war", "sea.js", []], ["speed-up caches", "perf.js", []], ["command replay", "replay.js", []], ["web worker", "worker.js", []], ["military", "military.js", []], ["war", "war.js", []], ["war game harness (smoke)", "wargame.js", ["--seeds", "1", "--hours", "0.05", "--quiet"]], ["works and pressures", "works.js", []], ["data content", "content.js", []], ["data validator", "validate-data.js", []]
];
const quick = process.argv.includes("--quick");
let bad = 0;
for (const [name, script, args, slow] of steps) { if (quick && slow) { console.log(name.padEnd(30) + "skipped (--quick)"); continue; }
    process.stdout.write(name.padEnd(30)); const r = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { encoding: "utf8" }); const ok = r.status === 0; if (!ok) { bad++; console.log("FAIL\n" + (r.stdout + r.stderr).split("\n").filter(l => /DIFF|FAIL|ERROR|MISMATCH/.test(l)).slice(0, 8).join("\n")); } else console.log("ok"); }
process.exit(bad ? 1 : 0);
