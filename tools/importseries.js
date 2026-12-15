#!/usr/bin/env node
// Makes a reference trend (year,value) for a pack from a World Bank indicator download (the CSV in the zip from data.worldbank.org's "Download CSV": API_<code>_DS2_en_csv_v2_<n>.csv).
//   node tools/importseries.js <World Bank csv> <country or aggregate code, e.g. WLD, AUS, CHN> <output csv> [--rebase YEAR] [--from YEAR] [--to YEAR]
//   --rebase YEAR   divide by the value in that year and times 100, for a level series (GDP in constant dollars) that a pack wants as an index
//   --from, --to    keep only those years
// The output starts with comment lines saying where the numbers came from (indicator, code, the file's "Last Updated Date" and what was done to them), which a pack's reader skips.
// The same two-column form works for series from anywhere else (ABS, RBA, IMF...): "year,value" lines, # for comments.
const fs = require("fs"), path = require("path"), argv = process.argv.slice(2), pos = argv.filter((a, i) => !a.startsWith("--") && !(i && /^--(rebase|from|to)$/.test(argv[i - 1])));
const opt = n => { const i = argv.indexOf("--" + n); return i >= 0 ? +argv[i + 1] : null; };
if (pos.length < 3) { console.log(fs.readFileSync(__filename, "utf8").split("\n").filter(l => l.startsWith("//")).map(l => l.slice(3)).join("\n")); process.exit(1); }
const split = line => { const out = []; let cur = "", q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
const lines = fs.readFileSync(pos[0], "utf8").replace(/^\uFEFF/, "").split(/\r?\n/), hi = lines.findIndex(l => /^"?Country Name"?,/.test(l));
if (hi < 0) { console.error("This does not look like a World Bank indicator CSV (no 'Country Name' header line)."); process.exit(1); }
const head = split(lines[hi]), meta = {}; lines.slice(0, hi).forEach(l => { const c = split(l); if (c[0]) meta[c[0]] = c[1]; });
const row = lines.slice(hi + 1).map(split).find(c => c[1] === pos[1].toUpperCase());
if (!row) { console.error(`No row for code ${pos[1]} in ${pos[0]}.`); process.exit(1); }
let pts = head.map((h, i) => [+h, row[i] === "" ? NaN : +row[i]]).filter(p => Number.isInteger(p[0]) && p[0] > 1000 && Number.isFinite(p[1]));
const from = opt("from"), to = opt("to"), base = opt("rebase"); if (from !== null) pts = pts.filter(p => p[0] >= from); if (to !== null) pts = pts.filter(p => p[0] <= to);
if (base !== null) { const b = pts.find(p => p[0] === base); if (!b || !b[1]) { console.error(`No usable value in ${base} to rebase on.`); process.exit(1); } pts = pts.map(p => [p[0], p[1] / b[1] * 100]); }
if (!pts.length) { console.error("No values left."); process.exit(1); }
const out = [`# Source: World Bank, World Development Indicators. ${row[2]} (${row[3]}), ${row[0]} (${row[1]}).`, `# File: ${path.basename(pos[0])}${meta["Last Updated Date"] ? ", last updated " + meta["Last Updated Date"] : ""}. Licence: CC BY 4.0 (check the download page).`,
    `# Made with tools/importseries.js${base !== null ? `: divided by the ${base} value and times 100 (index, ${base} = 100)` : ""}${from !== null || to !== null ? `; years ${from ?? "first"} to ${to ?? "last"}` : ""}.`, "year,value", ...pts.map(p => `${p[0]},${+p[1].toPrecision(7)}`)];
fs.writeFileSync(pos[2], out.join("\n") + "\n"); console.log(`wrote ${pos[2]}: ${pts.length} years, ${pts[0][0]} to ${pts[pts.length - 1][0]}`);
