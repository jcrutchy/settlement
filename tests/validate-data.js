// node tests/validate-data.js   Runs the data validator (validate.js, normally used by validate.html) on gamedata.json and lists what it finds.
const fs = require("fs"), path = require("path"), vm = require("vm"), root = path.join(__dirname, "..");
const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(root, "validate.js"), "utf8"), ctx, { filename: "validate.js" });
const out = ctx.window.validateGameData(JSON.parse(fs.readFileSync(path.join(root, "gamedata.json"), "utf8")));
const errs = out.filter(o => o.level === "error"), warns = out.filter(o => o.level === "warn");
out.filter(o => o.level !== "info" || process.argv.includes("-v")).forEach(o => console.log(o.level.toUpperCase().padEnd(5), o.where + ":", o.msg));
console.log(out.filter(o => o.level === "info").map(o => o.msg).join(" "), `${errs.length} errors, ${warns.length} warnings`);
process.exit(errs.length ? 1 : 0);
