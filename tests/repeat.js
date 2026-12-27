// Repeatable technologies (a tech with "repeat" in the data: levels, each costing more) and the student job (a reserve job for people with nothing else to do).
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(5, "relaxed");
    const q = "G.techs.find(t => t.id === 'storehouse_science')";
    A.run(`__S.tech.surveying = true; __S.unlocked['tech:storehouse_science'] = true; G.resources.forEach(r => __S.res[r.id] = capOf(__S, r.id))`);
    ok(A.run(`!!${q}.repeat && techLvl(__S, 'storehouse_science') === 0 && !techDone(__S, ${q})`), "a repeatable tech starts at level 0 and is never 'done'");
    const c0 = A.run(`JSON.stringify(techCost(__S, ${q}))`), cap0 = A.run("capOf(__S, 'food')");
    A.run("research(__S, 'storehouse_science')");
    ok(A.run("techLvl(__S, 'storehouse_science') === 1") && A.run("capOf(__S, 'food')") === cap0 + 100, "level 1 adds its effect once (+100 capacity)");
    A.run(`__S.res.knowledge = capOf(__S, 'knowledge'); __S.res.limestone = capOf(__S, 'limestone'); research(__S, 'storehouse_science')`);
    const c2 = A.run(`techCost(__S, ${q})`), b = A.run(`${q}.cost`);
    ok(A.run("techLvl(__S, 'storehouse_science') === 2") && A.run("capOf(__S, 'food')") === cap0 + 200, "level 2 stacks: +200 capacity in all");
    ok(JSON.stringify(c2) !== c0 && c2.knowledge > b.knowledge * 1.35 * 1.3 - 2, "each level costs more than the last (x1.35 per level)");
    A.run(`__S.tech.storehouse_science = 60`);
    const big = A.run(`techCost(__S, ${q})`);
    ok(big.knowledge <= Math.max(b.knowledge, Math.floor(0.9 * A.run("capOf(__S, 'knowledge')"))) && big.limestone <= Math.max(b.limestone, Math.floor(0.9 * A.run("capOf(__S, 'limestone')"))), "a cost never exceeds 90% of what the stockpile can hold, so it can always be reached");
    A.run(`__S.tech.arts_and_letters = ${A.run("G.techs.find(t => t.id === 'arts_and_letters').repeat.max")}`);
    ok(A.run("techDone(__S, G.techs.find(t => t.id === 'arts_and_letters'))"), "a repeatable tech with a max is done at that level");
    A.run("__S.unlocked['tech:arts_and_letters'] = true; __S.res.knowledge = 1e9; research(__S, 'arts_and_letters')");
    ok(A.run("techLvl(__S, 'arts_and_letters')") === A.run("G.techs.find(t => t.id === 'arts_and_letters').repeat.max"), "research() refuses a level beyond the max");
    // old saves: the five numbered techs it replaced become levels
    A.run(`__S.tech = { scholarship_1: true, scholarship_2: true, scholarship_3: true, vigilance_1: true }; ensure(__S)`);
    ok(A.run("techLvl(__S, 'higher_learning') === 3 && techLvl(__S, 'vigilance') === 1 && !__S.tech.scholarship_1 && !__S.tech.vigilance_1"), "legacy tech ids (\"was\") become levels on load");
    ok(A.run("(() => { __S.tech = { writing: true }; return techLvl(__S, 'writing') === 1 && techLvl(__S, 'nothing') === 0; })()"), "a plain tech is level 1 when true");
    // the student job: reserve workers are available for soldiers and sailors
    A.run(`__S.pop = 100; G.jobs.forEach(j => __S.jobs[j.id] = 0); __S.jobs.student = 60`);
    ok(A.run("getIdle(__S) === 40 && reserveWorkers(__S) === 60 && getFree(__S) === 100"), "students are reserve workers: not idle, but free for crews");
    A.run("releaseReserve(__S, 15)");
    ok(A.run("__S.jobs.student === 45 && getIdle(__S) === 55"), "releaseReserve sends students back to idle");
    ok(A.run("G.jobs.find(j => j.id === 'student').reserve === true && !G.jobs.find(j => j.id === 'student').slots"), "the student has no building slots, so it can absorb any number of people");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
