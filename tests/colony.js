// Colony boats and sea expeditions (colony.js): ports give berths and reach, boats are built up to the berths, an expedition settles a shore tile in reach,
// and a game that never builds a port is untouched. Game time is driven by hand through the tick event, so nothing else in the economy moves.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root), id = "earth-mercator-10km", meta = JSON.parse(fs.readFileSync(path.join(root, "maps", id + ".json"), "utf8"));
    A.ctx.__meta = meta; A.ctx.__bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file))); A.run("registerMap(__meta, __bytes)");
    A.run(`__S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "${id}", mapstart: "Rhine delta" })`);
    const at = t => A.run(`__S.time = ${t}; Settlement.emit("tick", __S, 1, false)`); // jump to a game time and let boats react

    ok(A.run("__S.pools === undefined && berths(__S, 'boats') === 0 && seaReach(__S).size === 0 && boatsFree(__S) === 0"), "a game with no port has no pool state, no berths and no sea reach");
    ok(A.run("buildBoat(__S) === false && expedition(__S, 0, 0) === false"), "and cannot build boats or send expeditions");

    // a port on the nearest shore tile: claim it directly (as if you had walked there) and put a Landing Stage on it
    const pk = JSON.parse(A.run(`(() => { const c = __S.center; for (let r = 1; r < 60; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = c.x + dx, y = c.y + dy, td = TD[terrainAt(x, y)];
        if (!td.water && td.buildable !== false && !WS.owner.has(K(x, y)) && nb4.some(([ax, ay]) => TD[terrainAt(x + ax, y + ay)].naval)) return JSON.stringify([x, y]); } return "null"; })()`));
    ok(pk !== null, `there is a shore tile near the Rhine delta start (${pk})`);
    const level = lv => { A.run(`(() => { const k = K(${pk[0]}, ${pk[1]}); __S.own[k] = { x: ${pk[0]}, y: ${pk[1]}, b: "${lv}" }; ["landing", "harbour", "deepport"].forEach(b => __S.bld[b] = b === "${lv}" ? 1 : 0); rebuildWorld(__S); RUN(__S).sea = null; })()`); };
    level("landing");
    const reach = {}; for (const lv of ["landing", "harbour", "deepport"]) { level(lv); reach[lv] = A.run("seaReach(__S).size"); }
    ok(reach.landing > 0 && reach.landing < reach.harbour && reach.harbour < reach.deepport, `better ports reach more shore (Landing Stage ${reach.landing}, Harbour ${reach.harbour}, Deepwater Port ${reach.deepport} tiles)`);
    level("landing");
    ok(A.run("berths(__S, 'boats') === 1") && (level("harbour"), A.run("berths(__S, 'boats') === 2")) && (level("deepport"), A.run("berths(__S, 'boats') === 4")), "berths grow with the port level (1, 2 and 4)");
    level("landing");
    ok(A.run(`(() => { for (const e of seaReach(__S).values()) { const k = K(e.x, e.y), td = TD[terrainAt(e.x, e.y)];
        if (td.water || td.buildable === false || __S.own[k] || WS.owner.has(k) || claimable(__S, e.x, e.y) || e.dist > 11 || !nb4.some(([dx, dy]) => TD[terrainAt(e.x + dx, e.y + dy)].naval)) return false; } return true; })()`), "every reachable tile is free buildable shore beside navigable water, not already reachable on foot, within the reach");

    A.run("__S.res.planks = 1000; __S.res.rope = 1000; __S.res.wood = 1000; __S.res.stone = 1000; __S.res.bricks = 1000; __S.res.clay = 1000; __S.res.food = 1000;");
    ok(A.run("buildBoat(__S) === true && buildBoat(__S) === false"), "a boat can be built, and a second is refused with only one berth");
    ok(A.run("boatsFree(__S) === 0 && __S.pools.boats.n === 0 && __S.pools.boats.q.length === 1"), "the boat is in the yard, not at the quay yet");
    at(A.run("__S.pools.boats.q[0] - 1")); ok(A.run("__S.pools.boats.n === 0"), "it is not launched early");
    at(A.run("__S.pools.boats.q[0]")); ok(A.run("__S.pools.boats.n === 1 && boatsFree(__S) === 1"), "it launches when its build time is up");

    const near = JSON.parse(A.run("JSON.stringify([...seaReach(__S).values()].sort((a, b) => a.dist - b.dist)[0])")), far = JSON.parse(A.run("JSON.stringify([...seaReach(__S).values()].sort((a, b) => b.dist - a.dist)[0])"));
    const cn = A.run(`sum(seaTarget(__S, ${near.x}, ${near.y}).cost)`), cf = A.run(`sum(seaTarget(__S, ${far.x}, ${far.y}).cost)`), base = A.run("sum(claimCost(__S))");
    ok(cn >= base && cf > cn && near.dist < far.dist, `settling by sea costs the claim price plus the distance (${base} at hand, ${cn} for ${near.dist} tiles, ${cf} for ${far.dist})`);
    const before = JSON.parse(A.run("JSON.stringify({ res: __S.res, claims: __S.claims, dep: Object.fromEntries(Object.entries(__S.dep).map(([k, v]) => [k, v.cap])) })"));
    ok(A.run(`expedition(__S, ${far.x}, ${far.y}) === true`), "an expedition sails");
    const trip = JSON.parse(A.run("JSON.stringify(__S.pools.boats.trips[0])")), tg = JSON.parse(A.run(`JSON.stringify(seaTarget(__S, ${far.x}, ${far.y}))`));
    ok(A.run("boatsFree(__S) === 0") && A.run(`expedition(__S, ${near.x}, ${near.y}) === false`), "the boat is busy at sea, so a second expedition is refused");
    ok(trip.land - trip.t0 === tg.secs && trip.back - trip.t0 === 2 * tg.secs, `it lands after ${tg.secs} s and is home after ${2 * tg.secs} s`);
    ok(Object.keys(tg.cost).every(r => Math.abs(A.run(`__S.res.${r}`) - (before.res[r] - tg.cost[r])) < 1e-9), "the price was paid when it sailed");
    at(trip.land - 1); ok(A.run(`!__S.own[K(${far.x}, ${far.y})]`), "the shore is not yours before the boat lands");
    at(trip.land); ok(A.run(`!!__S.own[K(${far.x}, ${far.y})] && __S.claims === ${before.claims + 1} && WS.owner.has(K(${far.x}, ${far.y}))`), "it lands and the tile is yours");
    ok(A.run("boatsFree(__S) === 0 && __S.pools.boats.trips.length === 1"), "the boat is still on its way home");
    at(trip.back); ok(A.run("boatsFree(__S) === 1 && __S.pools.boats.trips.length === 0"), "and can sail again once it is back");
    const tid = A.run(`terrainAt(${far.x}, ${far.y})`);
    ok(A.run(`G.deposits.filter(d => dterr(d).includes("${tid}")).every(d => __S.dep[d.id].cap > ${JSON.stringify(before.dep)}[d.id])`), "the colony tile's deposits are added to your totals");

    // a rival takes the shore while the boat is on its way: refunded
    const t2 = JSON.parse(A.run("JSON.stringify([...seaReach(__S).values()].sort((a, b) => a.dist - b.dist)[0])")); A.run(`["planks", "wood", "stone", "food"].forEach(r => __S.res[r] = capOf(__S, r) / 2)`); // stock below the caps, so a refund is not clamped
    const r0 = JSON.parse(A.run("JSON.stringify(__S.res)")); ok(A.run(`expedition(__S, ${t2.x}, ${t2.y})`), "a second expedition sails");
    const tr2 = JSON.parse(A.run("JSON.stringify(__S.pools.boats.trips[0])"));
    A.run(`WS.owner.set(K(${t2.x}, ${t2.y}), { pid: 1, t: {} })`); at(tr2.land);
    ok(A.run(`!__S.own[K(${t2.x}, ${t2.y})]`) && Object.keys(tr2.cost).every(r => Math.abs(A.run(`__S.res.${r}`) - r0[r]) < 1e-9), "if someone else took the shore meanwhile, the colonists do not land and the price is refunded");
    at(tr2.back); ok(A.run("boatsFree(__S) === 1"), "and the boat still comes home");
    A.run(`WS.owner.delete(K(${t2.x}, ${t2.y}))`);

    // saves, and losing the port
    A.run("__S.time = 5000; __S.res.planks = 1000; __S.res.wood = 1000; __S.res.stone = 1000;"); const t3 = JSON.parse(A.run("JSON.stringify([...seaReach(__S).values()][0])"));
    A.run(`expedition(__S, ${t3.x}, ${t3.y})`); A.reload();
    ok(A.run("__S.pools.boats.trips.length === 1 && __S.pools.boats.n === 1"), "boats and trips survive a save and load");
    at(A.run("__S.pools.boats.trips[0].land")); ok(A.run(`!!__S.own[K(${t3.x}, ${t3.y})]`), "and the expedition still lands afterwards");
    A.run("__S.bld.landing = 0; __S.own[K(" + pk[0] + ", " + pk[1] + ")].b = null; rebuildWorld(__S); RUN(__S).sea = null;");
    ok(A.run("berths(__S, 'boats') === 0 && boatsFree(__S) === 0 && seaReach(__S).size === 0"), "without a port there are no berths, no free boats and no reach");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
