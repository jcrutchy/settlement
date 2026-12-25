"use strict";
// Context help (a small in-game encyclopedia). Every page is built from gamedata.json, so new content gets a page for free:
// description, what it needs (a prerequisite tree), what it costs and produces, and what it leads to.
// Optional fields on any item in gamedata.json: "help" (longer text, shown instead of "desc") and "see" (a list of related keys, e.g. ["tech:masonry"]).
// A key is "kind:id" with kind one of res, job, bld, tech, pol, tier, dep. helpModel() has no DOM and no state of its own, so it runs under Node tests.

const HELP_KINDS = {
    res: { label: "Resource", list: () => G.resources },
    job: { label: "Job", list: () => G.jobs },
    bld: { label: "Building", list: () => G.buildings },
    tech: { label: "Technology", list: () => G.techs },
    pol: { label: "Policy", list: () => G.policies || [] },
    tier: { label: "Need", list: () => (G.pop && G.pop.tiers) || [] },
    dep: { label: "Deposit", list: () => G.deposits || [] },
    work: { label: "Great Work", list: () => G.greatWorks || [] }
};

const helpFind = key => {
    const [k, id] = String(key).split(/:(.*)/s), K = HELP_KINDS[k];
    return K ? K.list().find(x => x.id === id) || null : null;
};
const helpName = key => { const x = helpFind(key); return x ? x.name : String(key).split(":")[1]; };
const helpIcon = key => { const x = helpFind(key); return x && x.icon ? x.icon + " " : ""; };

function helpCondTree(c, S) { // a requirement as a tree: { op: "all" | "any", kids } or a leaf { key, text, met }
    if (!c) return null;
    if (c.all || c.any) return { op: c.all ? "all" : "any", kids: (c.all || c.any).map(x => helpCondTree(x, S)).filter(Boolean) };
    const key = c.tech !== undefined ? "tech:" + c.tech : c.building !== undefined ? "bld:" + c.building : "res:" + c.resource;
    const text = c.tech !== undefined ? "Research " + helpName(key) : (c.gte > 1 || c.resource ? c.gte + " " : "") + helpName(key) + (c.building !== undefined && c.gte <= 1 ? " built" : "");
    return { key, text, met: S ? !!met(S, c) : undefined };
}

const helpRefs = c => !c ? [] : c.all || c.any ? (c.all || c.any).flatMap(helpRefs) : [c.tech !== undefined ? "tech:" + c.tech : c.building !== undefined ? "bld:" + c.building : "res:" + c.resource];

function helpAll() { // every item as [key, item], in a stable order
    const out = [];
    for (const k in HELP_KINDS) HELP_KINDS[k].list().forEach(x => out.push([k + ":" + x.id, x]));
    return out;
}

function helpNeeds(key, S, depth = 0, seen = new Set()) { // the prerequisite tree, followed through techs and buildings, to a limited depth
    const x = helpFind(key); if (!x || seen.has(key) || depth > 3) return [];
    seen.add(key);
    const tree = helpCondTree(x.requires, S); if (!tree) return [];
    const walk = t => t.kids ? { op: t.op, kids: t.kids.map(walk) } : Object.assign({}, t, { needs: t.key.startsWith("res:") ? [] : helpNeeds(t.key, S, depth + 1, new Set(seen)) });
    return [walk(tree)];
}

function helpLeads(key) { // what this unlocks or feeds, grouped, found by reading the data backwards
    const out = [], add = (label, keys) => { keys = [...new Set(keys)]; if (keys.length) out.push({ label, keys }); };
    const needs = helpAll().filter(([k, x]) => k !== key && helpRefs(x.requires).includes(key)).map(([k]) => k);
    const [kind, id] = key.split(/:(.*)/s);
    const byKind = k => needs.filter(n => n.startsWith(k + ":"));
    add("Unlocks technologies", byKind("tech")); add("Unlocks buildings", byKind("bld")); add("Unlocks jobs", byKind("job"));
    add("Unlocks policies", byKind("pol")); add("Unlocks needs", byKind("tier")); add("Unlocks resources", byKind("res"));
    if (kind === "bld") add("Workplace for", G.jobs.filter(j => j.slots && j.slots.building === id).map(j => "job:" + j.id));
    if (kind === "dep") add("Worked by", G.jobs.filter(j => j.deposit === id).map(j => "job:" + j.id));
    if (kind === "res") {
        add("Produced by", G.jobs.filter(j => j.outputs && j.outputs[id] !== undefined).map(j => "job:" + j.id));
        add("Found in", (G.deposits || []).filter(d => d.resource === id).map(d => "dep:" + d.id));
        add("Used by jobs", G.jobs.filter(j => j.inputs && j.inputs[id] !== undefined).map(j => "job:" + j.id));
        add("Needed to build", G.buildings.filter(b => b.cost && b.cost[id] !== undefined).map(b => "bld:" + b.id));
        add("Building upkeep", G.buildings.filter(b => b.upkeep && b.upkeep[id] !== undefined).map(b => "bld:" + b.id));
        add("Needed for research", G.techs.filter(t => t.cost && t.cost[id] !== undefined).map(t => "tech:" + t.id));
        add("Needed by", helpAll().filter(([k, x]) => k.startsWith("tier:") && x.needs && x.needs[id] !== undefined).map(([k]) => k));
        add("Policy costs", (G.policies || []).filter(p => (p.cost && p.cost[id] !== undefined) || (p.upkeep && p.upkeep[id] !== undefined)).map(p => "pol:" + p.id));
    }
    return out;
}

function helpFacts(key, x) { // the numbers, as { label, parts }: a part is plain text or a link to another page
    const kind = key.split(":")[0], T = s => ({ text: s }), L = k => ({ key: k, text: helpName(k) }), F = [];
    const map = (m, unit) => Object.entries(m || {}).flatMap(([r, v], i) => [i ? T(" + ") : T(""), T(unit(v) + " "), L("res:" + r)]);
    const fx = o => ["growth", "output"].filter(k => o[k]).map(k => `${o[k] > 0 ? "+" : ""}${Math.round(o[k] * 100)}% ${k === "growth" ? "arrivals" : "output"}`).join(", ");
    if (x.cost && Object.keys(x.cost).length) F.push({ label: "Cost", parts: map(x.cost, v => v) });
    if (kind === "tech" && x.repeat) F.push({ label: "Repeatable", parts: [T(`Every level adds the effects again. Each level costs x${x.repeat.cost ?? 1.35} the one before (the cost listed is for level 1, and never more than 90% of what a stockpile can hold)${x.repeat.max !== undefined ? `. Up to level ${x.repeat.max}.` : "."}`)] });
    if (kind === "res") {
        F.push({ label: "Trade value", parts: [T(String(x.value))] });
        if (x.cap) F.push({ label: "Base storage", parts: [T(String(x.cap))] });
        if (x.spoil) F.push({ label: "Spoilage", parts: [T(+(x.spoil * 100).toFixed(2) + "% of stock per second")] });
        if (x.manual) F.push({ label: "Gathering", parts: [T("can be gathered by hand")] });
    }
    if (kind === "job") {
        if (x.inputs) F.push({ label: "Uses", parts: map(x.inputs, v => v + "/s per worker") });
        F.push({ label: "Produces", parts: map(x.outputs, v => v + "/s per worker") });
        if (x.deposit) F.push({ label: "Works a deposit", parts: [L("dep:" + x.deposit)] });
        if (x.slots) F.push({ label: "Workplace", parts: [L("bld:" + x.slots.building), T(`: ${x.slots.per} workers each`)] });
        if (x.surplusOnly) F.push({ label: "Note", parts: [T("only works on surplus stock")] });
    }
    if (kind === "bld") {
        if (x.upkeep) F.push({ label: "Upkeep", parts: map(x.upkeep, v => +(v * 3600).toFixed(2) + "/hr") });
        if (x.effects && x.effects.length) F.push({ label: "Effects", parts: [T(effText(x.effects))] });
    }
    if (kind === "tech" || kind === "pol") if (x.effects && x.effects.length) F.push({ label: "Effects", parts: [T(effText(x.effects))] });
    if (kind === "pol") {
        const g = (G.policyGroups || []).find(p => p.id === x.group);
        if (g) F.push({ label: "Group", parts: [T(g.name + " (a few slots; Culture opens more)")] });
        if (x.upkeep) F.push({ label: "Upkeep", parts: map(x.upkeep, v => +(v * 3600).toFixed(2) + "/hr per settler") });
    }
    if (kind === "tier") {
        if (x.minEra) F.push({ label: "Appears in", parts: [T(((G.eras || [])[x.minEra] || { name: "era " + x.minEra }).name + " era")] });
        F.push({ label: "Each settler uses", parts: map(x.needs, v => +(v * 3600).toFixed(1) + "/hr") });
        if (x.effects) F.push({ label: "When supplied", parts: [T(fx(x.effects) || "no effect")] });
        if (x.lack) F.push({ label: "When short", parts: [T(fx(x.lack) || "no effect")] });
    }
    if (kind === "work") {
        x.stages.forEach((s, i) => F.push({ label: `Stage ${i + 1}`, parts: map(s.cost, v => v).concat(T(`, ${s.crew} builders, at least ${Math.round(s.time / 60)} min`)) }));
        if (x.repeat) F.push({ label: "Repeatable", parts: [T("The costs listed are for the first. Each one after costs 60% more and takes 30% longer.")] });
        F.push({ label: "Needs", parts: [T(`${x.pop} settlers and a free, dry tile`)] });
    }
    if (kind === "dep") {
        F.push({ label: "Yields", parts: [L("res:" + x.resource), T(`: about ${x.perTile} per tile`)] });
        F.push({ label: "Terrain", parts: [T([].concat(x.terrain || []).join(", "))] });
        F.push({ label: "Renews", parts: [T(x.regrow ? "yes, slowly" : "no, a tile runs out for good")] });
    }
    return F;
}

function helpStatus(key, x, S) { // a one-line state, or "" when there is no game running
    if (!S) return "";
    const [kind, id] = key.split(/:(.*)/s);
    if (kind === "tech") return techLvl(S, id) ? (G.techs.find(q => q.id === id).repeat ? "Level " + techLvl(S, id) : "Researched") : S.unlocked["tech:" + id] ? "Available to research" : "Not yet available";
    if (kind === "bld") return S.bld[id] ? `You have built ${S.bld[id]}` : S.unlocked["bld:" + id] ? "Available to build" : "Not yet available";
    if (kind === "job") return S.jobs[id] ? `${S.jobs[id]} settlers working` : S.unlocked["job:" + id] ? "Available" : "Not yet available";
    if (kind === "pol") return S.pol[id] ? "Adopted" : S.unlocked["pol:" + id] ? "Available to adopt" : "Not yet available";
    if (kind === "work") { const n = (S.works && (S.works.levels || {})[id]) || 0; return S.works && S.works.site && S.works.site.id === id ? "Under construction" : n ? (x.repeat ? "Level " + n : "Complete") : "Not yet built"; }
    if (kind === "res" || kind === "tier") return S.unlocked[kind + ":" + id] ? "Unlocked" : "Not yet unlocked";
    return "";
}

function helpModel(key, S) { // everything a page shows, as plain data
    const x = helpFind(key); if (!x) return null;
    const kind = key.split(":")[0];
    return {
        key, kind, label: HELP_KINDS[kind].label, icon: x.icon || "", name: x.name,
        text: x.help || x.desc || "", status: helpStatus(key, x, S),
        facts: helpFacts(key, x), needs: helpNeeds(key, S), leads: helpLeads(key),
        see: (x.see || []).filter(k => helpFind(k))
    };
}

// ---- the popup ----

const helpHist = [];

function helpLink(k, text) { return `<button type="button" class="pedia-link" data-help="${esc(k)}">${esc(text === undefined ? helpIcon(k) + helpName(k) : text)}</button>`; }

function helpNeedsHTML(list) {
    return "<ul class=\"pedia-tree\">" + list.map(t => t.kids
        ? `<li class="pedia-op">${t.op === "all" ? "all of" : "one of"}${helpNeedsHTML(t.kids)}</li>`
        : `<li><span class="pedia-met ${t.met === undefined ? "" : t.met ? "yes" : "no"}">${t.met === undefined ? "•" : t.met ? "✓" : "✗"}</span> ${helpLink(t.key, t.text)}${t.needs && t.needs.length ? helpNeedsHTML(t.needs) : ""}</li>`).join("") + "</ul>";
}

function helpHTML(m) {
    const facts = m.facts.map(f => `<div class="pedia-fact"><span>${esc(f.label)}</span><div>${f.parts.map(p => p.key ? helpLink(p.key) : esc(p.text)).join("")}</div></div>`).join("");
    const needs = m.needs.length ? `<h4>Needs</h4>${helpNeedsHTML(m.needs)}` : m.kind === "res" || m.kind === "dep" || m.kind === "work" ? "" : `<h4>Needs</h4><p class="hint">Nothing. Available from the start.</p>`;
    const leads = m.leads.map(g => `<h4>${esc(g.label)}</h4><div class="pedia-links">${g.keys.map(k => helpLink(k)).join("")}</div>`).join("");
    const see = m.see.length ? `<h4>See also</h4><div class="pedia-links">${m.see.map(k => helpLink(k)).join("")}</div>` : "";
    return `<div class="pedia-head"><button type="button" class="pedia-nav" data-help-nav="back" ${helpHist.length > 1 ? "" : "disabled"} aria-label="Back">‹</button>`
        + `<div class="pedia-title"><small>${esc(m.label)}</small><strong>${esc((m.icon ? m.icon + " " : "") + m.name)}</strong></div>`
        + `<button type="button" class="pedia-nav" data-help-nav="close" aria-label="Close">✕</button></div>`
        + `<div class="pedia-body">${m.status ? `<p class="pedia-status">${esc(m.status)}</p>` : ""}${m.text ? `<p>${esc(m.text)}</p>` : ""}${facts}${needs}${leads}${see}</div>`;
}

function helpDraw() {
    let o = document.getElementById("pedia-overlay");
    if (!o) { o = document.createElement("div"); o.id = "pedia-overlay"; o.className = "pedia-overlay"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); document.body.append(o); }
    const m = helpModel(helpHist[helpHist.length - 1], typeof S !== "undefined" ? S : null);
    if (!m) return helpClose();
    o.innerHTML = `<div class="pedia-box">${helpHTML(m)}</div>`; o.classList.add("open");
    document.documentElement.classList.add("help-open");
    const b = o.querySelector(".pedia-body"); if (b) b.scrollTop = 0;
}

function helpOpen(key) { if (!helpFind(key)) return; if (helpHist[helpHist.length - 1] !== key) helpHist.push(key); helpDraw(); }
function helpBack() { if (helpHist.length > 1) { helpHist.pop(); helpDraw(); } }
function helpClose() { helpHist.length = 0; document.documentElement.classList.remove("help-open"); const o = document.getElementById("pedia-overlay"); if (o) { o.classList.remove("open"); o.innerHTML = ""; } }

const helpBtn = key => `<button type="button" class="help-btn" data-help="${esc(key)}" title="Help" aria-label="Help">?</button>`; // the small question mark in the top right of an item box

function bindHelp() { // one listener for every "?" and every link in a page, however often the lists are rebuilt
    document.addEventListener("click", e => {
        const t = e.target && e.target.closest ? e.target.closest("[data-help],[data-help-nav]") : null;
        if (t) { if (t.dataset.helpNav === "back") helpBack(); else if (t.dataset.helpNav === "close") helpClose(); else if (t.dataset.help) helpOpen(t.dataset.help); return; }
        if (e.target && e.target.id === "pedia-overlay") helpClose(); // a click on the dim background
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && helpHist.length) helpClose(); });
}
