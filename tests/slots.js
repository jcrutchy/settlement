// Policy slots (culture opens more than one policy per group), the minEra gate on unlocks, and the era-gated needs tiers and events.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(5, "relaxed");
    const fill = () => A.run(`G.resources.forEach(r => __S.res[r.id] = capOf(__S, r.id))`); // policies cost knowledge; top it up before each adoption
    // two policies of one group (economy: free_trade rank 2, guild_charters rank 1, self_reliance rank 3)
    A.run(`['free_trade', 'guild_charters', 'self_reliance'].forEach(id => __S.unlocked['pol:' + id] = true); __S.gauge.culture = 0`);
    ok(A.run("groupSlots(__S, 'economy')") === 1, "a group has one slot at culture 0");
    fill(); A.run("adopt(__S, 'guild_charters')");
    fill(); A.run("adopt(__S, 'free_trade')");
    ok(A.run("!__S.pol.guild_charters && !!__S.pol.free_trade"), "with one slot a new policy replaces the old one, as before");
    A.run("__S.gauge.culture = 0.45");
    ok(A.run("groupSlots(__S, 'economy')") === 2 && A.run("groupSlots(__S, 'labour')") === 2, "culture past the first threshold opens a second slot in every group");
    fill(); A.run("adopt(__S, 'guild_charters')");
    ok(A.run("!!__S.pol.free_trade && !!__S.pol.guild_charters && replaceTarget(__S, 'economy') !== null"), "two policies of one group can be held, and the group is then full");
    fill(); A.run("adopt(__S, 'self_reliance')");
    ok(A.run("!!__S.pol.self_reliance && !!__S.pol.free_trade && !__S.pol.guild_charters"), "a full group gives up its lowest-ranked policy (guild charters, rank 1)");
    A.run("__S.gauge.culture = 0.7");
    ok(A.run("groupSlots(__S, 'economy')") === 3, "a second threshold opens a third slot");
    A.run("__S.gauge.culture = 0.1");
    ok(A.run("!!__S.pol.self_reliance && !!__S.pol.free_trade"), "culture falling again does not revoke what is held");
    ok(A.run("groupFull(__S, 'economy')") && A.run("(() => { const n = Object.keys(__S.pol).length; G.resources.forEach(r => __S.res[r.id] = capOf(__S, r.id)); adopt(__S, 'guild_charters'); return Object.keys(__S.pol).length <= n && !!__S.pol.guild_charters && !__S.pol.free_trade; })()"), "with fewer slots than held, adopting still leaves the group within its slots");
    // automation fills a group that has a free slot and never replaces
    A.run("__S.pol = {}; __S.gauge.culture = 0.5; __S.auto = Object.assign(__S.auto || {}, { policy: true })");
    fill(); A.run("autoPolicy(__S, flows(__S, 1).R, {})"); fill(); A.run("autoPolicy(__S, flows(__S, 1).R, {})");
    ok(A.run("groupPols(__S, 'economy').length") === 2, "automation fills both slots of a group, best rank first");
    fill(); A.run("autoPolicy(__S, flows(__S, 1).R, {})");
    ok(A.run("groupPols(__S, 'economy').length") === 2, "and stops there: it never replaces a held policy");
    // minEra gate
    await A.newGame(5, "relaxed");
    const q = id => `G.pop.tiers.find(t => t.id === '${id}')`;
    ok(A.run(`${q("roofing")}.minEra === 2 && ${q("bookshelf")}.minEra === 4`), "the new needs carry a minEra");
    A.run("__S.res.tiles = 50; __S.res.books = 20; __S.res.paper = 50; __S.era = 0; checkUnlocks(__S, true)");
    ok(A.run("!__S.unlocked['tier:roofing'] && !__S.unlocked['tier:letters'] && !__S.unlocked['tier:bookshelf']"), "a need does not unlock before its era, even with the goods in hand");
    A.run("__S.pop = 300; updateEra(__S)");
    ok(A.run("__S.era === 2 && !!__S.unlocked['tier:roofing'] && !!__S.unlocked['tier:letters'] && !__S.unlocked['tier:bookshelf']"), "reaching the Town era unlocks the Town needs at once and no later ones");
    // events fade
    A.run("__S.era = 2; __S.evCool = {}");
    ok(A.run("(() => { const e = G.events.find(x => x.id === 'plague'); return (__S.era || 0) > e.maxEra; })()"), "an early event has a maxEra and so stops in later eras");
    console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);
})();
