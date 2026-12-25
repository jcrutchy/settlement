"use strict";
// Validates gamedata.json: schema, references, economy graph, reachability.
// Browser only, no dependencies: exposes window.validateGameData(G). Used by validate.html.
(function (root) {
    function validateGameData(G) {
        const out = [];
        const err = (where, msg) => out.push({ level: "error", where, msg });
        const warn = (where, msg) => out.push({ level: "warn", where, msg });
        const isNum = (v, min) => typeof v === "number" && isFinite(v) && v >= (min === undefined ? 0 : min);
        const list = k => Array.isArray(G[k]) ? G[k] : (err("data", `"${k}" must be an array`), []);
        const resources = list("resources"), jobs = list("jobs"), buildings = list("buildings"), deposits = list("deposits"), techs = G.techs === undefined ? [] : list("techs");

        // ids: present and unique
        const ids = {};
        [["resources", resources], ["jobs", jobs], ["buildings", buildings], ["deposits", deposits], ["techs", techs]].forEach(([k, arr]) => {
            ids[k] = new Set();
            arr.forEach((x, i) => {
                if (!x.id || typeof x.id !== "string") return err(`${k}[${i}]`, "missing string id");
                if (ids[k].has(x.id)) err(`${k} "${x.id}"`, "duplicate id");
                ids[k].add(x.id);
                if (!x.name) warn(`${k} "${x.id}"`, "missing name");
            });
        });
        const RES = {}; resources.forEach(r => RES[r.id] = r);

        // context help (help.js): every item may carry "help" (longer text) and "see" (related keys such as "tech:masonry")
        {
            const HK = { res: resources, job: jobs, bld: buildings, tech: techs, pol: Array.isArray(G.policies) ? G.policies : [], tier: Array.isArray(G.pop && G.pop.tiers) ? G.pop.tiers : [], dep: deposits };
            const exists = key => { const [k, id] = String(key).split(/:(.*)/s); return !!HK[k] && HK[k].some(x => x.id === id); };
            Object.keys(HK).forEach(k => HK[k].forEach(x => {
                if (x.help !== undefined && typeof x.help !== "string") err(`${k} "${x.id}"`, "help must be a string");
                if (x.see !== undefined) { if (!Array.isArray(x.see)) err(`${k} "${x.id}"`, "see must be a list of keys like \"tech:masonry\""); else x.see.forEach(s => { if (!exists(s)) err(`${k} "${x.id}"`, `see: no item "${s}" (use res:, job:, bld:, tech:, pol:, tier: or dep:)`); }); }
            }));
        }
        const hasRes = id => ids.resources.has(id);

        // conditions (requires): shape + references
        const refB = new Set(), refT = new Set();
        const walk = (c, where) => {
            if (c === undefined) return;
            if (!c || typeof c !== "object") return err(where, "requires must be an object");
            if (c.all || c.any) { const a = c.all || c.any; Array.isArray(a) ? a.forEach(x => walk(x, where)) : err(where, "all/any must be an array"); }
            else if (c.resource !== undefined) { if (!hasRes(c.resource)) err(where, `requires unknown resource "${c.resource}"`); if (!isNum(c.gte)) err(where, "requires needs a numeric gte"); }
            else if (c.tech !== undefined) { if (!ids.techs.has(c.tech)) err(where, `requires unknown tech "${c.tech}"`); else refT.add(c.tech); }
            else if (c.building !== undefined) { if (!ids.buildings.has(c.building)) err(where, `requires unknown building "${c.building}"`); else refB.add(c.building); if (!isNum(c.gte)) err(where, "requires needs a numeric gte"); }
            else err(where, "unknown requires shape (use resource/building + gte, or all/any)");
        };
        const checkMap = (m, where, what) => {
            if (!m || typeof m !== "object") return err(where, `${what} must be an object`);
            for (const k in m) { if (!hasRes(k)) err(where, `${what} references unknown resource "${k}"`); else if (!isNum(m[k], 1e-12)) err(where, `${what} "${k}" must be a positive number`); }
        };
        const checkGrowth = (g, where) => {
            if (g === undefined) return;
            if (!g || !["flat", "linear", "exp"].includes(g.type)) return err(where, 'growth.type must be "flat", "linear" or "exp"');
            if (g.type !== "flat" && !isNum(g.rate)) err(where, "growth.rate must be a number");
        };

        // resources
        resources.forEach(r => {
            const w = `resource "${r.id}"`;
            if (!isNum(r.cap, 1)) err(w, "cap must be a number >= 1");
            if (!r.icon) warn(w, "missing icon");
            if (r.initial !== undefined && !isNum(r.initial)) err(w, "initial must be a number");
            if (r.manualDeposit !== undefined && !ids.deposits.has(r.manualDeposit)) err(w, `manualDeposit "${r.manualDeposit}" is not a deposit`);
            if (r.spoil !== undefined && (!isNum(r.spoil) || r.spoil >= 1)) err(w, "spoil must be a number from 0 to 1 (fraction lost per second)");
            if (r.value !== undefined && !isNum(r.value, 1e-12)) err(w, "value (trade price) must be a number > 0");
            if (r.tradable !== undefined && typeof r.tradable !== "boolean") err(w, "tradable must be true or false");
            if (G.trade !== undefined && r.value === undefined && r.tradable !== false) warn(w, "has no trade value, so it trades at 1; add a value or set tradable to false");
            walk(r.requires, w);
        });

        // deposits
        deposits.forEach(d => {
            const w = `deposit "${d.id}"`;
            if (!hasRes(d.resource)) err(w, `unknown resource "${d.resource}"`);
            if (!isNum(d.perTile, 1)) err(w, "perTile must be a number >= 1");
            [].concat(d.terrain).forEach(t => { if (!(G.map && Array.isArray(G.map.terrain) && G.map.terrain.some(x => x.id === t))) err(w, `terrain "${t}" is not defined in map.terrain`); });
            if (!isNum(d.variance) || d.variance > 1) err(w, "variance must be between 0 and 1");
            if (!isNum(d.regrow)) err(w, "regrow must be a number >= 0");
            if (!jobs.some(j => j.deposit === d.id)) warn(w, "no job harvests this deposit");
        });

        // jobs
        jobs.forEach(j => {
            const w = `job "${j.id}"`;
            checkMap(j.outputs, w, "outputs");
            if (j.inputs !== undefined) checkMap(j.inputs, w, "inputs");
            if (j.deposit !== undefined) {
                if (!ids.deposits.has(j.deposit)) err(w, `unknown deposit "${j.deposit}"`);
                else if (!(G.deposits.find(d => d.id === j.deposit).resource in (j.outputs || {}))) warn(w, "deposit resource is not one of its outputs");
            }
            if (j.reserve !== undefined && typeof j.reserve !== "boolean") err(w, "reserve must be true or false (a reserve job, such as a student, takes whoever is idle and gives its people up when a soldier or sailor is needed)");
            if (j.surplusOnly !== undefined && typeof j.surplusOnly !== "boolean") err(w, "surplusOnly must be true or false (a surplus-only job, such as a trader, only uses stock above what the next buildings and the settlers' food need)");
            if (j.slots !== undefined) {
                if (!j.slots || !ids.buildings.has(j.slots.building)) err(w, "slots must name an existing building");
                else if (!isNum(j.slots.per, 1)) err(w, "slots.per must be a number >= 1");
            }
            walk(j.requires, w);
        });

        // eras: the settlement's stages, each starting at a population; minEra and maxEra on items and events refer to their index
        const eras = G.eras !== undefined ? (Array.isArray(G.eras) ? G.eras : (err("eras", "must be an array"), [])) : [];
        eras.forEach((x, i) => {
            const w = `era ${i} "${x.id || ""}"`;
            if (!x.id || !x.name) err(w, "needs an id and a name");
            if (!(isNum(x.pop, 0))) err(w, "pop must be a number (the population that starts the era)"); else if (i === 0 && x.pop !== 0) err(w, "the first era must start at pop 0"); else if (i > 0 && eras[i - 1] && !(x.pop > eras[i - 1].pop)) err(w, "pop must be higher than the era before");
        });
        const eraOk = (x, w) => ["minEra", "maxEra"].forEach(k => { if (x[k] === undefined) return; if (!Number.isInteger(x[k]) || x[k] < 0 || (eras.length && x[k] >= eras.length)) err(w, `${k} must be a whole number from 0 to ${Math.max(0, eras.length - 1)} (an index into eras)`); else if (!eras.length) err(w, `${k} needs eras in the data`); });
        // population tiers: goods beyond bare survival
        const tiers = G.pop && G.pop.tiers !== undefined ? (Array.isArray(G.pop.tiers) ? G.pop.tiers : (err("pop", "tiers must be an array"), [])) : [];
        const tierIds = new Set();
        tiers.forEach((t, i) => {
            const w = `tier "${t.id || i}"`;
            if (!t.id || tierIds.has(t.id)) err(w, "missing or duplicate id"); else tierIds.add(t.id);
            if (!t.name) warn(w, "missing name");
            walk(t.requires, w); eraOk(t, w);
            if (!t.needs || !Object.keys(t.needs).length) err(w, "needs must name at least one resource"); else checkMap(t.needs, w, "needs");
            ["effects", "lack"].forEach(f => Object.keys(t[f] || {}).forEach(k => {
                if (k !== "growth" && k !== "output") err(w, `${f} key \"${k}\" is not supported (growth, output)`);
                else if (typeof t[f][k] !== "number" || !isFinite(t[f][k])) err(w, `${f}.${k} must be a number`);
            }));
            if (!Object.keys(t.effects || {}).length && !Object.keys(t.lack || {}).length) warn(w, "has no effects or penalties, so it only consumes goods");
        });
        if (G.upkeep !== undefined) ["decay", "repair"].forEach(k => { if (!isNum(G.upkeep[k], 1e-12)) err("upkeep", `${k} must be a positive number`); });
        if (G.upkeep !== undefined && !(isNum(G.upkeep.floor) && G.upkeep.floor <= 1)) err("upkeep", "floor must be a number from 0 to 1");

        if (G.policySlots !== undefined) {
            const P = G.policySlots;
            if (!P || typeof P !== "object" || Array.isArray(P)) err("policySlots", "must be an object { base, culture: [thresholds] }");
            else {
                if (P.base !== undefined && !(Number.isInteger(P.base) && P.base >= 1)) err("policySlots", "base must be a whole number, at least 1");
                if (P.culture !== undefined && (!Array.isArray(P.culture) || P.culture.some(t => !isNum(t, 0) || t > 1))) err("policySlots", "culture must be a list of gauge thresholds from 0 to 1, each opening one more slot in every group");
            }
        }
        // gauges: slow values fed by village signals, with growth/output effects at the low and high ends
        const gauges = G.gauges !== undefined ? (Array.isArray(G.gauges) ? G.gauges : (err("gauges", "must be an array"), [])) : [], gaugeIds = new Set(), SIGNALS = ["food", "housing", "tiers", "wear", "water"];
        gauges.forEach((g, i) => {
            const w = `gauge "${g.id || i}"`;
            if (!g.id || gaugeIds.has(g.id)) err(w, "missing or duplicate id"); else gaugeIds.add(g.id);
            if (!g.name) warn(w, "missing name");
            if (!(isNum(g.start, 0) && g.start <= 1)) err(w, "start must be a number from 0 to 1");
            if (typeof g.base !== "number" || !isFinite(g.base)) err(w, "base must be a number");
            ["expect", "expectPop"].forEach(k => { if (g[k] !== undefined && !isNum(g[k], 0)) err(w, `${k} must be a number from 0 up (what the gauge loses per era, or per 1000 settlers beyond the first era)`); });
            if (!isNum(g.speed, 1e-9)) err(w, "speed must be a positive number (change per second)");
            Object.keys(g.terms || {}).forEach(k => { if (!SIGNALS.includes(k)) err(w, `terms key "${k}" is not a signal (${SIGNALS.join(", ")})`); else if (typeof g.terms[k] !== "number" || !isFinite(g.terms[k])) err(w, `terms.${k} must be a number`); });
            if (!g.low) err(w, "low is required: { at, growth, output }");
            ["low", "high"].forEach(f => { const o = g[f]; if (!o) return; if (!(typeof o.at === "number" && o.at > 0 && o.at < 1)) err(w, `${f}.at must be between 0 and 1`); Object.keys(o).forEach(k => { if (k !== "at" && k !== "growth" && k !== "output") err(w, `${f} key "${k}" is not supported (at, growth, output)`); else if (typeof o[k] !== "number" || !isFinite(o[k])) err(w, `${f}.${k} must be a number`); }); });
            if (g.warn !== undefined && !(typeof g.warn === "number" && g.warn > 0 && g.warn < 1)) err(w, "warn must be between 0 and 1");
            if (!buildings.some(b => (b.effects || []).some(e => e.type === "gauge" && e.resource === g.id))) warn(w, "no building raises this gauge, so automation cannot help it");
        });

        // policies and events: both use one shared effect list (growth, output, outputMult, gauge, capacity, preserve); values may be negative
        const MODS = ["growth", "output", "outputMult", "gauge", "capacity", "preserve"];
        const checkMod = (list, w) => {
            if (!Array.isArray(list) || !list.length) return err(w, "effects must be a non-empty array");
            list.forEach(e => {
                if (!MODS.includes(e.type)) return err(w, `unknown effect type "${e.type}" (${MODS.join(", ")})`);
                if (typeof e.value !== "number" || !isFinite(e.value)) return err(w, "effect value must be a number");
                if (e.type === "gauge") { if (!gaugeIds.has(e.resource)) err(w, `gauge effect references unknown gauge "${e.resource}"`); }
                else if (e.type === "growth" || e.type === "output") { if (e.resource !== undefined) warn(w, `"${e.type}" ignores resource`); }
                else if (!(e.type === "capacity" && e.resource === "*") && !hasRes(e.resource)) err(w, `${e.type} references unknown resource "${e.resource}"`);
            });
        };
        if (G.pools !== undefined) { // pools: kinds of unit whose number is capped by building capacity (colony boats so far)
            if (!Array.isArray(G.pools)) err("pools", "must be an array");
            else {
                const seen = new Set();
                G.pools.forEach((p, i) => {
                    const w = `pool "${p.id || i}"`;
                    if (!p.id || seen.has(p.id)) err(w, "missing or duplicate id"); else seen.add(p.id);
                    if (!p.name) warn(w, "missing name");
                    const sp = p.supply || {}, st = sp.type || "built";
                    if (st !== "built" && st !== "growth") err(w, 'supply.type must be "built" (a cost and a time per unit) or "growth" (the settlers\' own rules)');
                    if (st === "built") {
                        if (!sp.cost || typeof sp.cost !== "object" || Object.keys(sp.cost).some(k => !hasRes(k) || !isNum(sp.cost[k], 1e-12))) err(w, "supply.cost must map known resources to positive amounts");
                        if (!isNum(sp.seconds, 1)) err(w, "supply.seconds must be a number of seconds >= 1");
                        if (sp.crew !== undefined && !(Number.isInteger(sp.crew) && sp.crew >= 1)) err(w, "supply.crew (idle settlers taken by each unit) must be a whole number >= 1");
                    }
                    if (p.upkeep !== undefined) checkMap(p.upkeep, w, "upkeep (per unit per second)");
                    if (p.capacityEffect !== undefined && p.capacityEffect !== "housing") err(w, 'capacityEffect must be "housing" (the legacy effect the engine sums for this pool)');
                    if (p.role === "war" && (!["land", "sea"].includes(p.domain) || !isNum(p.power, 0))) err(w, 'a "war" pool needs a domain ("land" or "sea") and a power (strength per unit)');
                    if (p.role !== undefined && !["colonise", "haul", "war"].includes(p.role)) err(w, 'role must be "colonise" (sends colonists), "haul" (carries goods) or "war"');
                    if (p.role === "colonise" || (p.id === "boats" && p.role === undefined)) { const t = p.trip || {}; if (!isNum(t.speed, 0.01)) err(w, "trip.speed (water tiles per second) must be a positive number"); if (!isNum(t.costPerTile, 0)) err(w, "trip.costPerTile must be a number >= 0"); }
                    if (!p.capacityEffect && !buildings.some(b => (b.effects || []).some(e => e.type === "berths" && e.pool === p.id))) warn(w, "no building gives berths for this pool, so it can never have any units");
                });
                if (buildings.some(b => (b.effects || []).some(e => e.type === "port")) && !G.pools.some(p => p.role === "colonise" || p.id === "boats")) err("pools", "ports need a pool with the role \"colonise\" (colony boats)");
            }
        }
        const groups = Array.isArray(G.policyGroups) ? G.policyGroups : [], groupIds = new Set(groups.map(g => g.id)), policies = Array.isArray(G.policies) ? G.policies : [], polIds = new Set();
        if (G.policies !== undefined && !Array.isArray(G.policies)) err("policies", "must be an array");
        groups.forEach(g => { if (!g.id || !g.name) err("policyGroups", "each group needs an id and a name"); if (g.slots !== undefined && !(Number.isInteger(g.slots) && g.slots >= 1)) err(`policy group "${g.id}"`, "slots must be a whole number, at least 1"); });
        policies.forEach((p, i) => {
            const w = `policy "${p.id || i}"`;
            if (!p.id || polIds.has(p.id)) err(w, "missing or duplicate id"); else polIds.add(p.id);
            if (!p.name) warn(w, "missing name");
            if (!groupIds.has(p.group)) err(w, `group "${p.group}" is not in policyGroups`);
            walk(p.requires, w); eraOk(p, w); checkMap(p.cost, w, "cost"); if (p.upkeep !== undefined) checkMap(p.upkeep, w, "upkeep (per settler per second)");
            checkMod(p.effects, w);
            if (p.rank !== undefined && typeof p.rank !== "number") err(w, "rank must be a number (automation adopts higher ranks first; 0 or less is never automatic)");
        });
        const evs = Array.isArray(G.events) ? G.events : [], evIds = new Set();
        if (G.events !== undefined && !Array.isArray(G.events)) err("events", "must be an array");
        if (evs.length) {
            const T = G.eventTiming;
            if (!T || !isNum(T.min, 1) || !isNum(T.max, 1) || T.max < T.min) err("eventTiming", "needs min and max seconds between events (max >= min)");
            else if (T.grace !== undefined && !isNum(T.grace, 0)) err("eventTiming", "grace must be a number of seconds");
        }
        evs.forEach((e, i) => {
            const w = `event "${e.id || i}"`;
            if (!e.id || evIds.has(e.id)) err(w, "missing or duplicate id"); else evIds.add(e.id);
            if (!e.name || !e.text) warn(w, "needs a name and a text line for the log");
            if (e.weight !== undefined && !isNum(e.weight, 1e-9)) err(w, "weight must be a positive number");
            if (e.cooldown !== undefined && !isNum(e.cooldown, 0)) err(w, "cooldown must be a number of seconds");
            walk(e.requires, w); eraOk(e, w);
            if (e.minEra !== undefined && e.maxEra !== undefined && e.maxEra < e.minEra) err(w, "maxEra is below minEra, so the event could never happen");
            (e.risk || []).forEach(r => { if (!gaugeIds.has(r.gauge)) err(w, `risk references unknown gauge "${r.gauge}"`); if (typeof r.k !== "number") err(w, "risk.k must be a number"); });
            (e.shield || []).forEach(sh => {
                const f = typeof sh.factor === "number" && sh.factor >= 0 && sh.factor <= 1;
                if (sh.tech !== undefined) { if (!ids.techs.has(sh.tech)) err(w, `shield references unknown tech "${sh.tech}"`); if (!f) err(w, "shield.factor must be 0 to 1"); }
                else if (sh.policy !== undefined) { if (!polIds.has(sh.policy)) err(w, `shield references unknown policy "${sh.policy}"`); if (!f) err(w, "shield.factor must be 0 to 1"); }
                else if (sh.building !== undefined) { if (!ids.buildings.has(sh.building)) err(w, `shield references unknown building "${sh.building}"`); if (!isNum(sh.per, 1e-9)) err(w, "shield.per must be a positive number"); }
                else err(w, "shield entry needs tech, policy or building");
            });
            ["lose", "gain"].forEach(f => Object.keys(e[f] || {}).forEach(k => { if (!hasRes(k)) err(w, `${f} references unknown resource "${k}"`); else if (!isNum(e[f][k], 1e-12) || (f === "lose" && e[f][k] > 1)) err(w, `${f}.${k} must be positive${f === "lose" ? " and at most 1 (a fraction of stock)" : " (an amount per 100 settlers)"}`); }));
            if (e.pop !== undefined && !(typeof e.pop === "number" && Math.abs(e.pop) <= 0.5)) err(w, "pop must be a fraction between -0.5 and 0.5");
            if (e.wear !== undefined && !(typeof e.wear === "number" && e.wear > 0 && e.wear <= 1)) err(w, "wear must be between 0 and 1");
            if (e.mod !== undefined) { if (!e.mod.name || !isNum(e.mod.duration, 1)) err(w, "mod needs a name and a duration in seconds"); checkMod(e.mod.effects, w + " mod"); }
            if (!e.pop && !e.wear && !e.mod && !Object.keys(e.lose || {}).length && !Object.keys(e.gain || {}).length) warn(w, "has no outcome, so it only writes a log line");
        });

        // buildings
        const capGivers = {}; // resource -> [building ids]; "*" = all
        buildings.forEach(b => {
            const w = `building "${b.id}"`;
            checkMap(b.cost, w, "cost");
            if (b.upkeep !== undefined) checkMap(b.upkeep, w, "upkeep");
            if (!b.icon) warn(w, "missing icon (shown on the map)");
            if (!isNum(b.uses, 1)) err(w, "uses (plots) must be a number >= 1");
            checkGrowth(b.growth, w);
            ["terrain", "near"].forEach(f => { if (b[f] !== undefined && (!Array.isArray(b[f]) || b[f].some(t => !(G.map && G.map.terrain || []).some(x => x.id === t)))) err(w, `${f} must be a list of ids from map.terrain`); });
            walk(b.requires, w);
            if (!Array.isArray(b.effects)) return err(w, "effects must be an array (use [] for none)");
            b.effects.forEach(e => {
                if (!isNum(e.value, 1e-12)) err(w, "effect value must be a positive number");
                if (e.type === "housing" || e.type === "depot" || e.type === "port" || e.type === "water" || e.type === "power" || e.type === "clean") return; // port: the reach, in water tiles, of a colony port
                if (e.type === "berths") { if (!(Array.isArray(G.pools) && G.pools.some(q => q.id === e.pool))) err(w, `berths effect references unknown pool "${e.pool}"`); return; }
                if (e.type === "gauge") { if (!gaugeIds.has(e.resource)) err(w, `gauge effect references unknown gauge "${e.resource}"`); return; }
                if (e.type === "capacity" || e.type === "outputMult" || e.type === "preserve") {
                    if (e.type === "capacity" && e.resource === "*") { (capGivers["*"] = capGivers["*"] || []).push(b.id); return; }
                    if (!hasRes(e.resource)) err(w, `${e.type} effect references unknown resource "${e.resource}"`);
                    else if (e.type === "capacity") (capGivers[e.resource] = capGivers[e.resource] || []).push(b.id);
                } else err(w, `unknown effect type "${e.type}" (housing, capacity, outputMult, preserve, depot, gauge, port, berths, water, power, clean)`);
            });
        });

        // techs: cost, requires and effects
        techs.forEach(q => {
            const w = `tech "${q.id}"`;
            checkMap(q.cost, w, "cost"); walk(q.requires, w);
            if (q.repeat !== undefined) { // a repeatable technology: levels, each costing more
                if (!q.repeat || typeof q.repeat !== "object" || Array.isArray(q.repeat)) err(w, "repeat must be an object such as {\"cost\": 1.35, \"max\": 15}");
                else { if (q.repeat.cost !== undefined && !(isNum(q.repeat.cost, 1.0001))) err(w, "repeat.cost is the factor each level costs over the last and must be above 1"); if (q.repeat.max !== undefined && !isNum(q.repeat.max, 1)) err(w, "repeat.max must be a whole number of levels, 1 or more"); }
            }
            if (q.was !== undefined && (!Array.isArray(q.was) || q.was.some(x => typeof x !== "string"))) err(w, "was must be a list of old tech ids whose levels this tech inherits from older saves");
            if (!Array.isArray(q.effects)) return err(w, "effects must be an array (use [] for none)");
            q.effects.forEach(e => {
                if (!isNum(e.value, 1e-12)) err(w, "effect value must be a positive number");
                if (e.type === "housing") return;
                if (e.type === "gauge") { if (!gaugeIds.has(e.resource)) err(w, `gauge effect references unknown gauge "${e.resource}"`); return; }
                if (!["capacity", "outputMult", "preserve"].includes(e.type)) return err(w, `effect type "${e.type}" is not supported on techs (housing, capacity, outputMult, preserve)`);
                if (!(e.type === "capacity" && e.resource === "*") && !hasRes(e.resource)) err(w, `${e.type} effect references unknown resource "${e.resource}"`);
            });
        });

        // population + land
        if (!G.pop || !G.pop.needs) err("pop", "missing pop.needs"); else checkMap(G.pop.needs, "pop", "needs");
                const tuneOk = (o, where) => { for (const k in o || {}) { if (typeof AUTO_TUNE === "undefined") break; if (AUTO_TUNE[k] === undefined) err(where, `unknown planner setting "${k}"`); else if (!isNum(o[k], -1e9)) err(where, `${k} must be a number`); } };
        if (G.automation && G.automation.tune) tuneOk(G.automation.tune, "automation.tune");
        ((G.ai && G.ai.personalities) || []).forEach(p => { if (p.tune) tuneOk(p.tune, `ai.personalities ${p.id}.tune`); });
if (G.pop) ["growthRate", "growthFoodMin", "starveRate", "overcrowdRate"].forEach(k => { if (!isNum(G.pop[k])) err("pop", `${k} must be a number`); });
        if (G.pop) ["birthRate", "deathRate", "deathHealth", "fedMin", "fedFull"].forEach(k => { if (G.pop[k] !== undefined && (!isNum(G.pop[k]) || G.pop[k] < 0)) err("pop", `${k} must be a number of 0 or more`); }); // optional: the demographic part of the population model (births, deaths, and how much food in store growth wants)
        if (G.pop && G.pop.fedFull !== undefined && G.pop.fedFull <= (G.pop.fedMin || 0)) err("pop", "fedFull must be more than fedMin");
        const L = G.land;
        if (!L) err("land", "missing land block"); else {
            checkMap(L.cost, "land", "cost"); checkGrowth(L.growth, "land");
            if (L.link !== undefined) { const K2 = L.link; if (!K2 || typeof K2 !== "object" || !isNum(K2.base, 0) || K2.base > 1 || !isNum(K2.perBoat, 0) || (K2.maxBoats !== undefined && !isNum(K2.maxBoats, 0))) err("land", "link needs base (0 to 1), perBoat and maxBoats numbers: how well goods from colony towns reach home"); }
            if (L.water !== undefined) { // how many water tiles in a row can be claimed on foot (base, raised by techs)
                const W = L.water; if (!W || typeof W !== "object" || !isNum(W.base, 0)) err("land", "water.base must be a number >= 0 (water tiles in a row you can claim on foot)");
                else Object.keys(W.tech || {}).forEach(q => { if (!G.techs.some(t => t.id === q)) err("land", `water.tech references unknown tech "${q}"`); else if (!isNum(W.tech[q], 0)) err("land", `water.tech.${q} must be a number >= 0`); });
            }
        }
        const M = G.map;
        if (!M) err("map", "missing map block"); else {
            const S0 = M.start;
            if (!S0 || !Array.isArray(S0.need) || !S0.center) err("map", "start needs a center terrain and a need list");
            else {
                if (!(M.terrain || []).some(t => t.id === S0.center)) err("map", `start.center "${S0.center}" is not a terrain`);
                S0.need.forEach((n, i) => [].concat(n.terrain).forEach(t => { if (!(M.terrain || []).some(x => x.id === t)) err("map", `start.need[${i}] references unknown terrain "${t}"`); }));
            }
            ["freeRadius", "distancePenalty", "startRadius"].forEach(k => { if (!isNum(M[k])) err("map", `${k} must be a number >= 0`); });
            if (!isNum(M.minEfficiency) || M.minEfficiency > 1) err("map", "minEfficiency must be between 0 and 1");
            if (!Array.isArray(M.terrain) || !M.terrain.length) err("map", "terrain must be a non-empty array");
            else {
                M.terrain.forEach(t => { if (!t.id || !t.icon || !t.color) err(`terrain "${t.id}"`, "needs id, icon and color"); });
                if (!M.terrain.some(t => !t.gen)) err("map", "no fallback terrain: one terrain must have no gen rules so every tile matches something");
            }
            if (!buildings.some(b => (b.effects || []).some(e => e.type === "depot"))) warn("map", "no building has a depot effect, so hauling distance can never be reduced");
            if (M.roads !== undefined) { // roads speed up hauling (roads.js): which techs make which roads faster, and what they cost to keep
                const R = M.roads;
                if (!isNum(R.strength) || R.strength > 1) err("map.roads", "strength must be a number from 0 (roads do nothing) to 1");
                if (R.range !== undefined && (!isNum(R.range) || R.range > 6)) err("map.roads", "range must be a number of tiles from 0 to 6");
                if (!Array.isArray(R.tiers) || !R.tiers.length) err("map.roads", "tiers must be a non-empty array of { tech, from, step }");
                else R.tiers.forEach((t, i) => {
                    if (!t || !techs.some(x => x.id === t.tech)) err("map.roads", `tiers[${i}].tech must be a tech id (${t && t.tech})`);
                    if (!t || ![0, 1, 2].includes(t.from)) err("map.roads", `tiers[${i}].from must be 0 (footpaths), 1 (tracks) or 2 (roads)`);
                    if (!t || !isNum(t.step) || t.step <= 0 || t.step > 1) err("map.roads", `tiers[${i}].step must be a number above 0 and at most 1 (the cost of a tile of road, in tiles of open ground)`);
                });
                if (R.upkeep !== undefined) for (const k in R.upkeep) { if (!resources.some(r => r.id === k)) err("map.roads", `upkeep names an unknown resource: ${k}`); else if (!isNum(R.upkeep[k])) err("map.roads", `upkeep.${k} must be a number >= 0`); }
            }
        }
        if (G.automation !== undefined) {
            const A = G.automation, cats = ["food", "storage", "research", "production", "housing", "welfare", "works", "policy", "land", "sea", "military"];
            if (!Array.isArray(A.order) || A.order.some(c => !cats.includes(c))) err("automation", `order must list categories from: ${cats.join(", ")}`);
            ["claimMaxMult", "storageWantMult"].forEach(k => { if (!isNum(A[k], 1)) err("automation", `${k} must be a number >= 1`); });
            if (A.expansion !== undefined) {
                const X = A.expansion;
                if (!Array.isArray(X.levels) || !X.levels.length) err("automation", "expansion.levels must be a non-empty list");
                else {
                    if (!Number.isInteger(X.default) || X.default < 0 || X.default >= X.levels.length) err("automation", "expansion.default must be the index of one of the levels");
                    X.levels.forEach((l, i) => {
                        if (!l.name || typeof l.name !== "string") err("automation", `expansion level ${i} needs a name`);
                        ["price", "payback", "margin"].forEach(k => { if (!isNum(l[k], 0.01)) err("automation", `expansion level ${i}: ${k} must be a number > 0`); });
                        if (!isNum(l.spare, 0)) err("automation", `expansion level ${i}: spare must be a number >= 0`);
                    });
                }
            }
        }
        // trade and AI neighbours (world.js)
        if (G.trade !== undefined) {
            const T = G.trade;
            if (!isNum(T.spread) || T.spread >= 1) err("trade", "spread must be a number from 0 to 1");
            ["scarce", "glut"].forEach(k => { if (!isNum(T[k], 1e-12)) err("trade", `${k} must be a number > 0 (price multiplier at an empty / full stockpile)`); });
            if (isNum(T.scarce) && isNum(T.glut) && T.glut > T.scarce) warn("trade", "glut is higher than scarce, so a full stockpile would be dearer than an empty one");
            if (!isNum(T.keep) || T.keep > 1) err("trade", "keep must be a number from 0 to 1 (share of capacity a settlement will not sell below)");
            if (!isNum(T.reserveSec)) err("trade", "reserveSec must be a number >= 0");
            if (!ids.buildings.has("market")) warn("trade", "no building with id \"market\": AI neighbours build one as soon as it is unlocked, and you need one to trade");
        }
        if (G.ai !== undefined) {
            const A = G.ai, cats = ["food", "storage", "research", "production", "housing", "welfare", "works", "policy", "land", "sea", "military"];
            ["spacing", "max", "minFrontier", "awayStepSec", "awayMaxSec", "tradeEverySec", "offerEverySec", "offerTtl"].forEach(k => { if (A[k] !== undefined && !isNum(A[k], 1)) err("ai", `${k} must be a number >= 1`); });
            if (A.names !== undefined && (!Array.isArray(A.names) || !A.names.length || A.names.some(n => typeof n !== "string"))) err("ai", "names must be a non-empty list of strings");
            const ngIds = new Set(((G.newGame || {}).options || []).map(o => o.id));
            for (const k in A.start || {}) if (!ngIds.has(k)) err("ai", `start sets unknown new-game option "${k}"`); // the AI starts from the same options a new game has (settlers, huts, stock...)
            if (A.spreads !== undefined) {
                if (!Array.isArray(A.spreads) || !A.spreads.length) err("ai", "spreads must be a non-empty list");
                else {
                    if (!Number.isInteger(A.defaultSpread) || A.defaultSpread < 0 || A.defaultSpread >= A.spreads.length) err("ai", "defaultSpread must be the index of one of the spreads");
                    A.spreads.forEach((l, i) => { if (!l.name || typeof l.name !== "string") err(`ai spread ${i}`, "needs a name"); if (!isNum(l.scale, 0.1)) err(`ai spread ${i}`, "scale must be a number >= 0.1 (times ai.spacing)"); });
                }
            }
            if (A.levels !== undefined) {
                const autoKeys = ["idle", "feed", "storage", "research", "production", "housing", "welfare", "works", "policy", "claim", "sea", "military"], XL = ((G.automation || {}).expansion || {}).levels || [];
                if (!Array.isArray(A.levels) || !A.levels.length) err("ai", "levels must be a non-empty list");
                else {
                    if (!Number.isInteger(A.defaultLevel) || A.defaultLevel < 0 || A.defaultLevel >= A.levels.length) err("ai", "defaultLevel must be the index of one of the levels");
                    A.levels.forEach((l, i) => {
                        const w = `ai level ${i}`;
                        if (!l.name || typeof l.name !== "string") err(w, "needs a name");
                        if (XL.length && !(Number.isInteger(l.expand) && l.expand >= 0 && l.expand < XL.length)) err(w, `expand must be the index of an automation.expansion level (0 to ${XL.length - 1})`);
                        if (!isNum(l.every, 0.5)) err(w, "every must be a number of seconds >= 0.5");
                        if (!isNum(l.contest, 0)) err(w, "contest must be a number >= 0");
                        if (l.off !== undefined && (!Array.isArray(l.off) || l.off.some(k => !autoKeys.includes(k)))) err(w, `off must list automations from: ${autoKeys.join(", ")}`);
                    });
                }
            }
            if (!Array.isArray(A.personalities) || !A.personalities.length) err("ai", "personalities must be a non-empty array");
            else A.personalities.forEach(p => {
                const w = `ai personality "${p.id}"`;
                if (!p.id || !p.name) err(w, "needs an id and a name");
                if (p.order !== undefined && (!Array.isArray(p.order) || p.order.some(c => !cats.includes(c)))) err(w, `order must list categories from: ${cats.join(", ")}`);
                for (const k in p.focus || {}) { if (!hasRes(k)) err(w, `focus references unknown resource "${k}"`); else if (![0, 1, 2].includes(p.focus[k])) err(w, `focus "${k}" must be 0 (low), 1 (normal) or 2 (high)`); }
            });
        }
        // new-game options: every rule path must point at a real number in this file
        if (G.newGame !== undefined) {
            const getP = (o, p) => { let cur = o; for (const s of p.split(".")) { cur = Array.isArray(cur) ? cur.find(x => x.id === s) : cur && cur[s]; if (cur === undefined || cur === null) return undefined; } return cur; };
            const oid = new Set();
            (G.newGame.options || []).forEach(o => {
                const w = `newGame option "${o.id}"`;
                if (!o.id || oid.has(o.id)) err(w, "missing or duplicate id"); oid.add(o.id);
                if (!["settlers", "building", "resource", "rule", "auto", "rivals", "map", "mapstart", "wrap", "ailevel", "expand", "aispread", "pressure"].includes(o.kind)) err(w, "kind must be settlers, building, resource, rule, auto, rivals, map, mapstart, wrap, ailevel, expand or aispread");
                if (o.kind === "building" && !ids.buildings.has(o.building)) err(w, `unknown building "${o.building}"`);
                if (o.kind === "resource" && !hasRes(o.resource)) err(w, `unknown resource "${o.resource}"`);
                if (o.kind === "rule" && typeof getP(G, o.path) !== "number") err(w, `path "${o.path}" does not point at a number in this file`);
                if (o.kind === "auto" && !o.auto) err(w, "needs an auto key");
                if (o.kind !== "auto" && o.kind !== "map" && o.kind !== "mapstart" && o.kind !== "wrap" && o.kind !== "ailevel" && o.kind !== "expand" && o.kind !== "aispread" && o.kind !== "pressure" && (!isNum(o.min) || !isNum(o.max) || o.max < o.min)) err(w, "needs numeric min and max (max >= min)");
            });
            (G.newGame.presets || []).forEach(p => { for (const k in p.values || {}) if (!oid.has(k)) err(`newGame preset "${p.id}"`, `sets unknown option "${k}"`); });
        }
        if (!G.meta) err("meta", "missing meta block");

        // reachability: what can a player ever obtain, starting from nothing?
        const resOk = new Set(), jobOk = new Set(), bldOk = new Set(), techOk = new Set();
        const ok = c => !c || (c.all ? c.all.every(ok) : c.any ? c.any.some(ok) : c.resource !== undefined ? resOk.has(c.resource) : c.building !== undefined ? bldOk.has(c.building) : c.tech !== undefined ? techOk.has(c.tech) : false);
        for (let ch = true; ch;) {
            ch = false;
            jobs.forEach(j => { if (!jobOk.has(j.id) && ok(j.requires) && (!j.slots || bldOk.has(j.slots.building)) && Object.keys(j.inputs || {}).every(k => resOk.has(k))) { jobOk.add(j.id); ch = true; } });
            resources.forEach(r => { if (!resOk.has(r.id) && ok(r.requires) && (r.manual || jobs.some(j => jobOk.has(j.id) && r.id in (j.outputs || {})))) { resOk.add(r.id); ch = true; } });
            techs.forEach(q => { if (!techOk.has(q.id) && ok(q.requires) && Object.keys(q.cost || {}).every(k => resOk.has(k))) { techOk.add(q.id); ch = true; } });
            buildings.forEach(b => { if (!bldOk.has(b.id) && ok(b.requires) && Object.keys(b.cost || {}).every(k => resOk.has(k))) { bldOk.add(b.id); ch = true; } });
        }
        techs.forEach(q => { if (!techOk.has(q.id)) err(`tech "${q.id}"`, "unreachable: its requirements or cost can never be met"); });
        resources.forEach(r => { if (!resOk.has(r.id)) err(`resource "${r.id}"`, "unreachable: nothing can ever produce it or its unlock is unmet"); });
        jobs.forEach(j => { if (!jobOk.has(j.id)) err(`job "${j.id}"`, "unreachable: its unlock or inputs can never be met"); });
        buildings.forEach(b => { if (!bldOk.has(b.id)) err(`building "${b.id}"`, "unreachable: its unlock or cost can never be met"); });
        if (!buildings.some(b => bldOk.has(b.id) && (b.effects || []).some(e => e.type === "housing"))) err("data", "no reachable building provides housing, so population can never grow");

        // sinks and purpose
        if (G.war !== undefined) { const W = G.war; ["defence", "militia", "speed", "attrition", "grace", "truce", "weary", "dipEvery", "minArmy"].forEach(k => { if (!isNum(W[k], 0)) err("war", `${k} must be a number >= 0`); }); if (W.protect !== undefined && !(Array.isArray(W.protect) && W.protect.every(id => buildings.some(b => b.id === id) || id === "center"))) err("war", "protect must list building ids (or center)"); }
        const used = new Set(Object.keys((G.pop && G.pop.needs) || {}).concat(Object.keys((L && L.cost) || {})));
        jobs.forEach(j => Object.keys(j.inputs || {}).forEach(k => used.add(k)));
        buildings.forEach(b => Object.keys(b.cost || {}).forEach(k => used.add(k)));
        buildings.forEach(b => Object.keys(b.upkeep || {}).forEach(k => used.add(k)));
        tiers.forEach(t => Object.keys(t.needs || {}).forEach(k => used.add(k)));
        policies.forEach(p => Object.keys(Object.assign({}, p.cost, p.upkeep)).forEach(k => used.add(k)));
        (G.pools || []).forEach(p => Object.keys(p.upkeep || {}).forEach(k => used.add(k)));
        techs.forEach(q => Object.keys(q.cost || {}).forEach(k => used.add(k)));
        const roadTechs = new Set(((G.map && G.map.roads && G.map.roads.tiers) || []).map(t => t && t.tech)); // a tech that makes roads faster has its effect in map.roads, not in its own effects
        (G.events || []).forEach(ev => { if (ev.sky !== undefined) { const k = ["rain", "snow", "mist", "dry", "fire", "dust", "eclipse", "comet", "festive"]; if (!ev.sky || !k.includes(ev.sky.kind)) err(`event "${ev.id}"`, `sky.kind must be one of ${k.join(", ")}`); else if (!isNum(ev.sky.dur, 1)) err(`event "${ev.id}"`, "sky.dur must be a number of seconds, 1 or more"); } });
        techs.forEach(q => { if (!(q.effects || []).length && !refT.has(q.id) && !roadTechs.has(q.id)) warn(`tech "${q.id}"`, "does nothing: no effects and nothing requires it"); });
        resources.forEach(r => { if (!used.has(r.id)) warn(`resource "${r.id}"`, "dead end: nothing consumes it (no job input, building cost, land cost or population need)"); });
        buildings.forEach(b => { if (!(b.effects || []).length && !refB.has(b.id)) warn(`building "${b.id}"`, "does nothing: no effects and nothing requires it"); });

        // capacity: a cost above a resource's base cap needs something that raises that cap
        const checkCost = (cost, where, selfIds) => {
            for (const k in cost || {}) {
                if (!RES[k] || !(cost[k] > RES[k].cap)) continue;
                const givers = (capGivers[k] || []).concat(capGivers["*"] || []).filter(id => bldOk.has(id));
                if (!givers.length) err(where, `costs ${cost[k]} ${k} but its capacity is ${RES[k].cap} and no reachable building raises it`);
                else if (selfIds && givers.every(id => selfIds.includes(id))) err(where, `costs ${cost[k]} ${k} but capacity is ${RES[k].cap}; it is the only thing that raises that cap`);
            }
        };
        buildings.forEach(b => checkCost(b.cost, `building "${b.id}"`, [b.id]));
        if (L) checkCost(L.cost, "land", null);

        out.push({ level: "info", where: "summary", msg: `${resources.length} resources, ${jobs.length} jobs, ${buildings.length} buildings, ${deposits.length} deposits, ${techs.length} techs.` });
        return out;
    }

    root.validateGameData = validateGameData;
})(window);
