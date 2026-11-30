// Real-world map: the Earth raster in maps/, read the way the page does (gunzip, then registerMap). Checks known places, that a game started
// on it is placed in the right region and plays on with neighbours and a save/load, and that the generated map is untouched afterwards.
const fs = require("fs"), path = require("path"), zlib = require("zlib"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "sim.js", "actions.js", "automation.js", "world.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const meta = JSON.parse(fs.readFileSync(path.join(root, "maps/earth-10km.json"), "utf8")), bytes = zlib.gunzipSync(fs.readFileSync(path.join(root, "maps", meta.file)));
    ok(bytes.length === meta.w * meta.h, `raster is ${meta.w} x ${meta.h} tiles of ${meta.km} km`);
    const A = await make(root); A.ctx.__meta = meta; A.ctx.__bytes = bytes; A.run("registerMap(__meta, __bytes)");
    const tile = (lon, lat) => { const phi = -lat * Math.PI / 180; return [Math.floor(lon * Math.PI / 180 * meta.radiusKm * Math.cos(phi) / meta.km), Math.floor(phi * meta.radiusKm / meta.km)]; };
    const at = (lon, lat) => { const [x, y] = tile(lon, lat); return A.run(`(setWorld(1, "earth-10km"), terrainAt(${x}, ${y}))`); };
    const want = [["mid Atlantic", -30, 30, "ocean"], ["Sahara", 10, 25, "desert"], ["Greenland", -40, 72, "ice"], ["Antarctica", 0, -85, "ice"], ["Lake Michigan", -87, 43.9, "lake"], ["Lake Victoria", 33, -1, "lake"], ["Kansas", -98, 38.5, "plain"], ["Alps", 8.2, 46.5, "hills"]];
    for (const [n, lo, la, t] of want) { const g = at(lo, la), good = g === t || (t === "hills" && g === "orebed"); ok(good, `${n} (${la}, ${lo}) is ${t}${good ? "" : ", got " + g}`); }
    ok(A.run(`(setWorld(1, "earth-10km"), JSON.stringify(fmtLL(tileLL(${tile(4.9, 52.0).join(",")}))))`).includes("52.0°N 4.9°E"), "tile coordinates convert back to latitude and longitude");
    ok(A.run(`terrainAt(${meta.w},0) === "ocean" && terrainAt(0,${meta.h * 2}) === "ocean"`), "beyond the raster is open ocean");
    await A.newGame(26, "earth");
    const S = JSON.parse(A.json()), ll = JSON.parse(A.run(`JSON.stringify(tileLL(__S.center.x, __S.center.y))`));
    ok(S.map === "earth-10km" && !!ll, `an Earth game records its map and starts at ${ll && A.run(`fmtLL(${JSON.stringify(ll)})`)}`);
    ok(["plain"].includes(A.run(`terrainAt(__S.center.x, __S.center.y)`)), "the start tile meets the start rules (plain)");
    A.run(`__S = startNew(26, __S, { ...GP.newGame.presets.find(p => p.id === "earth").values, mapstart: "Loire" })`);
    const nl = JSON.parse(A.run(`JSON.stringify(tileLL(__S.center.x, __S.center.y))`));
    ok(Math.abs(nl.lat - 47.3) < 4 && Math.abs(nl.lon - 0.5) < 6, `the Loire start lands in France (${A.run(`fmtLL(${JSON.stringify(nl)})`)})`);
    A.act("addRival"); A.tick(900, true); A.reload();
    ok(A.run("__S.rivals.length") === 1 && A.run("__S.rivals[0].st.map") === "earth-10km", "a neighbour settles on the same map, and the game survives a save and load");
    await A.newGame(26, "standard");
    ok(A.run("__S.map === undefined && !WMAPID"), "a generated game afterwards has no map and uses the noise terrain again");
    const t1 = A.run("terrainAt(5,5)"); A.run(`setWorld(26, "earth-10km"); setWorld(26, null)`); ok(A.run("terrainAt(5,5)") === t1, "switching maps back and forth does not leave stale tiles behind");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
