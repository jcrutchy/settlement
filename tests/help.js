// Context help (help.js): every page is built from gamedata.json. Checks that every item of every kind has a page, that the prerequisite tree and the
// "leads to" lists come out of the data (both directions), that the optional "help" and "see" fields work, that live state shows, and that text is escaped.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "help.js", "listfilter.js"], { ui: false });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
    const A = await make(root); await A.newGame(5, "relaxed");
    const J = s => JSON.parse(A.run(`JSON.stringify(${s})`));
    const n = J("helpAll().length"), bad = J("helpAll().filter(([k]) => { try { const m = helpModel(k, null); return !m || !m.name || !m.label; } catch (e) { return true; } }).map(([k]) => k)");
    ok(n > 300 && bad.length === 0, `every one of the ${n} items in the data has a help page (${bad.length} failed${bad.length ? ": " + bad.slice(0, 5) : ""})`);
    const badS = J("helpAll().filter(([k]) => { try { return !helpModel(k, __S); } catch (e) { return true; } }).map(([k]) => k)");
    ok(badS.length === 0, "and every page also builds against a live game state");
    // prerequisite tree: bronze_tools -> bronze_working -> prospecting -> masonry
    const flat = `(function f(l) { return l.flatMap(t => t.kids ? f(t.kids) : [t.key].concat(f(t.needs || []))); })`;
    const chain = J(`${flat}(helpModel("tech:bronze_tools", null).needs)`);
    ok(["tech:bronze_working", "tech:prospecting", "tech:masonry"].every(k => chain.includes(k)), `a tech's page shows its whole prerequisite chain (${chain.join(" > ")})`);
    // leads to: the reverse of requires, for every kind of requirement
    const lead = (k, label) => J(`(helpModel("${k}", null).leads.find(g => g.label === "${label}") || { keys: [] }).keys`);
    ok(lead("tech:bronze_working", "Unlocks technologies").includes("tech:bronze_tools"), "a tech lists the technologies it unlocks");
    ok(lead("bld:farm", "Workplace for").includes("job:farmer") && lead("bld:farm", "Unlocks jobs").includes("job:farmer"), "a building lists the jobs that work in it and the jobs it unlocks");
    ok(lead("dep:sandpit", "Worked by").includes("job:sand_digger"), "a deposit lists the jobs that work it");
    ok(lead("res:iron", "Produced by").length > 0 && lead("res:iron", "Needed to build").length > 0 && lead("res:iron", "Found in").includes("dep:ironvein"), "a resource lists what makes it, where it is found and what needs it");
    // every "requires" edge appears in both directions
    const missing = J(`helpAll().flatMap(([k, x]) => helpRefs(x.requires).filter(r => !helpModel(r, null).leads.some(g => g.keys.includes(k))).map(r => r + " -> " + k))`);
    ok(missing.length === 0, `every prerequisite edge in the data shows up on both pages (${missing.length} missing${missing.length ? ": " + missing.slice(0, 4) : ""})`);
    // optional fields
    A.run(`helpFind("tech:masonry").help = "LONG TEXT"; helpFind("tech:masonry").see = ["bld:farm", "bld:nope"]`);
    const m = J(`helpModel("tech:masonry", null)`);
    ok(m.text === "LONG TEXT" && m.see.length === 1 && m.see[0] === "bld:farm", "a help field replaces the short description and a see list keeps only real keys");
    A.run(`delete helpFind("tech:masonry").help; delete helpFind("tech:masonry").see`);
    ok(J(`helpModel("tech:masonry", null).text`) === J(`helpFind("tech:masonry").desc || ""`), "without one, the description is used");
    // live state
    A.run(`__S.tech.masonry = true`);
    ok(J(`helpModel("tech:masonry", __S).status`) === "Researched" && J(`helpModel("tech:prospecting", __S).needs[0].met`) === true, "state shows: researched, and a met prerequisite is ticked");
    ok(J(`helpModel("tech:masonry", null).status`) === "", "no state, no status line");
    // text is escaped and unknown keys are harmless
    A.run(`globalThis.esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); helpFind("bld:farm").name = "<img src=x onerror=1>"; helpFind("bld:farm").desc = "<b>hi</b>"`);
    const html = A.run(`helpHTML(helpModel("bld:farm", __S)) + helpHTML(helpModel("job:farmer", __S))`);
    ok(!html.includes("<img") && !html.includes("<b>hi") && html.includes("&lt;img"), "names and descriptions are escaped in the page");
    const wood = A.run(`helpHTML(helpModel("res:wood", __S))`);
    ok(/>[^<]*Woodcutter[^<]*</.test(wood) && !/class="pedia-link"[^>]*>\d+</.test(wood), "links in the lists show names, not list positions");
    ok(A.run(`helpHTML(helpModel("bld:hut", __S))`).includes("+2 housing"), "a building's effects read in words");
    ok(J(`helpModel("nope:x", null)`) === null && J(`helpModel("bld:nope", null)`) === null, "an unknown key gives no page");
    // list filters: the matching rule, on stand-in rows
    const row = (text, disabled) => ({ querySelector: s => s === ".row-info" ? { textContent: text } : s === "button[data-act]" ? { disabled } : null, textContent: text });
    A.run(`globalThis.__row = ${row.toString()}`); // the same stand-in, built inside the game's world
    const show = (text, disabled, q, now) => A.run(`listFilterShow(__row(${JSON.stringify(text)}, ${disabled}), { q: ${JSON.stringify(q)}, now: ${now} })`);
    ok(show("Timber Hut +2 housing", false, "", false) && show("Timber Hut +2 housing", false, "HUT", false), "an empty filter shows everything; matching ignores case");
    ok(show("Timber Hut +2 housing", false, "hut housing", false) && !show("Timber Hut +2 housing", false, "hut farm", false), "every word must match, in any order");
    ok(!show("Timber Hut", true, "", true) && show("Timber Hut", false, "", true) && show("Timber Hut", true, "", false), "\"Available now\" hides rows whose button is disabled");
    ok(A.run(`filterBar("x", true)`).includes('data-filter-for="x"') && !A.run(`filterBar("x", false)`).includes("data-filter-now"), "the filter bar markup has the Available now box only when asked");
    console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.stack || e); process.exit(2); });
