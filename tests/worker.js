// worker.js driven as the page drives it (in a plain context with stand-ins for the worker's globals), and the merge that takes its states in.
const fs = require("fs"), path = require("path"), vm = require("vm"), root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8"), M = JSON.parse(read("modules.json"));
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const sent = [], blobs = new Map(); let n = 0, timer = null;
const ctx = vm.createContext({ console, setInterval: fn => (timer = fn, 1), clearInterval() {}, TextEncoder, TextDecoder,
    postMessage: m => sent.push(JSON.parse(JSON.stringify(m))), Blob: class { constructor(p) { this.src = p.join(""); } },
    URL: { createObjectURL: b => { blobs.set("b" + ++n, b.src); return "b" + n; }, revokeObjectURL() {} },
    importScripts: u => vm.runInContext(blobs.get(u), ctx) });
vm.runInContext("var window = undefined;", ctx);
vm.runInContext(read("worker.js"), ctx);
const post = m => ctx.onmessage({ data: JSON.parse(JSON.stringify(m)) }), last = () => sent[sent.length - 1], errors = () => sent.filter(m => m.t === "error");

post({ t: "init", files: M.engine.map(f => [f, read(f)]), data: JSON.parse(JSON.stringify(read("gamedata.json"))) });
ok(last() && last().t === "ready", "the engine modules load without a page" + (errors()[0] ? ": " + errors()[0].msg : ""));
const S = vm.runInContext(`JSON.stringify(startNew(303, null, {}))`, ctx);
post({ t: "load", S: JSON.parse(S), epoch: 1 });
ok(last().t === "state" && last().epoch === 1 && last().full, "a loaded game comes back whole");
const wood = last().S.res.wood;
post({ t: "cmd", name: "gather", args: ["wood"] });
ok(last().S.res.wood > wood && last().cmd === "gather", "a command is run and answered with the new state");
post({ t: "cmd", name: "constructor", args: [] });
ok(errors().length === 1, "an unknown command is reported");
ok(typeof timer === "function", "the worker keeps its own clock");
post({ t: "log", msg: "hello from the page" });
ok(last().S.logs[0].endsWith("hello from the page"), "the page can write to the log");

// the merge (link.js): same objects, new values
const link = read("link.js"), code = link.slice(link.indexOf("function mergeInto"), link.indexOf("function adoptState"));
const mergeInto = vm.runInNewContext(code + "; mergeInto");
const to = { a: 1, own: { "1,1": { b: null }, "2,2": { b: "hut" } }, logs: ["x", "y"], gone: 1 }, own = to.own, tile = to.own["1,1"];
ok(mergeInto(to, { a: 2, own: { "1,1": { b: "farm" } }, logs: ["z"] }) === true && to.own === own && to.own["1,1"] === tile, "nested objects are kept");
ok(JSON.stringify(to) === '{"a":2,"own":{"1,1":{"b":"farm"}},"logs":["z"]}', "values, removals and shorter lists are taken in");
ok(mergeInto(to, JSON.parse(JSON.stringify(to))) === false, "an identical copy is reported as unchanged");
console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
