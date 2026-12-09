// node tests/wargame.js [--seeds 1,2,3] [--hours 3] [--level Ruthless] [--spread 0] [--neighbours 1] [--policy file.js] [--json out.json] [--quiet]
// A headless war game: your settlement on full automation against neighbours, for a number of hours of game time, and a few numbers for each game that say how
// the neighbour (and so its war policy) did. This is the harness to run a smarter neighbour against: nothing in the engine needs to change.
//
//   --policy file.js   a script run inside the game before it starts; it assigns Settlement.policy.war (see war.js: declare, acceptPeace, suePeace, armyShare, each
//                      a function of the flat observation warObs()). Without it the hand-written BASE_WAR_POLICY plays.
//   --level, --spread  the neighbours' skill level and starting distance, by name or index (see ai.levels and ai.spreads in gamedata.json)
//
// Per game it reports: when your lands first touched (contact), when the first war began and who declared it, wars, tiles taken and lost by the neighbour, soldiers it
// lost and killed, your and its land and population at the end, its peak army, and a default score for the neighbour: its share of the land of both
// ((its tiles) / (its tiles + yours)) plus 0.002 per tile it took net, so a policy that grows and wins fights scores higher. Everything else is in --json for your own score.
// Runs one real second per simulated second like live play, so a 3 hour game takes about two minutes of Node; run several processes for several seeds in parallel.
const path = require("path"), fs = require("fs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const SEEDS = arg("seeds", "1").split(",").map(Number), HOURS = +arg("hours", 3), LEVEL = arg("level", "Ruthless"), SPREAD = arg("spread", "0"), NB = +arg("neighbours", 1),
    POLICY = arg("policy", ""), JSONOUT = arg("json", ""), QUIET = process.argv.includes("--quiet");
const root = path.join(__dirname, ".."), WORLD = ["kernel.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js"];
const make = require("./adapter")(WORLD, { ui: false });
const idx = (list, v) => /^\d+$/.test(v) ? +v : list.findIndex(x => x.name.toLowerCase() === String(v).toLowerCase());

(async () => {
    const out = [];
    for (const seed of SEEDS) {
        const A = await make(root); await A.newGame(seed, "relaxed");
        A.run(`for (const k in __S.auto) __S.auto[k] = true;`);
        const li = idx(JSON.parse(A.run("JSON.stringify(aiLevels())")), LEVEL), si = idx(JSON.parse(A.run("JSON.stringify(typeof aiSpreads === 'function' ? aiSpreads() : [])")), SPREAD);
        if (li < 0) throw new Error("no such level: " + LEVEL);
        A.run(`setAiSpread(__S, ${si < 0 ? +SPREAD || 0 : si}); for (let i = 0; i < ${NB}; i++) addRival(__S); setAiLevel(__S, ${li});`);
        if (POLICY) A.run(fs.readFileSync(path.resolve(POLICY), "utf8"));
        const g = { seed, level: LEVEL, hours: HOURS, contactAt: null, warAt: null, firstBy: null, armyPeak: 0 };
        for (let t = 1; t <= HOURS * 3600; t++) {
            A.tick(1, true);
            if (t % 20) continue;
            const s = JSON.parse(A.run(`JSON.stringify({ c: __S.rivals.some(r => r.contact), w: Object.keys(__S.war || {}).map(p => [+p, __S.war[p].by]), a: Math.max(...__S.rivals.map(r => poolPeek(r.st, "soldiers").n)) })`));
            if (s.c && g.contactAt === null) g.contactAt = t;
            if (s.w.length && g.warAt === null) { g.warAt = t; g.firstBy = s.w[0][1] ? "neighbour" : "you"; }
            g.armyPeak = Math.max(g.armyPeak, s.a);
        }
        Object.assign(g, JSON.parse(A.run(`JSON.stringify((() => { const my = Object.keys(__S.own).length, th = __S.rivals.map(r => Object.keys(r.st.own).length).reduce((a, b) => a + b, 0), L = { wars: 0, byThem: 0, taken: 0, lost: 0, fallen: 0, killed: 0, warTime: 0 };
            __S.rivals.forEach(r => { const q = r.ledger || {}; for (const k in L) L[k] += q[k] || 0; const w = warOf(__S, r.id); if (w) { L.wars += 0; L.taken += w.taken; L.lost += w.lost; L.fallen += w.fallen; L.killed += w.killed; L.warTime += Math.round(__S.time - w.since); } });
            return { yourTiles: my, theirTiles: th, yourPop: Math.round(__S.pop), theirPop: Math.round(__S.rivals.reduce((a, r) => a + r.st.pop, 0)), yourSoldiers: poolPeek(__S, "soldiers").n, theirSoldiers: __S.rivals.reduce((a, r) => a + poolPeek(r.st, "soldiers").n, 0),
                wars: L.wars, declaredByThem: L.byThem, tilesTakenByYou: L.taken, tilesTakenByThem: L.lost, yourSoldiersFell: L.fallen, theirSoldiersFell: L.killed, warSeconds: L.warTime, atWarAtEnd: Object.keys(__S.war || {}).length }; })())`)));
        g.score = +(g.theirTiles / Math.max(1, g.theirTiles + g.yourTiles) + 0.002 * (g.tilesTakenByThem - g.tilesTakenByYou)).toFixed(4);
        out.push(g);
        if (!QUIET) console.log(`seed ${seed}: contact ${g.contactAt === null ? "never" : (g.contactAt / 60).toFixed(0) + " min"}, first war ${g.warAt === null ? "none" : (g.warAt / 60).toFixed(0) + " min by " + g.firstBy}, wars ${g.wars}, tiles you ${g.yourTiles} v them ${g.theirTiles}, taken by you ${g.tilesTakenByYou} / by them ${g.tilesTakenByThem}, soldiers fell ${g.yourSoldiersFell} v ${g.theirSoldiersFell}, their army peak ${g.armyPeak}, score ${g.score}`);
    }
    if (JSONOUT) fs.writeFileSync(JSONOUT, JSON.stringify(out, null, 1));
    if (!QUIET && out.length > 1) console.log(`mean score ${(out.reduce((a, g) => a + g.score, 0) / out.length).toFixed(4)}`);
})().catch(e => { console.error(e.stack || e); process.exit(2); });
