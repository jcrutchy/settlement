// The page's script list, read from modules.json so a test never goes stale when a file is added or split. pageFiles(root) is everything up to and
// including save.js (what the page-layer tests load); allFiles(root) is the whole core list.
const fs = require("fs"), path = require("path");
const allFiles = root => JSON.parse(fs.readFileSync(path.join(root, "modules.json"), "utf8")).core;
const pageFiles = root => { const f = allFiles(root); return f.slice(0, f.indexOf("save.js") + 1); };
module.exports = { allFiles, pageFiles };
