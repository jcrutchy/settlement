// node tests/wargame.js [--seeds 1,2,3] [--hours 3] [--level Ruthless] [--spread 0] [--neighbours 1] [--fleet 0[,0]] [--jobs 1] [--army on|off] [--policy file.js] [--json out.json] [--quiet]
// A headless war game: your settlement on full automation against neighbours, for a number of hours of game time, and a few numbers for each game that say how
// the neighbour (and so its war policy) did. This is the harness to run a smarter neighbour against: nothing in the engine needs to change.
//
//   --policy file.js   a script run inside the game before it starts; it assigns Settlement.policy.war (see war.js: declare, acceptPeace, suePeace, armyShare, each
//                      a function of the flat observation warObs()). Without it the hand-written BASE_WAR_POLICY plays.
//   --jobs N           play the seeds in N processes at once (a game is one core; results are the same as one after the other, printed in seed order)
//   --fleet N[,M]      give you N and every neighbour M (default: N too) berthed warships, and the yards for them, at the start, so the sea war can be seen without ports being built first
//                      (equal fleets hold the sea at 0 and nothing happens; try 0,4 or 4,0)
//   --army off         your military automation is off, so you keep only your militia: a neighbour that is allowed to be aggressive then attacks reliably (the default
//                      "on" matches a player who lets automation raise an army, and a Ruthless neighbour often finds you too strong to declare on)
//   --level, --spread  the neighbours' skill level and starting distance, by name or index (see ai.levels and ai.spreads in gamedata.json)
//
// Per game it reports: when your lands first touched (contact), when the first war began and who declared it, wars, tiles taken and lost by the neighbour, soldiers it
// lost and killed, your and its land and population at the end, its peak army, and a default score for the neighbour: its share of the land of both
// ((its tiles) / (its tiles + yours)) plus 0.002 per tile it took net, so a policy that grows and wins fights scores higher. Everything else is in --json for your own score.
// Runs one real second per simulated second like live play, so a 3 hour game takes about two minutes of Node; run several processes for several seeds in parallel.
const path = require("path"), fs = require("fs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const SEEDS = arg("seeds", "1").split(",").map(Number), HOURS = +arg("hours", 3), LEVEL = arg("level", "Ruthless"), SPREAD = arg("spread", "0"), NB = +arg("neighbours", 1),
    POLICY = arg("policy", ""), JOBS = +arg("jobs", 1), ARMY = arg("army", "on"), FLEET = arg("fleet", "0").split(",").map(Number), JSONOUT = arg("json", ""), QUIET = process.argv.includes("--quiet");
const root = path.join(__dirname, ".."), WORLD = ["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js", "greatworks.js", "pressures.js"];
const make = require("./adapter")(WORLD, { ui: false });
const idx = (list, v) => /^\d+$/.test(v) ? +v : list.findIndex(x => x.name.toLowerCase() === String(v).toLowerCase());

async function inChildren() { // --jobs: one child process per seed, at most JOBS at a time
    const { spawn } = require("child_process"), os = require("os"), res = new Array(SEEDS.length);
    const strip = process.argv.slice(2).reduce((a, x, i, all) => (["--seeds", "--json", "--jobs"].includes(x) || ["--seeds", "--json", "--jobs"].includes(all[i - 1])) ? a : a.concat(x), []);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(JOBS, SEEDS.length) }, async () => {
        while (next < SEEDS.length) {
            const i = next++, tmp = path.join(os.tmpdir(), `wargame-${process.pid}-${SEEDS[i]}.json`);
            const text = await new Promise((ok, bad) => { let o = ""; const c = spawn(process.execPath, [__filename, ...strip, "--seeds", String(SEEDS[i]), "--json", tmp], { env: Object.assign({}, process.env, { WG_CHILD: "1" }) }); c.stdout.on("data", d => o += d); c.stderr.on("data", d => process.stderr.write(d)); c.on("close", code => code ? bad(new Error("seed " + SEEDS[i] + " failed")) : ok(o)); });
            res[i] = { text, json: JSON.parse(fs.readFileSync(tmp, "utf8"))[0] }; fs.unlinkSync(tmp);
        }
    }));
    if (!QUIET) res.forEach(r => process.stdout.write(r.text));
    if (JSONOUT) fs.writeFileSync(JSONOUT, JSON.stringify(res.map(r => r.json), null, 1));
}

(async () => {
    if (JOBS > 1 && SEEDS.length > 1 && !process.env.WG_CHILD) return inChildren();
    const out = [];
    for (const seed of SEEDS) {
        const A = await make(root); await A.newGame(seed, "relaxed");
        A.run(`for (const k in __S.auto) __S.auto[k] = true;`);
        const li = idx(JSON.parse(A.run("JSON.stringify(aiLevels())")), LEVEL), si = idx(JSON.parse(A.run("JSON.stringify(typeof aiSpreads === 'function' ? aiSpreads() : [])")), SPREAD);
        if (li < 0) throw new Error("no such level: " + LEVEL);
        A.run(`setAiSpread(__S, ${si < 0 ? +SPREAD || 0 : si}); for (let i = 0; i < ${NB}; i++) addRival(__S); setAiLevel(__S, ${li});`);
        if (POLICY) A.run(fs.readFileSync(path.resolve(POLICY), "utf8"));
        if (ARMY === "off") A.run(`__S.auto.military = false;`);
        if (FLEET[0] || FLEET[1]) A.run(`[[__S, ${FLEET[0]}], ...__S.rivals.map(r => [r.st, ${FLEET.length > 1 ? FLEET[1] : FLEET[0]}])].forEach(([st, n]) => { st.pools = st.pools || {}; st.pools.warships = { n, q: [], trips: [] }; st.bld.navalyard = Math.max(st.bld.navalyard || 0, n); });`);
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
        Object.assign(g, JSON.parse(A.run(`JSON.stringify((() => { const all = (__S.warLog || []).concat(Object.values(__S.war || {})); return { raidsByYou: all.reduce((n, w) => n + (w.raided || 0), 0), raidsOnYou: all.reduce((n, w) => n + (w.raidedOn || 0), 0), yourShips: poolPeek(__S, "warships").n, theirShips: __S.rivals.reduce((a, r) => a + poolPeek(r.st, "warships").n, 0) }; })())`)));
        g.score = +(g.theirTiles / Math.max(1, g.theirTiles + g.yourTiles) + 0.002 * (g.tilesTakenByThem - g.tilesTakenByYou)).toFixed(4);
        out.push(g);
        if (!QUIET) console.log(`seed ${seed}: contact ${g.contactAt === null ? "never" : (g.contactAt / 60).toFixed(0) + " min"}, first war ${g.warAt === null ? "none" : (g.warAt / 60).toFixed(0) + " min by " + g.firstBy}, wars ${g.wars}, raids by you ${g.raidsByYou} on you ${g.raidsOnYou}, warships you ${g.yourShips} them ${g.theirShips}, tiles you ${g.yourTiles} v them ${g.theirTiles}, taken by you ${g.tilesTakenByYou} / by them ${g.tilesTakenByThem}, soldiers fell ${g.yourSoldiersFell} v ${g.theirSoldiersFell}, their army peak ${g.armyPeak}, score ${g.score}`);
    }
    if (JSONOUT) fs.writeFileSync(JSONOUT, JSON.stringify(out, null, 1));
    if (!QUIET && out.length > 1) console.log(`mean score ${(out.reduce((a, g) => a + g.score, 0) / out.length).toFixed(4)}`);
})().catch(e => { console.error(e.stack || e); process.exit(2); });
