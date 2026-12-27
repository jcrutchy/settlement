// Stats history and the war records for stats.html: the extra columns, how an old history is kept when columns are added, and the war cards.
const path = require("path"), fs = require("fs"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "war.js", "history.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed");
    A.run(`globalThis.S = __S; globalThis.__ls = {}; globalThis.localStorage = { getItem: k => (k in __ls ? __ls[k] : null), setItem: (k, v) => { __ls[k] = String(v); (globalThis.__w = globalThis.__w || []).push(k); }, removeItem: k => { delete __ls[k]; } };`);
    A.run(`sampleHist(true)`);
    const H1 = JSON.parse(A.run(`JSON.stringify(readHist())`)), n = A.run(`HWAR.length`), ix = k => H1.keys.indexOf(k) + 1;
    ok(H1.keys.slice(-n).join() === A.run(`HWAR.join()`) && H1.tiers[0][0].length === H1.keys.length + 1, "every sample carries the army and war columns, matching the keys");
    ok(A.run(`__ls[WKEY]`) === undefined, "no war record is kept while there has been no war");

    // an old history (before these columns) is kept, padded with zeros
    const old = JSON.parse(JSON.stringify(H1)); old.keys = old.keys.slice(0, -n); old.sig = old.keys.join(); old.tiers = old.tiers.map(T => T.map(r => r.slice(0, old.keys.length + 1)));
    A.run(`delete __ls[HKEY0]; __ls[HKEY] = ${JSON.stringify(JSON.stringify(old))}; H = null; ensureHist()`); // (the old single-key format: all three tiers in one key)
    ok(A.run(`H.keys.length`) === H1.keys.length && A.run(`H.tiers[0].length`) === 1 && A.run(`H.tiers[0][0].length`) === H1.keys.length + 1 && A.run(`H.tiers[0][0].slice(-${n}).every(x => x === 0)`), "an older history keeps its rows when columns are added at the end");
    A.run(`H.seed = 1; H = null; __ls[HKEY] = JSON.stringify(Object.assign(JSON.parse(__ls[HKEY]), { seed: -5 })); ensureHist()`);
    ok(A.run(`H.tiers[0].length`) === 0, "a history of another game is still dropped");

    // two keys: the recent tier at every sample, the slow tiers only when one of them has a new row
    A.run(`H = null; __ls = {}; __w = []; ensureHist(); sampleHist(true)`);
    ok(A.run(`__w.join()`) === "settlement_history_v1_recent,settlement_history_v1", "a new history, or a forced write, writes both keys");
    ok(JSON.parse(A.run(`__ls[HKEY]`)).tiers[0].length === 0 && JSON.parse(A.run(`__ls[HKEY0]`)).rows.length === 1, "the slow key holds no recent rows; the recent key holds them");
    A.run(`__w = []; sampleHist(true); __w = []; lastSample = 0; sampleHist()`);
    ok(A.run(`__w.join()`) === "settlement_history_v1_recent", "an ordinary sample writes only the recent key");
    A.run(`__w = []; for (let i = 0; i < 29; i++) { lastSample = 0; sampleHist(); }`);
    ok(A.run(`__w.filter(k => k === HKEY).length`) === 1, "the slow key is rewritten when a slow tier gets a row (once in 30 samples)");
    ok(JSON.parse(A.run(`JSON.stringify(readHist())`)).tiers[1].length === 1 && JSON.parse(A.run(`JSON.stringify(readHist())`)).tiers[0].length > 20, "reading puts the two keys back together");
    A.run(`H = null; __ls = {}; ensureHist()`);

    // a war: soldiers, strength, front and totals are sampled, and the records are written
    A.run(`addRival(__S); __S.tech.militia_drill = true; checkUnlocks(__S, true); Object.keys(__S.res).forEach(r => __S.res[r] = 1e6); __S.bld.barracks = 10; __S.pools = { soldiers: { n: 30, q: [], trips: [] } }; declareWar(__S, 1);
        const w = warOf(__S, 1); w.contact = true; w.A = 30; w.D = 10; w.p = 0.5; w.fallen = 4; w.killed = 7; w.taken = 2; w.lost = 1; for (let i = 0; i < 5; i++) warSeries(__S, w, 30); warNote(__S, w, "took", 3, 4); sampleHist(true)`);
    const H2 = JSON.parse(A.run(`JSON.stringify(readHist())`)), row = H2.tiers[0][H2.tiers[0].length - 1], g = k => row[H2.keys.indexOf(k) + 1];
    ok(g("army:soldiers") === 30 && g("war:mine") === 30 && g("war:their") === 10 && g("war:front") === 0.5 && g("war:fallen") === 4 && g("war:killed") === 7 && g("war:taken") === 2 && g("war:lost") === 1, "a sample holds soldiers, both strengths, the front and the totals");
    const WR = JSON.parse(A.run(`__ls[WKEY]`));
    ok(WR.cur.length === 1 && WR.cur[0].name === A.run(`__S.rivals[0].name`) && WR.cur[0].series.length === 5 && WR.cur[0].ev.length === 1, "the current war and its series are written for the stats page");
    A.run(`makePeace(__S, 1); sampleHist(true)`);
    const WR2 = JSON.parse(A.run(`__ls[WKEY]`));
    ok(WR2.cur.length === 0 && WR2.log.length === 1 && WR2.log[0].series.length === 5, "after peace the war moves to the finished ones");

    // stats.js: the war cards (fake elements, no page)
    const src = fs.readFileSync(path.join(root, "stats.js"), "utf8").replace(/\ninit\(\);\s*$/, "\n");
    const el = () => ({ append() {}, setAttribute() {}, getContext() { return null; } });
    const run = (WAR, body) => new Function("document", "window", "localStorage", "WAR", src + "\nW = WAR; " + body)({ createElement: el }, { devicePixelRatio: 1 }, { getItem: () => null }, WAR);
    ok(run(null, "return hm(3725);") === "1h02", "war times are shown as hours and minutes");
    ok(run(WR2, "return warCards().length;") === 2, "a finished war gets two cards: the front and the forces");
    ok(run(null, "return warCards().length;") === 0, "no records, no war cards");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
