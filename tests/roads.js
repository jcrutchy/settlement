// Paths and roads (roads.js): how the network is worked out from the buildings (joined nearest the depot first, traffic adding up on the trunks, bridges over a little water, nothing over a lot,
// nothing for a building out on its own), that it never disagrees with itself (sides match across every shared edge), its cache, the merged network, and that Painted draws it at every zoom.
const path = require("path"), fs = require("fs"), root = path.join(__dirname, ".."), { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    for (const r of ["classic", "painted"]) require("vm").runInContext(fs.readFileSync(path.join(root, `render-${r}.js`), "utf8"), ctx);
    run("S = startNew(26, null, {})");
    const place = (list) => { ctx.__l = list; run(`S.own = {}; for (const [x, y, b] of __l) S.own[K(x, y)] = { x, y, b }; S.rev = (S.rev || 0) + 1; S.rivals = []`); };
    const net = () => run("roadsFor(S)"), tile = (n, x, y) => n.tiles.get(`${x},${y}`);
    const json = n => JSON.stringify([...n.tiles.values()]);
    run("globalThis.__water = G.map.terrain.find(t => t.water).id; globalThis.__land = G.map.terrain.find(t => !t.water).id; globalThis.__wet = () => false; globalThis.__ta = terrainAt; terrainAt = (x, y) => __wet(x, y) ? __water : __land");

    place([[0, 0, "hut"]]); ok(net().list.length === 0 && net().lamps.length === 0, "with no depot there are no roads");
    place([[0, 0, "center"]]); ok(net().list.length === 0, "and a depot on its own needs none");
    place([[0, 0, "center"], [3, 0, "hut"]]); let n = net();
    ok(n.list.length === 4 && [0, 1, 2, 3].every(x => tile(n, x, 0)), "a building three tiles from the town centre gets a road of four tiles, centre to door");
    ok(tile(n, 0, 0).m === 2 && tile(n, 1, 0).m === 10 && tile(n, 2, 0).m === 10 && tile(n, 3, 0).m === 8, "each tile knows which sides the road leaves by (east at the centre, east and west between, west at the building)");
    const route = n.routes.get("3,0"); ok(route && route.pts[0][0] === 3 && route.pts[route.pts.length - 1][0] === 0, "and the building's route runs from it to what it joins");
    const recip = () => { let bad = 0; run("roadsAll(S)").tiles.forEach(r => { for (const [dx, dy, bit, nb] of [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]]) if (r.m & bit) { const q = run("roadsAll(S)").tiles.get(`${r.x + dx},${r.y + dy}`); if (!q || !(q.m & nb)) bad++; } }); return bad; };
    ok(recip() === 0, "every side a road leaves a tile by is met by the next tile");

    place([[0, 0, "center"], ...[1, 2, 3, 4, 5, 6].map(x => [x, 0, "hut"])]); n = net();
    ok(tile(n, 1, 0).t === 6 && tile(n, 6, 0).t === 1 && tile(n, 3, 0).t > tile(n, 5, 0).t, "buildings in a row join the one before, and the traffic adds up towards the depot (6 at the trunk, 1 at the end)");
    ok(run("roadLevel(1) === 0 && roadLevel(3) === 1 && roadLevel(8) === 2") && n.lamps.every(l => run(`roadLevel(${tile(n, l.x, l.y).t})`) >= 1), "a footpath carries 1 or 2, a track 3 to 7, a road more; lamps only line tracks and roads");
    ok(n.routes.size === 6 && n.routes.get("6,0").pts.length === 2, "each building has a route, to the nearest of what is already joined");

    place([[0, 0, "center"], [30, 0, "hut"]]); n = net(); ok(!tile(n, 30, 0), "a building thirty tiles from anything is left alone");
    place([[0, 0, "center"], [14, 0, "hut"]]); n = net(); ok(!!tile(n, 14, 0), "but fourteen tiles from a depot it is joined");
    place([[0, 0, "center"], [20, 0, "storehouse"]]); n = net(); ok(tile(n, 10, 0) && tile(n, 20, 0).m === 8, "depots twenty tiles apart are joined by a road between them");
    place([[0, 0, "center"], [40, 0, "storehouse"]]); n = net(); ok(n.list.length === 0, "and forty apart are not");
    place([[0, 0, "center"], [20, 0, "storehouse"]]); n = net(); ok(tile(n, 10, 0).t >= 3, "a link between depots counts as busy");

    run("__wet = (x, y) => x === 5"); place([[0, 0, "center"], [8, 0, "hut"]]); n = net();
    ok(tile(n, 5, 0) && tile(n, 5, 0).br === true && !tile(n, 4, 0).br, "a road across a river gets a bridge on the water tile and only there");
    run("__wet = (x, y) => x >= 5 && x <= 8"); place([[0, 0, "center"], [12, 0, "hut"]]); n = net();
    ok(!tile(n, 12, 0), "and a lake four tiles wide is not bridged");
    run("__wet = (x, y) => x >= 5 && x <= 8 && y === 0"); place([[0, 0, "center"], [12, 2, "hut"]]); n = net(); // water on one of the two L-shaped routes only
    ok(!!tile(n, 12, 2) && ![5, 6, 7, 8].some(x => tile(n, x, 0)) && ![...n.tiles.values()].some(r => r.br), "when one of the two routes is dry it takes that one, round the water");
    run("__wet = () => false");

    const town = [[0, 0, "center"], ...[[2, 1], [4, 3], [6, 2], [3, 5], [7, 6], [1, 4]].map(([x, y]) => [x, y, "hut"])];
    place(town); const a1 = json(net());
    ok(json(run("buildRoads(S)")) === a1, "the same buildings always make the same roads (a fresh build is the same as the kept one)");
    const o1 = net(); place(town); ok(net() === o1, "the network is kept while the buildings are the same, even when the list of tiles is made again");
    place([...town, [30, 30, null]]); ok(net() === o1, "and claiming bare land does not rebuild it");
    place([...town].reverse()); ok(net() === o1, "nor does the order the tiles come in");
    place([...town, [5, 5, "hut"]]); ok(net() !== o1 && !!tile(net(), 5, 5), "but a new building does"); place(town.map(t => t[2] === "hut" && t[0] === 2 ? [t[0], t[1], "farm"] : t)); ok(net() !== o1, "and so does one that becomes another kind");

    place([[0, 0, "center"], [3, 0, "hut"]]); run("S.rivals = [{ st: { own: { [K(50, 50)]: { x: 50, y: 50, b: 'center' }, [K(53, 50)]: { x: 53, y: 50, b: 'hut' } }, rev: 1 } }]");
    const all = run("roadsAll(S)"); ok(all.tiles.has("51,50") && all.tiles.has("1,0") && all.list.length === 8, "everyone's roads are merged into one network for the renderer");
    ok(all.routes === run("roadsFor(S)").routes, "and the walkers' routes are your own");

    // drawn
    run(`SETTINGS.render.renderer = "painted"`); place([[0, 0, "center"], ...[1, 2, 3, 4, 5].map(x => [x, 0, "hut"]), ...[1, 2, 3].map(y => [3, y, "hut"])]);
    const cnt = {}, calls = () => cnt.n; let bad = 0;
    const mk = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : k === "measureText" ? () => ({ width: 10 }) : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "createImageData" ? (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) : (...a) => { cnt.n++; if (k === "stroke") cnt.s++; if (k === "fillRect") cnt.r++; if (a.some(v => typeof v === "number" && !isFinite(v))) bad++; }, set: (t, k, v) => { t[k] = v; return true; } });
    const draw = (z, o) => { cnt.n = 0; cnt.s = 0; cnt.r = 0; ctx.__c = mk(); ctx.__o = o; run(`SETTINGS.render.options.painted = __o; S.time = 0; zoom = ${z}; cam = { x: 3.5, y: 0.5 }; RENDERERS.painted.draw({ ctx: __c, W: 800, H: 500, cam, zoom, time: 0, world: WORLD, opts: optsOf(RENDERERS.painted) })`); return { n: cnt.n, s: cnt.s, r: cnt.r }; };
    for (const z of [3, 6, 12, 40, 90, 224]) draw(z, {}); ok(bad === 0, "Painted draws the roads at every zoom without a bad coordinate");
    const on = draw(40, { roads: true }), off = draw(40, { roads: false }); ok(on.s >= off.s + 6, "and the roads can be switched off (a verge, a surface and a strip for each level)");
    run("__wet = (x, y) => x === 2 && y === 0"); place([[0, 0, "center"], [4, 0, "hut"]]); const bOn = draw(40, { roads: true }), bOff = draw(40, { roads: false }); ok(bOn.r >= bOff.r + 4 && bad === 0, "bridges draw as well (shadow, deck and rails)");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
