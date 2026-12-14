"use strict";
// Packs: mods described by a manifest (mods/<id>/mod.json). No DOM and no file access here: the host (the page loader, or a Node script) reads the files and hands
// their text to Settlement.addMod(manifest, files); this module checks them, keeps what they carry, and answers questions about it. See "Modules and mods" in README.md.
//
// mod.json (api 1):
//   id, name, description, version
//   api          1
//   data         { "mode": "replace" | "extend", "files": ["data.json", ...] }   replace: the pack's files become the game's rules (later files override earlier ones, top-level key by key);
//                extend: they are merged into gamedata.json (lists of things with an "id" merge by id, objects merge key by key, anything else is replaced; "$remove": { "buildings": ["id"] } deletes)
//   scripts      ["macro.js"]        run after the core modules, in the one shared global scope
//   styles       ["macro.css"]       added to the page
//   features     { "panel.war": false, "hide": ["#map"] }    "panel.<id>": false takes a panel off the page; "hide" is a list of CSS selectors to hide
//   time         { "start": 1960, "secondsPerYear": 30 }     maps game seconds to a calendar date
//   params       { "alpha": { "value": 0.3, "min": 0.1, "max": 0.6, "help": "..." } }   numbers a script reads (and a calibration run may change) with Settlement.param("<id>", "alpha")
//   reference    [ { "id": "gdp", "file": "ref/gdp.csv", "name": "...", "unit": "...", "source": "...", "placeholder": true } ]   static reference trends: .csv (year,value) or .json ([[year, value], ...] or { points })
//   charts       [ { "key": "gdp", "title": "World GDP", "ref": "gdp_index", "log": true } ]   what the Indicators panel draws: the series a script records with Settlement.observe(S, key, value), against a reference trend
//   scenario     "scenario.json"     { "events": [ { "id", "name", "year", "duration", "effects": { "key": number }, "profile": "step" | "decay" | "ramp" } ] }: dated events a script reads with Settlement.shockAt(year, key)
(() => {
    const packs = [], PARAMS = {}; // PARAMS: values set from outside (a calibration run), by "<pack>.<name>"
    const isObj = v => !!v && typeof v === "object" && !Array.isArray(v), clone = v => JSON.parse(JSON.stringify(v));

    function mergeData(base, patch) { // extend mode: the patch laid over the base
        const out = clone(base);
        const rm = patch.$remove || {};
        for (const k in rm) if (Array.isArray(out[k])) out[k] = out[k].filter(x => !rm[k].includes(x && x.id));
        for (const k in patch) {
            if (k === "$remove") continue;
            const p = patch[k], b = out[k];
            if (Array.isArray(p) && Array.isArray(b) && p.every(x => isObj(x) && x.id !== undefined)) {
                p.forEach(item => { const i = b.findIndex(x => isObj(x) && x.id === item.id); if (i < 0) b.push(clone(item)); else if (item.$replace) { const c = clone(item); delete c.$replace; b[i] = c; } else b[i] = mergeData(b[i], item); });
            } else if (isObj(p) && isObj(b)) out[k] = mergeData(b, p);
            else out[k] = clone(p);
        }
        return out;
    }

    function parseSeries(text, file) { // a reference trend: CSV lines "year,value" (a header line and # comments are fine) or JSON
        let pts;
        if (/\.json$/i.test(file || "")) { const j = JSON.parse(text); pts = Array.isArray(j) ? j : j.points; }
        else pts = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#")).map(l => l.split(/[,;\t]/).map(Number)).filter(r => r.length >= 2 && Number.isFinite(r[0]) && Number.isFinite(r[1]));
        if (!Array.isArray(pts)) throw new Error("no points");
        pts = pts.map(p => [+p[0], +p[1]]); if (pts.some(p => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) throw new Error("a point is not a number");
        return pts.sort((a, b) => a[0] - b[0]);
    }

    function check(m) { // the manifest's problems, as a list of text
        const e = [], num = v => typeof v === "number" && isFinite(v);
        if (!isObj(m)) return ["the manifest is not an object"];
        if (m.api !== 1) e.push(`api must be 1 (this game reads api 1), not ${JSON.stringify(m.api)}`);
        if (typeof m.id !== "string" || !/^[a-z0-9_-]+$/.test(m.id)) e.push("id must be lower-case letters, digits, - or _");
        else if (packs.some(p => p.id === m.id)) e.push(`a pack with id "${m.id}" is already loaded`);
        if (m.data !== undefined) {
            if (!isObj(m.data) || !["replace", "extend"].includes(m.data.mode)) e.push('data.mode must be "replace" or "extend"');
            if (!isObj(m.data) || !Array.isArray(m.data.files) || !m.data.files.length || m.data.files.some(f => typeof f !== "string")) e.push("data.files must be a list of file names");
        }
        ["scripts", "styles"].forEach(k => { if (m[k] !== undefined && (!Array.isArray(m[k]) || m[k].some(f => typeof f !== "string"))) e.push(`${k} must be a list of file names`); });
        if (m.time !== undefined && (!isObj(m.time) || !num(m.time.start) || !num(m.time.secondsPerYear) || m.time.secondsPerYear <= 0)) e.push("time needs a number start and a positive secondsPerYear");
        if (m.features !== undefined) {
            if (!isObj(m.features)) e.push("features must be an object");
            else for (const k in m.features) {
                if (k === "hide") { if (!Array.isArray(m.features.hide) || m.features.hide.some(s => typeof s !== "string" || /[{};@]|url\(|expression/i.test(s))) e.push("features.hide must be a list of plain CSS selectors"); }
                else if (typeof m.features[k] !== "boolean") e.push(`features.${k} must be true or false`);
            }
        }
        if (m.params !== undefined) {
            if (!isObj(m.params)) e.push("params must be an object");
            else for (const k in m.params) { const p = m.params[k]; if (!isObj(p) || !num(p.value) || (p.min !== undefined && !num(p.min)) || (p.max !== undefined && !num(p.max)) || (num(p.min) && p.value < p.min) || (num(p.max) && p.value > p.max)) e.push(`params.${k} needs a number value inside its min and max`); }
        }
        if (m.reference !== undefined) {
            if (!Array.isArray(m.reference)) e.push("reference must be a list");
            else m.reference.forEach((r, i) => { if (!isObj(r) || typeof r.id !== "string" || typeof r.file !== "string") e.push(`reference[${i}] needs an id and a file`); });
        }
        if (m.scenario !== undefined && typeof m.scenario !== "string") e.push("scenario must be a file name");
        if (m.charts !== undefined) {
            if (!Array.isArray(m.charts)) e.push("charts must be a list");
            else m.charts.forEach((c, i) => { if (!isObj(c) || typeof c.key !== "string") e.push(`charts[${i}] needs a key (the name the script observes under)`); });
        }
        return e;
    }

    const files = m => ({ // the files a manifest names, for a host to fetch (paths relative to the manifest)
        data: (m.data && m.data.files) || [], scripts: m.scripts || [], styles: m.styles || [], reference: (m.reference || []).map(r => r.file), scenario: m.scenario ? [m.scenario] : []
    });

    function addMod(manifest, got) { // got: { data: [text], styles: [text], reference: { file: text }, scenario: text }; returns { ok, errors }
        const errors = check(manifest);
        if (errors.length) return { ok: false, errors };
        const pack = { id: manifest.id, manifest, data: [], styles: got.styles || [], series: {}, events: [], mode: manifest.data ? manifest.data.mode : null };
        try {
            pack.data = (got.data || []).map((t, i) => { const j = JSON.parse(t); if (!isObj(j)) throw new Error(`${manifest.data.files[i]} is not an object`); return j; });
            (manifest.reference || []).forEach(r => { const pts = parseSeries((got.reference || {})[r.file], r.file); pack.series[r.id] = { id: r.id, name: r.name || r.id, unit: r.unit || "", source: r.source || "", placeholder: !!r.placeholder, points: pts }; });
            if (manifest.scenario) { const sc = JSON.parse(got.scenario); pack.events = (sc.events || []).map((ev, i) => { if (!isObj(ev) || !Number.isFinite(ev.year) || !isObj(ev.effects)) throw new Error(`scenario event ${i} needs a year and effects`); return { id: ev.id || "ev" + i, name: ev.name || ev.id || "event " + i, year: ev.year, duration: Number.isFinite(ev.duration) && ev.duration > 0 ? ev.duration : 1, effects: ev.effects, profile: ev.profile || "step" }; }); }
        } catch (e) { return { ok: false, errors: [e.message] }; }
        packs.push(pack);
        return { ok: true, errors: [] };
    }

    function modData(text) { // the rules text the game starts from: gamedata.json with every pack's data applied (the same text back when no pack carries data)
        if (!packs.some(p => p.mode)) return text;
        let g = JSON.parse(text);
        packs.forEach(p => {
            if (p.mode === "replace") { g = {}; p.data.forEach(d => { for (const k in d) g[k] = clone(d[k]); }); }
            else if (p.mode === "extend") p.data.forEach(d => { g = mergeData(g, d); });
        });
        return JSON.stringify(g);
    }

    const S0 = Settlement;
    S0.packs = packs;
    S0.mergeData = mergeData; S0.checkPack = check; S0.packFiles = files; S0.addMod = addMod; S0.modData = modData; S0.parseSeries = parseSeries;
    S0.modOf = id => packs.find(p => p.id === id) || null;
    S0.activeIds = () => packs.map(p => p.id);
    S0.packCheck = S => { const a = JSON.stringify(S.packs || []), b = JSON.stringify(S0.activeIds()); return a === b ? null : (S.packs && S.packs.length ? `it was saved with the mods ${S.packs.join(", ")}` : "it was saved without mods") + (S0.activeIds().length ? `, and this page runs ${S0.activeIds().join(", ")}` : ", and this page runs none"); };

    S0.feature = (name, dflt = true) => { let v = dflt; packs.forEach(p => { const f = p.manifest.features; if (f && typeof f[name] === "boolean") v = f[name]; }); return v; };
    S0.hideCss = () => packs.flatMap(p => (p.manifest.features && p.manifest.features.hide) || []).map(s => `${s} { display: none !important; }`).join("\n");
    S0.styleTexts = () => [...packs.flatMap(p => p.styles), S0.hideCss()].filter(Boolean);

    // parameters: the manifest's value unless one was set from outside (a calibration run)
    S0.param = (id, name) => { const p = S0.modOf(id), d = p && p.manifest.params && p.manifest.params[name]; if (!d) return undefined; const o = PARAMS[id + "." + name]; return o !== undefined ? o : d.value; };
    S0.paramList = id => { const p = S0.modOf(id), ps = (p && p.manifest.params) || {}; return Object.keys(ps).map(k => ({ name: k, value: S0.param(id, k), min: ps[k].min, max: ps[k].max, help: ps[k].help || "" })); };
    S0.setParams = (id, o) => { for (const k in o) { const p = S0.modOf(id), d = p && p.manifest.params && p.manifest.params[k]; if (!d || !Number.isFinite(o[k])) continue; PARAMS[id + "." + k] = Math.max(d.min ?? -Infinity, Math.min(d.max ?? Infinity, o[k])); } };
    S0.resetParams = id => { for (const k in PARAMS) if (!id || k.startsWith(id + ".")) delete PARAMS[k]; };

    // the calendar: game seconds to a date, by the last pack that declares a time
    S0.timeCfg = () => { let t = null; packs.forEach(p => { if (p.manifest.time) t = p.manifest.time; }); return t; };
    S0.year = S => { const t = S0.timeCfg(); return t ? t.start + (S.time || 0) / t.secondsPerYear : null; };
    S0.seconds = years => { const t = S0.timeCfg(); return t ? years * t.secondsPerYear : null; };

    // reference trends
    S0.reference = id => { for (const p of packs) if (p.series[id]) return p.series[id]; return null; };
    S0.charts = () => packs.flatMap(p => p.manifest.charts || []);
    S0.referenceIds = () => packs.flatMap(p => Object.keys(p.series));
    S0.refAt = (id, year) => { const r = S0.reference(id); if (!r || !r.points.length) return undefined; const a = r.points; if (year < a[0][0] || year > a[a.length - 1][0]) return undefined; let i = 0; while (i < a.length - 2 && a[i + 1][0] < year) i++; const [x0, y0] = a[i], [x1, y1] = a[Math.min(i + 1, a.length - 1)]; return x1 === x0 ? y0 : y0 + (y1 - y0) * (year - x0) / (x1 - x0); };

    // dated events: how strongly the scenario's events push on a key at a date
    S0.eventsAt = year => packs.flatMap(p => p.events).filter(ev => year >= ev.year && year <= ev.year + ev.duration);
    S0.shockAt = (year, key) => { let t = 0; packs.forEach(p => p.events.forEach(ev => { const v = ev.effects[key]; if (!Number.isFinite(v) || year < ev.year) return; const f = (year - ev.year) / ev.duration; t += v * (ev.profile === "ramp" ? Math.min(1, f) : ev.profile === "decay" ? Math.max(0, 1 - f) : f <= 1 ? 1 : 0); })); return t; };

    // what the model produced, kept on the state (saved with it): S.obs[key] = [[year, value], ...]
    S0.observe = (S, key, value, every = 0.25, cap = 4000) => {
        const y = S0.year(S); if (y === null || !Number.isFinite(value)) return;
        const o = S.obs = S.obs || {}, a = o[key] = o[key] || [];
        if (a.length && y - a[a.length - 1][0] < every - 1e-9) return;
        a.push([Math.round(y * 1e4) / 1e4, value]);
        if (a.length > cap) o[key] = a.filter((_, i) => i % 2 === 0 || i === a.length - 1); // thin out the oldest half of the detail rather than grow without end
    };
    S0.fitError = (S, key, refId, o = {}) => { // how far the model's series is from a reference trend: rmse of the log ratio (or of the difference when log is false), mean absolute percentage error and bias
        const a = (S.obs || {})[key] || [], log = o.log !== false, from = o.from ?? -Infinity, to = o.to ?? Infinity; let n = 0, se = 0, ae = 0, bias = 0;
        a.forEach(([y, m]) => { if (y < from || y > to) return; const r = S0.refAt(refId, y); if (r === undefined || (log && (m <= 0 || r <= 0))) return; const d = log ? Math.log(m / r) : m - r; n++; se += d * d; bias += d; ae += Math.abs(m - r) / (Math.abs(r) || 1); });
        return n ? { n, rmse: Math.sqrt(se / n), mape: ae / n, bias: bias / n } : { n: 0, rmse: Infinity, mape: Infinity, bias: 0 };
    };
})();
