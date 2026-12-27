// Real-world maps: the Earth rasters in maps/ (sinusoidal and Mercator), read the way the page does (gunzip, then registerMap). Checks known places, that a game
// started on each is placed in the right region and plays on with neighbours and a save/load, and that the generated map is untouched afterwards.
const fs = require("fs"), path = require("path"), zlib = require("zlib"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok0 = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const MAPS = [
    { id: "earth-10km", wrap: false, name: "sinusoidal", // lon = x*km/(R cos lat), lat = -y*km/R
      tile: (m, lon, lat) => { const phi = -lat * Math.PI / 180; return [Math.floor(lon * Math.PI / 180 * m.radiusKm * Math.cos(phi) / m.km), Math.floor(phi * m.radiusKm / m.km)]; } },
    { id: "earth-mercator-10km", wrap: true, name: "mercator", // lon = x*km/R, lat = 2 atan(exp(-y*km/R)) - 90 degrees
      tile: (m, lon, lat) => [Math.floor(lon * Math.PI / 180 * m.radiusKm / m.km), Math.floor(-m.radiusKm * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / m.km)] },
];
async function check(cfg) {
    const id = cfg.id, ok = (c, m) => ok0(c, `[${cfg.name}] ` + m);
    const meta = JSON.parse(fs.readFileSync(path.join(root, "maps", id + ".json"), "utf8")), bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file)));
    ok(bytes.length === meta.w * meta.h, `raster is ${meta.w} x ${meta.h} tiles of ${meta.km} km`);
    const A = await make(root); A.ctx.__meta = meta; A.ctx.__bytes = bytes; A.run("registerMap(__meta, __bytes)");
    ok(meta.projection === cfg.name, `the map declares its projection (${meta.projection})`);
    const tile = (lon, lat) => cfg.tile(meta, lon, lat);
    const at = (lon, lat) => { const [x, y] = tile(lon, lat); return A.run(`(setWorld(1, "${id}"), terrainAt(${x}, ${y}))`); };
    const want = [["mid Atlantic", -30, 30, "ocean"], ["Sahara", 10, 25, "desert"], ["Greenland", -40, 72, "ice"], ["Antarctica", 0, -85, "ice"], ["Lake Michigan", -87, 43.9, "lake"], ["Lake Victoria", 33, -1, "lake"], ["Kansas", -98, 38.5, "plain"], ["Alps", 8.2, 46.5, "hills"]];
    for (const [n, lo, la, t] of want) { const g = at(lo, la), good = g === t || (t === "hills" && g === "orebed"); ok(good, `${n} (${la}, ${lo}) is ${t}${good ? "" : ", got " + g}`); }
    ok(A.run(`(setWorld(1, "${id}"), JSON.stringify(fmtLL(tileLL(${tile(4.9, 52.0).join(",")}))))`).includes("52.0°N 4.9°E"), "tile coordinates convert back to latitude and longitude");
    ok(A.run(`terrainAt(${meta.w},0) === "ocean" && terrainAt(0,${meta.h * 2}) === "ocean"`), "beyond the raster is open ocean");
    const vals = extra => `{ ...GP.newGame.presets.find(p => p.id === "relaxed").values, map: "${id}"${extra ? ", " + extra : ""} }`; // the Relaxed rules on this map
    A.run(`if (typeof __S === "undefined") __S = startNew(1); __S = startNew(26, __S, ${vals()})`);
    const S = JSON.parse(A.json()), ll = JSON.parse(A.run(`JSON.stringify(tileLL(__S.center.x, __S.center.y))`));
    ok(S.map === id && !!ll, `an Earth game records its map and starts at ${ll && A.run(`fmtLL(${JSON.stringify(ll)})`)}`);
    ok(["plain"].includes(A.run(`terrainAt(__S.center.x, __S.center.y)`)), "the start tile meets the start rules (plain)");
    A.run(`__S = startNew(26, __S, ${vals('mapstart: "Loire"')})`);
    const nl = JSON.parse(A.run(`JSON.stringify(tileLL(__S.center.x, __S.center.y))`));
    ok(Math.abs(nl.lat - 47.3) < 4 && Math.abs(nl.lon - 0.5) < 6, `the Loire start lands in France (${A.run(`fmtLL(${JSON.stringify(nl)})`)})`);
    A.act("addRival"); A.tick(900, true); A.reload();
    ok(A.run("__S.rivals.length") === 1 && A.run("__S.rivals[0].st.map") === id, "a neighbour settles on the same map, and the game survives a save and load");
    if (cfg.wrap) { // wrap-around east-west (Mercator only)
        const Wd = meta.w, ox = meta.ox;
        A.run(`__S = startNew(26, __S, ${vals('wrap: true, mapstart: "Honshu"')})`);
        ok(A.run("WWRAP === true && __S.wrap === true"), "a game started with wrap-around records it");
        ok(A.run(`K(5, 7) === K(${5 + Wd}, 7) && K(5, 7) === K(${5 - Wd}, 7)`), "tiles one world apart are the same tile");
        ok(A.run(`(() => { for (let i = 0; i < 600; i++) { const x = -2000 + i * 7, y = -900 + i * 3; if (terrainAt(x, y) !== terrainAt(x + ${Wd}, y) || terrainAt(x, y) !== terrainAt(x - ${Wd}, y)) return false; } return true; })()`), "terrain repeats one world to the east and to the west");
        ok(A.run(`dist({ x: ${-ox}, y: 0 }, { x: ${Wd - 1 - ox}, y: 0 }) === 1 && dxw(0, 10) === 10`), "east-west distance goes the short way round");
        A.run("setWorld(1, null)"); A.reload();
        ok(A.run("WWRAP === true && WMAPID === \"" + id + "\""), "a save and load brings wrap-around back");
        A.run(`__S.own = {}; __S.own[K(${-ox}, 0)] = { x: ${-ox}, y: 0, b: null }; rebuildWorld(__S); __S.res.wood = 1e6; __S.res.stone = 1e6; __S.res.planks = 1e6;`);
        A.run("globalThis.__waterLimit = G.land.water; G.land.water = undefined"); // the seam tile is open sea here, so take the on-foot water limit (waterclaim.js) out of this check
        ok(A.run(`claimable(__S, ${-ox - 1}, 0) && claimable(__S, ${ox}, 0) && claimAt(__S, ${-ox - 1}, 0) && !!__S.own[K(${ox}, 0)] && !claimable(__S, ${ox}, 0)`), "land can be claimed across the seam, and it is the same tile on either side");
        A.run("G.land.water = globalThis.__waterLimit");
        A.run(`__S = startNew(26, __S, ${vals('mapstart: "Honshu"')})`);
        ok(A.run("WWRAP === false && __S.wrap === undefined"), "without the option the map does not wrap");
    } else {
        A.run(`__S = startNew(26, __S, ${vals('wrap: true')})`);
        ok(A.run("WWRAP === false && __S.wrap === undefined"), "a map that cannot wrap ignores the option");
    }
    await A.newGame(26, "standard");
    ok(A.run("__S.map === undefined && !WMAPID"), "a generated game afterwards has no map and uses the noise terrain again");
    const t1 = A.run("terrainAt(5,5)"); A.run(`setWorld(26, "${id}"); setWorld(26, null)`); ok(A.run("terrainAt(5,5)") === t1, "switching maps back and forth does not leave stale tiles behind");
}
(async () => {
    for (const cfg of MAPS) await check(cfg);
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
