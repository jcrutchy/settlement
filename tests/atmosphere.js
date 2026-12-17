// The sun, the time of day and the season (atmosphere() in ui-map.js): where shadows fall at each hour, how dark the night is, which season it is and what each does to the tint, that the cached picture's key moves
// only in whole steps (an hour of sun, a twelfth of a year, a step of town radius) while the tint moves smoothly, that the once-a-second check redraws the map only when something showed a change, and that a saved
// choice that is no longer on offer falls back to its default. Uses the page layer; no canvas is needed.
const path = require("path"), fs = require("fs"), root = path.join(__dirname, "..");
const { loadNew } = require("./harness"), { pageFiles } = require("./files");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const { ctx, run } = await loadNew(root, pageFiles(root), { ui: true });
    require("vm").runInContext(fs.readFileSync(path.join(root, "render-painted.js"), "utf8"), ctx);
    run(`S = startNew(26, null, { ...GP.newGame.presets.find(p => p.id === "relaxed").values })`);
    const at = (o, t) => { run(`S.time = ${t}`); return JSON.parse(run(`JSON.stringify(atmosphere(${JSON.stringify(o)}))`)); };
    const dn = { daynight: "normal" }, ss = { seasons: "normal" }; // a 720 s day (6:00 at t = 0, 12:00 at 180 s) and a 1200 s year (a twelfth is 100 s)

    const off = at({}, 500);
    ok(!off.on && off.tkey === "off" && off.tint.every(v => v === 1) && off.sh && off.sh.dx > 0 && off.sh.dy > 0, "with everything off there is no tint and the shadows fall to the south-east");
    ok(at({}, 0).bkey === at({}, 9999).bkey, "and the cached picture's key does not move with the clock");

    const noon = at(dn, 180), morn = at(dn, 60), eve = at(dn, 300), night = at(dn, 540);
    ok(noon.night === 0 && noon.tint.every(v => v > 0.99), "noon is bright, with no tint");
    ok(noon.sh && noon.sh.dy < 0 && Math.abs(noon.sh.dx) < 0.1, "at noon the sun is in the south and shadows fall north");
    ok(morn.sh && morn.sh.dx < 0 && eve.sh && eve.sh.dx > 0, "in the morning shadows fall west and in the evening east");
    ok(Math.hypot(morn.sh.dx, morn.sh.dy) > Math.hypot(noon.sh.dx, noon.sh.dy), "and they are longer when the sun is low");
    ok(night.night > 0.99 && night.sh === null && night.glow > 0.99 && night.tint[2] > night.tint[0], "at night it is dark and blue, there are no shadows and the lights are at full glow");
    ok(at(dn, 360).sh === null && at(dn, 0).night > 0 && at(dn, 0).night < 0.5, "the sun is down at 18:00 and still low at 6:00, so both are dusky");
    const dusk = at(dn, 330); ok(dusk.tint[0] > dusk.tint[2], "the hour before sunset is warm (red over blue)");
    ok(at(dn, 180).bkey === at(dn, 200).bkey && at(dn, 180).bkey !== at(dn, 260).bkey, "the key is the same within an hour of sun and changes with the next");
    ok(at(dn, 335).tkey !== at(dn, 355).tkey && at(dn, 335).bkey === at(dn, 355).bkey, "while the tint key follows the light more finely, within one hour of sun");
    ok(at({ daynight: "slow" }, 360).hour === 12 && at({ daynight: "normal" }, 360).hour === 18 && at({ daynight: "fast" }, 360).hour === 6, "slow, normal and fast days run at their own speeds (at 360 s it is noon, 18:00 and 6:00)");
    ok(at({ daynight: "normal", lights: false }, 540).glow === 0, "lights can be switched off");
    ok(at({ daynight: "fast" }, 90).hour === 12, "a fast day is 6 minutes (noon at 90 s)");

    const spring = at(ss, 0), summer = at(ss, 450), autumn = at(ss, 750), winter = at(ss, 1050);
    ok(spring.season && spring.season.ss === 0 && spring.season.snow < 0.15, "the year starts in early spring, with little snow left");
    ok(summer.season.warm < 0.05 && summer.season.snow < 0.01, "high summer has neither autumn colour nor snow");
    ok(autumn.season.warm > 0.8 && autumn.tint[0] > autumn.tint[2], "autumn is at its height two thirds through, with a warm tint");
    ok(winter.season.snow > 0.8 && winter.tint[2] > winter.tint[0], "winter is snowy and cool");
    ok(at(ss, 720).bkey === at(ss, 730).bkey && at(ss, 720).bkey !== at(ss, 900).bkey, "the season changes the picture's key a twelfth of a year at a time");
    ok(at({ ...dn, ...ss }, 540).tint[2] < 0.75 && at({ ...dn, ...ss }, 1050).on, "the day and the season combine");

    run("S.pop = 0"); const k0 = at({}, 0).bkey; run("S.pop = 150"); const k1 = at({}, 0).bkey; run("S.pop = 150.4"); const k2 = at({}, 0).bkey; run("S.pop = 1500"); const k3 = at({}, 0).bkey;
    ok(k0 !== k1 && k1 === k2 && k1 !== k3, "town size is in the key in steps, so cottages repaint the map only when a town has grown a step");
    run("S.pop = 30"); const k4 = at({}, 0).bkey; ok(k4 === k3, "a town that shrinks (settlers die faster than they are born) keeps its cottages: the key, and so the picture, does not flap across a step");
    run("S.pop = 400000"); const k5 = at({}, 0).bkey; run("S.pop = 9000000"); ok(k5 !== k4 && at({}, 0).bkey === k5, "and a huge town stops at a reach of 16, so a late game does not keep repainting the map as it grows");
    ok(run("qRadius(13)") === 14 && run("qRadius(40)") === 16, "reach goes in steps of two tiles from 12, and no further than 16");
    ok(at({ village: false }, 0).bkey === "fixed", "and is left out when cottages are switched off");
    ok(JSON.parse(run(`JSON.stringify(WORLD.settlements().map(s => s.pid + ":" + s.r))`)).length >= 1 && run("qRadius(1.2)") === 1 && run("qRadius(1.3)") === 1.5 && run("qRadius(8.4)") === 8, "town radius is quantised to half a tile, then a whole one");

    // what the player has saved: a choice no longer on offer falls back
    run(`SETTINGS.render.renderer = "painted"`);
    run(`SETTINGS.render.options.painted = { daynight: true, seasons: "fast", shadows: false }`);
    const o = JSON.parse(run(`JSON.stringify(optsOf(RENDERERS.painted))`));
    ok(o.daynight === "off" && o.seasons === "fast" && o.shadows === false && o.relief === true && o.village === true, "an old checkbox value for a list option, or an option that is new, takes its default");

    // the once-a-second check
    run(`SETTINGS.render.options.painted = { daynight: "normal" }; ATMOK = ""; var __dm = 0; drawMap = () => { __dm++; }`);
    run("S.time = 0"); run("atmoTick()"); run("atmoTick()");
    ok(run("__dm") === 1, "atmoTick redraws once, then not again while nothing has moved");
    run("S.time = 120"); run("atmoTick()"); ok(run("__dm") === 2, "and again when the light has moved");
    run(`SETTINGS.render.options.painted = {}; ATMOK = ""; __dm = 0`); run("atmoTick()"); run("S.time = 400"); run("atmoTick()");
    ok(run("__dm") === 1, "with day, night and seasons off, time passing never redraws the map");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
