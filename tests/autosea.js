// Sea automation (automation.js: autoSea / seaPlan): with the Colonise by sea switch on and a port built, automation builds a boat and settles shore
// by itself; it does nothing when switched off, without a port, or without the means; and it never over-builds boats.
const path = require("path"), fs = require("fs"), zlib = require("zlib"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const id = "earth-mercator-10km", meta = JSON.parse(fs.readFileSync(path.join(root, "maps", id + ".json"), "utf8")), bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file)));
    const game = async (port, auto) => { const A = await make(root); A.ctx.__meta = meta; A.ctx.__bytes = bytes; A.run("registerMap(__meta, __bytes)");
        A.run(`__S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "${id}", mapstart: "Rhine delta" })`);
        const pk = JSON.parse(A.run(`(() => { const c = __S.center; for (let r = 1; r < 60; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = c.x + dx, y = c.y + dy, td = TD[terrainAt(x, y)];
            if (!td.water && td.buildable !== false && !WS.owner.has(K(x, y)) && nb4.some(([ax, ay]) => TD[terrainAt(x + ax, y + ay)].naval)) return JSON.stringify([x, y]); } return "null"; })()`));
        if (port) A.run(`__S.own[K(${pk[0]}, ${pk[1]})] = { x: ${pk[0]}, y: ${pk[1]}, b: "${port}" }; __S.bld.${port} = 1; rebuildWorld(__S); RUN(__S).sea = null`);
        A.run(`__S.auto = ${JSON.stringify(auto)}; ["planks", "wood", "stone", "rope", "food", "bricks", "clay"].forEach(r => __S.res[r] = capOf(__S, r) * 0.9)`);
        A.pk = pk; return A; };
    const isolated = A => A.run(`Object.values(__S.own).filter(t => !(t.x === ${A.pk[0]} && t.y === ${A.pk[1]}) && nb4.every(([dx, dy]) => !__S.own[K(t.x + dx, t.y + dy)])).length`);

    let A, B; A = await game("landing", {}); A.tick(900, true);
    ok(A.run("__S.pools === undefined") && isolated(A) === 0, "with the switch off, automation builds no boats and settles nothing");
    A = await game(null, { sea: true }); A.tick(900, true);
    ok(A.run("__S.pools === undefined"), "with the switch on but no port, there is nothing to do");
    A = await game("landing", { sea: true }); A.run("__S.res.planks = 0; __S.res.rope = 0"); A.tick(5, true);
    ok(A.run("__S.pools === undefined"), "and without the planks and rope for a boat it does not start one");

    A = await game("landing", { sea: true }); const tiles0 = A.run("Object.keys(__S.own).length"); A.tick(900, true);
    ok(A.run("__S.pools && __S.pools.boats.n >= 1"), `with a port and the switch on, it builds a boat (${A.run("__S.pools ? __S.pools.boats.n : 0")} built)`);
    ok(isolated(A) >= 1 && A.run("Object.keys(__S.own).length") > tiles0, `and settles shore by sea (${isolated(A)} colony tiles, ${A.run("Object.keys(__S.own).length") - tiles0} tiles gained, with land claiming off)`);
    ok(A.run("(() => { const p = __S.pools.boats; return p.n + p.q.length <= berths(__S, 'boats'); })()"), "it never builds more boats than there are berths");
    // no port yet: it builds the first one on a shore tile of your own, when it is time
    const shore = async (lvl, auto) => { const B = await game(null, auto); B.run(`__S.own[K(${B.pk[0]}, ${B.pk[1]})] = { x: ${B.pk[0]}, y: ${B.pk[1]}, b: null }; rebuildWorld(__S); __S.tech.seafaring = true; __S.unlocked["bld:landing"] = true; __S.autoExpand = ${lvl}; RUN(__S).sea = null`); return B; };
    B = await shore(3, { sea: true }); B.tick(30, true);
    ok(B.run("ports(__S).length === 1 && __S.bld.landing === 1"), "with a shore tile of your own and the Land-hungry level, it builds a Landing Stage straight away");
    B = await shore(0, { sea: true }); B.tick(30, true);
    ok(B.run("ports(__S).length === 0"), "at the Cautious level it waits while there is plenty of land on foot");
    B = await shore(3, {}); B.tick(30, true);
    ok(B.run("ports(__S).length === 0"), "and with the switch off it never builds one");
    ok(A.run("(() => { const o = autoOrder(__S); return o.includes('sea') && o.indexOf('sea') === o.indexOf('land') - 1; })()"), "Colonise by sea is one of the automation priorities, just ahead of land on foot by default");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
