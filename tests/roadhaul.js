// Roads speed up hauling (roads.js, G.map.roads): a deposit near a road is nearer its depot once you have the tech, paving makes it more so, strength 0 switches it off, a road that is not kept up fades towards half,
// a deposit out of range is unaffected, the upkeep is charged on the road tiles in use, and the game's own data passes validation with the new tech and rule.
const path = require("path"), fs = require("fs"), root = path.join(__dirname, ".."), { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    run("S = startNew(26, null, {})");
    run(`globalThis.__d = G.deposits[0]; globalThis.__DT = dterr(__d)[0]; globalThis.__PL = G.map.terrain.find(t => !t.water && !dterr(__d).includes(t.id)).id; globalThis.__ta = terrainAt;
         terrainAt = (x, y) => (x >= 6 && x <= 9 && y === 1) || (x >= 3 && x <= 4 && y === 7) ? __DT : __PL`);
    // a depot at the origin, a row of huts along y = 0 (which makes a road with a trunk by the depot), a deposit patch beside the far end of it and another well away from it
    run(`S.own = {}; const put = (x, y, b) => { S.own[K(x, y)] = { x, y, b }; }; put(0, 0, "center"); for (let x = 1; x <= 8; x++) put(x, 0, "hut"); for (let x = 6; x <= 9; x++) put(x, 1, null); put(3, 7, null); put(4, 7, null);
         S.rev++; S.tech = {}; S.cond = {}; RUN(S).hc = null; S.res.stone = 1000; S.res.wood = 1000`);
    const avg = () => { run("RUN(S).hc = null"); return run("haul(S, __d.id)"); };
    const R = () => run("G.map.roads");
    const base = avg(); ok(base.avg > 5 && !base.road, `with no road tech the deposit patch is ${base.avg.toFixed(1)} tiles from the depot and nothing changes`);
    run("S.tech.wheelwrighting = true"); const w = avg(); ok(w.road && w.avg < base.avg - 0.5 && w.eff > base.eff, `wheelwrighting: carts on the dirt tracks bring it to ${w.avg.toFixed(1)} tiles (hauling ${Math.round(base.eff * 100)}% to ${Math.round(w.eff * 100)}%)`);
    run("S.tech.paving = true"); const p = avg(); ok(p.avg < w.avg - 0.3, `paving: ${p.avg.toFixed(1)} tiles`);
    run("G.map.roads.strength = 0"); const z = avg(); ok(Math.abs(z.avg - base.avg) < 1e-9 && !z.road, "strength 0 puts it back exactly as it was (the new-game rule 'How much roads speed up hauling')");
    run("G.map.roads.strength = 0.5"); const h = avg(); ok(h.avg > p.avg && h.avg < base.avg, "half strength is half way");
    run("G.map.roads.strength = 1; S.tech = { wheelwrighting: true }; S.cond.roads = 0"); const worn = avg(); ok(worn.avg > w.avg && worn.avg < base.avg, `roads that have gone to ruin help only half as much (${worn.avg.toFixed(1)} between ${w.avg.toFixed(1)} and ${base.avg.toFixed(1)})`);
    run("S.cond = {}");
    const via = run(`(() => { const rr = roadReach(S); return [rr.via({ x: 7, y: 1 }), rr.via({ x: 3, y: 7 })]; })()`); ok(via[0] < 8 && via[1] === Infinity, "a deposit tile within two tiles of a road uses it and one farther off does not");
    run("G.map.roads.range = 0"); ok(run("roadReach(S).via({ x: 7, y: 1 })") === Infinity, "and the range is the data's to set"); run("G.map.roads.range = 2");

    run("S.tech = {}"); ok(run("roadUpkeep(S)") === 0 && run("roadReach(S)") === null, "with no tech there is no upkeep and nothing to work out");
    run("S.tech = { wheelwrighting: true }"); const nTiles = run("roadUpkeep(S)"), net = run("roadsFor(S)"); ok(nTiles > 0 && nTiles === net.list.filter(r => run(`roadLevel(${r.t})`) >= 1).length, `the upkeep is paid on the ${nTiles} tiles that are tracks or roads`);
    run("S.res.stone = 1000"); const before = run("flows(S, 1).R.stone.c"); run("S.tech = {}"); const none = run("flows(S, 1).R.stone.c"); ok(before > none + 1e-9, "upkeep is a stone drain in the flows");
    run("S.tech = { wheelwrighting: true }; S.res.stone = 1000; for (let i = 0; i < 50; i++) step(S, 10)"); ok((run("S.cond.roads") || 1) === 1, "kept up, the roads stay in repair");
    run("S.res.stone = 0; S.cond = {}; for (let i = 0; i < 400; i++) { S.res.stone = 0; step(S, 5); }"); const c = run("S.cond.roads"); ok(c < 0.9, `unpaid, they fall into disrepair (condition ${c.toFixed(2)})`);
    const after = run("RUN(S).hc ? haul(S, __d.id) : null") || avg(); ok(after.avg > w.avg, "and the haul distances were worked out again as they went");
    run("S.tech = {}; S.res.stone = 1000; step(S, 5)"); ok(run("S.cond.roads") === undefined, "without a road tech the condition is forgotten");

    // data: the game's own gamedata.json passes the validator (validate.js), and the new checks catch what they should
    const vm = require("vm"), vctx = { window: {}, console }; vm.createContext(vctx); vm.runInContext(fs.readFileSync(path.join(root, "validate.js"), "utf8"), vctx);
    const data = () => JSON.parse(fs.readFileSync(path.join(root, "gamedata.json"), "utf8")), check = d => vctx.window.validateGameData(d).filter(o => o.level === "error").map(o => o.where + ": " + o.msg).join(" | ");
    ok(check(data()) === "", "the game's data passes validation with the paving tech and the road rules" + (check(data()) ? " (" + check(data()) + ")" : ""));
    let d = data(); d.map.roads.tiers[0].tech = "nope"; ok(/map\.roads.*tech must be a tech id/.test(check(d)), "a tier naming a tech that does not exist is caught");
    d = data(); d.map.roads.tiers[1].step = 2; ok(/step must be/.test(check(d)), "as is a step above 1");
    d = data(); d.map.roads.tiers[1].from = 3; ok(/from must be/.test(check(d)), "a level that is not footpath, track or road");
    d = data(); d.map.roads.strength = 3; ok(/strength must be/.test(check(d)), "a strength above 1");
    d = data(); d.map.roads.upkeep = { gold_dust: 1 }; ok(/unknown resource/.test(check(d)), "and an upkeep in a resource that does not exist");
    d = data(); delete d.map.roads; d.newGame.options = d.newGame.options.filter(o => o.id !== "roadHaul"); d.techs = d.techs.filter(t => t.id !== "paving"); ok(check(d) === "", "a game without the road block (an old mod) is still valid");
    const t = run("G.techs.find(t => t.id === 'paving')"); ok(t && JSON.stringify(t.requires).includes("stonecutting") && JSON.stringify(t.requires).includes("wheelwrighting"), "paving needs stonecutting and wheelwrighting");
    ok(run("G.newGame.options.some(o => o.id === 'roadHaul' && o.path === 'map.roads.strength')"), "the new-game rule for how much roads help is there");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
