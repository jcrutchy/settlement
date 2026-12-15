// Node host for packs: reads mods/<id>/mod.json and the files it names, the way the page loader does. Used by the tests and by tools/runmod.js.
const fs = require("fs"), path = require("path");
function readPack(root, id) {
    const dir = path.join(root, "mods", id), manifest = JSON.parse(fs.readFileSync(path.join(dir, "mod.json"), "utf8"));
    const rd = f => fs.readFileSync(path.join(dir, f), "utf8"), m = manifest, got = { data: [], styles: [], reference: {} };
    ((m.data && m.data.files) || []).forEach(f => got.data.push(rd(f)));
    (m.styles || []).forEach(f => got.styles.push(rd(f)));
    (m.reference || []).forEach(r => { try { got.reference[r.file] = rd(r.file); } catch (e) { if (!r.optional) throw e; } }); // an optional reference that is not there is left out
    if (m.scenario) got.scenario = rd(m.scenario);
    return { manifest, got, scripts: (m.scripts || []).map(f => ({ name: `mods/${id}/${f}`, text: rd(f) })) };
}
module.exports = { readPack };
