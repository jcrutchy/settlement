// The population model (births in proportion to the people, deaths that rise as health falls, growth held back by a thin food store) and the cap on working a
// deposit when the store is full (the output cannot be kept, so the deposit must not pay for it).
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(5, "relaxed");
    // --- deposits and a full store ---
    A.run(`(() => { const S = __S; S.unlocked["job:miner"] = true; G.jobs.forEach(j => S.jobs[j.id] = 0); S.pop = 40; S.jobs.miner = 10; S.res.stone = capOf(S, "stone");
        S.dep.quarry.cap = 1000; S.dep.quarry.amt = 1000; globalThis.__a0 = S.dep.quarry.amt; for (let i = 0; i < 60; i++) step(S, 1); })()`);
    ok(A.run("__S.res.stone >= capOf(__S, 'stone') - 1e-6"), "the stone store stays full");
    ok(A.run("__a0 - __S.dep.quarry.amt < 1"), "miners working a full store take nothing from the quarry");
    A.run(`(() => { const S = __S; S.res.stone = 0; S.dep.quarry.amt = 1000; globalThis.__a0 = 1000; for (let i = 0; i < 60; i++) step(S, 1); })()`);
    ok(A.run("__a0 - __S.dep.quarry.amt > 10"), "with room in the store they do work the quarry down");
    // --- births, deaths, food ---
    A.run(`(() => { const S = __S; G.jobs.forEach(j => S.jobs[j.id] = 0); S.pop = 10; S.res.food = capOf(S, "food"); S.gauge.health = 1; })()`);
    ok(A.run("foodFactor(__S, null) > 0.99"), "a full food store (well over pop.fedFull seconds of food) means full growth");
    A.run("__S.pop = 100; __S.res.food = 50; ");
    ok(A.run("foodFactor(__S, null) === 0"), "a store under pop.fedMin seconds of food stops growth");
    ok(A.run("(() => { __S.res.food = 10; const f = foodFactor(__S, { food: { p: 0, c: 50 } }); __S.res.food = capOf(__S, 'food') * 100; return foodFactor(__S, { food: { p: 0, c: 50 } }) === 0.5 && f === 0; })()"), "food being used faster than it is made halves growth");
    const deaths = hl => A.run(`(() => { const S = __S; G.buildings.forEach(b => { if (b.effects.some(e => e.type === "housing")) S.bld[b.id] = Math.max(S.bld[b.id], 200); }); S.dying = 0; S.deaths = 0;
        for (let i = 0; i < 600; i++) { S.pop = 300; S.gauge.health = ${hl}; S.res.food = capOf(S, "food"); step(S, 1); } return S.deaths; })()`); // population, health and food held fixed, so only the death rate is measured
    const d1 = deaths(1), d0 = deaths(0);
    ok(d1 > 0 && d1 < 0.15 * 300, `people die at a low steady rate (${d1} in 10 min of 300)`);
    ok(d0 > d1 * 2, `deaths are more frequent when health is poor (${d0} against ${d1})`);
    A.run(`(() => { const S = __S; G.buildings.forEach(b => { if (b.effects.some(e => e.type === "housing")) S.bld[b.id] = Math.max(S.bld[b.id], 40); }); S.pop = 20; S.growth = 0; S.gauge.health = 1; S.dying = 0; let a = 0; for (let i = 0; i < 300; i++) { S.res.food = capOf(S, "food"); S.gauge.health = 1; step(S, 1); } globalThis.__p5 = S.pop; })()`);
    ok(A.run("__p5") > 20, "with food and room a population grows");
    A.run(`(() => { const S = __S; S.pop = 40; S.growth = 0; S.res.food = 25; const f = foodFactor(S, null); globalThis.__ft = f; })()`);
    ok(A.run("__ft") < 0.5, "a thin store (about 1 s of food per settler) slows growth");
    // --- data stays valid ---
    ok(A.run("(() => { const P = G.pop; return P.fedFull > P.fedMin && P.birthRate > 0 && P.deathRate > 0; })()"), "the shipped data sets the model's parameters");
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})();
