// node tests/works.js   Great Works and pressures: building, repeating, severity, outbreaks, the offline cap and saving.
const path = require("path");
const FILES = ["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js", "greatworks.js", "pressures.js"];
let failed = 0; const ok = (c, m) => { console.log((c ? "  ok   " : "FAIL ") + m); if (!c) failed++; };
(async () => {
    const A = await require("./adapter")(FILES, { ui: false })(path.join(__dirname, "..")), run = c => A.run(c);
    await A.newGame(1, "relaxed");
    for (let i = 0; i < 3600; i++) A.tick(1, true);
    run(`__S.pop = Math.max(__S.pop, 1000); __S.auto = {}`);
    const finish = () => run(`(() => { const S = __S; for (let i = 0; i < 20000 && S.works.site; i++) { for (const r of G.resources) S.res[r.id] = capOf(S, r.id); __S.pop = Math.max(__S.pop, 1000); stepWorks(S, 5); } return !S.works.site; })()`);
    const free = () => run(`(() => { const S = __S, t = Object.values(S.own).find(t => t.b && !t.r && t.b !== "center"); if (!workTile(S)) { S.bld[t.b]--; t.b = null; S.rev++; } })()`);
    for (const id of ["great_aqueduct", "great_storehouse", "great_cathedral", "great_forest", "monument"]) {
        free(); ok(run(`startWork(__S, "${id}")`) && finish() && run(`!!__S.works.done["${id}"]`), id + " can be started and finished");
    }
    const cap = run(`capOf(__S, "stone")`), cost = run(`workStage(__S, "monument", 0).cost.stone`);
    ok(cost === 1600, "a second monument costs 60% more (" + cost + ")");
    ok(run(`startWork(__S, "monument")`) && finish() && run(`capOf(__S, "stone")`) === cap + 250, "raising the monument again adds storage again");
    ok(!run(`startWork(__S, "great_aqueduct")`), "a one-off work cannot be repeated");
    run(`delete __S.works.done.great_forest`); // smoke at full strength for the severity checks
    const food = v => run(`(() => { setPressure(__S, ${v}); return flows(__S, 1).R.food.p; })()`), f = [0, 1, 2, 3].map(food);
    ok(f[0] >= f[1] && f[1] >= f[2] && f[2] >= f[3], "harsher levels never give more food (" + f.map(x => x.toFixed(1)).join(", ") + ")");
    const homes = run(`pollution(__S).homes`); console.log("       smoke at homes " + homes.toFixed(2) + ", at farms " + run(`pollution(__S).fields`).toFixed(2));
    const sicken = (v, quiet) => JSON.parse(run(`(() => { const S = __S; setPressure(S, ${v}); RUN(S).quiet = ${quiet}; const p = S.pop = 1000, t0 = S.time; let n = 0, was = false; for (let i = 0; i < 3600; i++) { S.time++; Settlement.emit("afterStep", S, 1); const s = sickNow(S); if (s && !was) n++; was = s; } RUN(S).quiet = false; const lost = p - S.pop; S.time = t0; S.outbreak = 0; return JSON.stringify({ n, lost }); })()`));
    const harsh = sicken(2, false), brutal = sicken(3, false), away = sicken(3, true), gentle = sicken(1, false);
    console.log("       an hour: " + JSON.stringify({ gentle, harsh, brutal, away }));
    ok(gentle.n === 0, "Gentle has no outbreaks");
    ok(harsh.lost === 0 && away.lost === 0, "nobody dies on Harsh, or on Brutal while you are away");
    if (homes > 0.15) ok(brutal.n > 0 && brutal.lost > 0, "Brutal brings outbreaks that kill"); else console.log("       (too little smoke here to test outbreaks)");
    ok(run(`(() => { const s = JSON.parse(JSON.stringify(__S.works)); return s.levels.monument === 2 && !!s.done.great_aqueduct; })()`), "works and levels survive a save");
    console.log(failed ? failed + " FAILED" : "all passed"); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });
