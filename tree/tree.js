"use strict";

(() => {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const DRAFT_KEY = "settlement_builder_draft";

    const LANES = [
        { id: "deposit",  prefix: "D:",  label: "Deposits",  color: "#94a3b8" },
        { id: "resource", prefix: "R:",  label: "Resources", color: "#d97706" },
        { id: "job",      prefix: "J:",  label: "Jobs",      color: "#60a5fa" },
        { id: "building", prefix: "B:",  label: "Buildings", color: "#34d399" },
        { id: "tech",     prefix: "T:",  label: "Techs",     color: "#a78bfa" },
        { id: "policy",   prefix: "P:",  label: "Policies",  color: "#f472b6" },
        { id: "tier",     prefix: "PT:", label: "Pop Tiers", color: "#38bdf8" }
    ];
    const LANE_BY_ID = Object.fromEntries(LANES.map((l, i) => [l.id, { ...l, index: i }]));

    const EDGE_TYPES = [
        { id: "unlock", label: "Unlocks",        color: "#d97706", dash: "6 4",     defaultOn: true },
        { id: "flow",   label: "Production I/O", color: "#34d399", dash: "",        defaultOn: true },
        { id: "source", label: "Deposit Source", color: "#8b949e", dash: "2 3",     defaultOn: true },
        { id: "need",   label: "Pop Needs",      color: "#38bdf8", dash: "6 3 2 3", defaultOn: true },
        { id: "cost",   label: "Build Costs",    color: "#f87171", dash: "",        defaultOn: false }
    ];
    const EDGE_BY_ID = Object.fromEntries(EDGE_TYPES.map(e => [e.id, e]));

    const DOMAINS = [
        { id: "all",          label: "All" },
        { id: "food",         label: "Food & Farming" },
        { id: "construction", label: "Construction" },
        { id: "metallurgy",   label: "Mining & Metals" },
        { id: "crafts",       label: "Crafts & Goods" },
        { id: "knowledge",    label: "Knowledge" },
        { id: "civic",        label: "Civic & Defence" },
        { id: "maritime",     label: "Maritime & Trade" }
    ];
    const DOMAIN_LABEL = Object.fromEntries(DOMAINS.map(d => [d.id, d.label]));

    const DOMAIN_SEEDS = {
        food: [
            "food", "flour", "bread", "ale", "cheese", "honey", "wine", "salt",
            "forager", "farmer", "fisher", "hunter", "orchardist", "miller", "baker",
            "brewer", "dairyman", "beekeeper", "vintner", "deep_sea_fisher", "salter",
            "farm", "fishing_hut", "granary", "cellar", "smokehouse", "hunting_lodge",
            "orchard", "mill", "bakery", "brewery", "dairy_farm", "apiary", "vineyard",
            "silo", "tavern", "crop_rotation", "arboriculture", "iron_plough", "milling",
            "baking", "brewing", "beekeeping", "viticulture", "dairying", "three_field",
            "horse_collar", "hunting", "brine_curing", "salt_working", "salt_pans",
            "self_reliance", "state_granaries", "grand_feasts", "fine_food", "table",
            "fishery", "game", "bees", "rocksalt"
        ],
        construction: [
            "wood", "stone", "clay", "planks", "bricks", "limestone", "cutstone",
            "marble", "tiles", "sand", "glass", "nails", "furniture",
            "woodcutter", "miner", "clay_digger", "sawyer", "brickmaker",
            "limestone_miner", "stonecutter", "tilemaker", "marble_quarrier",
            "sand_digger", "glassblower", "carpenter",
            "hut", "storehouse", "cabin", "kiln", "stonehouse", "townhouse",
            "cob_cottage", "manor", "mason_yard", "warehouse", "tile_works",
            "glassworks", "carpenters_shop", "sawmill", "half_timbered_house",
            "tiled_house", "merchant_house", "carters_yard",
            "forestry", "masonry", "stonecutting", "urban_planning", "kiln_efficiency",
            "carpentry", "sawmilling", "glassmaking", "roof_tiles", "mathematics",
            "architecture", "civic_works", "storehouse_science", "sand_washing", "surveying",
            "forest", "quarry", "claypit", "limestone_bed", "sandpit", "marble_vein",
            "roofing", "furnishings", "stonework", "land_grants", "open_settlement",
            "closed_gates"
        ],
        metallurgy: [
            "iron", "coal", "tools", "charcoal", "copper", "tin", "bronze",
            "lead", "silver", "gold", "steel",
            "iron_miner", "collier", "blacksmith", "charcoal_burner", "copper_miner",
            "tin_miner", "bronzesmith", "lead_miner", "silver_miner", "gold_miner",
            "steelmaker", "nailsmith",
            "foundry", "charcoal_kiln", "bronze_works", "steelworks", "blast_furnace",
            "metallurgy", "prospecting", "bronze_working", "bronze_tools",
            "charcoal_burning", "mineral_lore", "assaying", "steel_making", "deep_mining",
            "ironvein", "copperseam", "tinseam", "leadseam", "silverseam", "goldseam",
            "comforts", "wheels"
        ],
        crafts: [
            "flax", "cloth", "hides", "leather", "wool", "rope", "pottery", "wax",
            "candles", "dye", "dyed_cloth", "clothes", "jewellery", "barrels", "carts",
            "flax_farmer", "weaver", "trapper", "tanner", "shepherd", "spinner",
            "ropemaker", "potter", "wax_harvester", "chandler", "dye_grower", "dyer",
            "tailor", "goldsmith", "cooper", "wheelwright",
            "flax_field", "loom_house", "trappers_hut", "tannery", "sheep_pasture",
            "spinnery", "rope_walk", "pottery_works", "chandlery", "dye_field",
            "dyehouse", "tailors_shop", "goldsmiths", "cooperage", "wheelwright",
            "weaving", "pottery", "animal_husbandry", "ropemaking", "tanning", "dyeing",
            "tailoring", "goldsmithing", "fine_tanning", "gold_refining",
            "furbearers", "wax_combs", "clothing", "household", "craft", "light",
            "wardrobe", "finery", "guild_charters", "apprenticeship", "piecework"
        ],
        knowledge: [
            "knowledge", "parchment", "paper", "books",
            "scholar", "student", "scribe", "senior_scholar", "papermaker", "printer",
            "professor", "alchemist", "astronomer",
            "library", "scriptorium", "academy", "paper_mill", "printing_press",
            "university", "observatory", "alchemist_lab", "schoolhouse",
            "amphitheatre", "monument",
            "writing", "parchment_making", "scholarship", "papermaking", "printing",
            "schooling", "universities", "astronomy", "alchemy", "performing_arts",
            "sculpture", "higher_learning", "arts_and_letters",
            "oral_tradition", "scribal_schools", "universal_schooling",
            "printing_licences", "censorship", "open_libraries", "patronage_of_arts",
            "letters", "bookshelf"
        ],
        civic: [
            "herbs", "medicine", "herbalist", "apothecary",
            "well", "healers_hut", "shrine", "festival_ground", "barracks",
            "palisade", "watchtower", "guardhouse", "town_hall", "courthouse",
            "temple", "bathhouse", "aqueduct", "hospital",
            "rites", "festivals", "herbalism", "law", "civic_architecture",
            "watch_and_ward", "militia_drill", "priesthood", "bathing", "hydraulics",
            "hospitals", "vigilance",
            "forced_labour", "rest_days", "festival_calendar", "almshouses",
            "tied_labour", "state_religion", "religious_tolerance", "public_health",
            "watch_duty", "curfew", "militia_levy", "standing_army", "fortified_towns"
        ],
        maritime: [
            "coins", "minter",
            "stone_trader", "clay_trader", "iron_trader", "salt_trader", "copper_trader",
            "grain_copper_factor", "grain_tin_factor", "grain_sand_factor",
            "tin_trader", "lead_trader", "silver_trader", "gold_trader", "marble_trader",
            "market", "mint", "treasury", "harbour", "landing", "townhall",
            "navalyard", "deepport",
            "bartering", "coinage", "seafaring", "navigation",
            "free_trade", "mercantilism", "tax_farming", "workers_guilds", "coinpurse"
        ]
    };

    const ID_TO_DOMAIN = {};
    for (const [dom, ids] of Object.entries(DOMAIN_SEEDS)) {
        ids.forEach(id => {
            if (!ID_TO_DOMAIN[id]) ID_TO_DOMAIN[id] = dom;
        });
    }

    const NODE_W = 172;
    const NODE_H = 44;
    const STEP_Y = 58;
    const LANE_PAD_L = 18;
    const LANE_PAD_R = 54; // intra-lane vertical routing channel
    const GUTTER_W = 54;   // space between lanes
    const COL_W = LANE_PAD_L + NODE_W + LANE_PAD_R + GUTTER_W;
    const TOP_PAD = 46;

    const $ = id => document.getElementById(id);

    const state = {
        gameData: null,
        showDraft: false,
        nodes: {},
        edges: [],
        outAdj: {},
        inAdj: {},
        visibleLanes: new Set(LANES.map(l => l.id)),
        visibleEdges: new Set(EDGE_TYPES.filter(e => e.defaultOn).map(e => e.id)),
        domain: "all",
        selectedKey: null,
        hoveredKey: null,
        isolateMode: false,
        inspectorOpen: true,
        view: { x: 24, y: 20, scale: 1 },
        renderData: null,
        domRefs: { nodes: {}, edges: [] },
        searchMatches: [],
        searchActiveIdx: -1
    };

    function svgEl(tag, attrs = {}, ...kids) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (v !== undefined && v !== null) el.setAttribute(k, String(v));
        }
        for (const kid of kids) {
            if (kid) el.append(kid);
        }
        return el;
    }

    function htmlEl(tag, cls, text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text !== undefined) el.textContent = text;
        return el;
    }

    function condRefs(cond, out = []) {
        if (!cond) return out;
        if (Array.isArray(cond.all)) cond.all.forEach(c => condRefs(c, out));
        if (Array.isArray(cond.any)) cond.any.forEach(c => condRefs(c, out));
        if (cond.resource !== undefined) out.push("R:" + cond.resource);
        if (cond.tech !== undefined) out.push("T:" + cond.tech);
        if (cond.building !== undefined) out.push("B:" + cond.building);
        if (cond.policy !== undefined) out.push("P:" + cond.policy);
        return out;
    }

    function getDisplayName(node) {
        return node.item.name || node.item.id;
    }

    function getIcon(node) {
        if (node.item.icon) return node.item.icon;
        if (node.kind === "deposit") return "⛰️";
        if (node.kind === "job") return "🧑‍🔧";
        return "";
    }

    function getResourceName(id) {
        const n = state.nodes["R:" + id];
        return n ? getDisplayName(n) : id;
    }

    function formatAmountMap(map, suffix = "") {
        return Object.entries(map || {}).map(([k, v]) => `${v} ${getResourceName(k)}${suffix}`);
    }

    function formatEffect(eff) {
        if (!eff || !eff.type) return "";
        const val = eff.value;
        if (eff.type === "housing") return `+${val} housing`;
        if (eff.type === "capacity") {
            const target = eff.resource === "*" ? "all stockpiles" : getResourceName(eff.resource);
            return `+${val} ${target} capacity`;
        }
        if (eff.type === "outputMult") return `+${Math.round(val * 100)}% ${getResourceName(eff.resource)} output`;
        if (eff.type === "output") return `${val >= 0 ? "+" : ""}${Math.round(val * 100)}% overall output`;
        if (eff.type === "growth") return `${val >= 0 ? "+" : ""}${Math.round(val * 100)}% pop growth`;
        if (eff.type === "gauge") {
            const gNames = { happiness: "Contentment", health: "Health", security: "Security", culture: "Culture" };
            const sign = val >= 0 ? "+" : "";
            return `${sign}${Math.round(val * 100)}% ${gNames[eff.resource] || eff.resource}`;
        }
        if (eff.type === "preserve") return `Slows ${getResourceName(eff.resource)} spoilage (${val}x)`;
        if (eff.type === "depot") return "Acts as hauling depot";
        if (eff.type === "port") return `Colony reach: ${val} water tiles`;
        if (eff.type === "berths") return `+${val} ${eff.pool} berths`;
        return `${eff.type}${eff.resource ? " " + eff.resource : ""}: ${val}`;
    }

    function classifyDomain(kind, item) {
        if (kind === "policy") {
            if (item.group === "defence") return "civic";
            if (item.group === "learning") return "knowledge";
            if (item.group === "settlement") return "construction";
        }
        if (ID_TO_DOMAIN[item.id]) return ID_TO_DOMAIN[item.id];
        if (kind === "deposit" && item.resource && ID_TO_DOMAIN[item.resource]) {
            return ID_TO_DOMAIN[item.resource];
        }
        return null;
    }

    function buildGraph(G) {
        const nodes = {};
        const edges = [];
        const seenEdges = new Set();

        const addList = (kind, list) => {
            (list || []).forEach((item, idx) => {
                const key = LANE_BY_ID[kind].prefix + item.id;
                nodes[key] = {
                    key,
                    kind,
                    laneIndex: LANE_BY_ID[kind].index,
                    item,
                    order: idx,
                    depth: 0,
                    domain: classifyDomain(kind, item) || "crafts"
                };
            });
        };

        addList("deposit", G.deposits);
        addList("resource", G.resources);
        addList("job", G.jobs);
        addList("building", G.buildings);
        addList("tech", G.techs);
        addList("policy", G.policies);
        addList("tier", G.pop && G.pop.tiers);

        const addEdge = (a, b, t, meta = null) => {
            if (!nodes[a] || !nodes[b] || a === b) return;
            const sig = `${a}|${b}|${t}`;
            if (seenEdges.has(sig)) return;
            seenEdges.add(sig);
            edges.push({ a, b, t, meta });
        };

        Object.values(nodes).forEach(n => {
            const x = n.item;
            condRefs(x.requires).forEach(reqKey => addEdge(reqKey, n.key, "unlock"));

            if (n.kind === "resource" && x.manualDeposit) {
                addEdge("D:" + x.manualDeposit, n.key, "source");
            }
            if (n.kind === "job") {
                if (x.deposit) addEdge("D:" + x.deposit, n.key, "source");
                if (x.slots && x.slots.building) addEdge("B:" + x.slots.building, n.key, "unlock");
                Object.entries(x.inputs || {}).forEach(([res, amt]) => addEdge("R:" + res, n.key, "flow", { amount: amt, unit: "/s" }));
                Object.entries(x.outputs || {}).forEach(([res, amt]) => addEdge(n.key, "R:" + res, "flow", { amount: amt, unit: "/s" }));
            }
            if (n.kind === "building" || n.kind === "tech" || n.kind === "policy") {
                Object.entries(x.cost || {}).forEach(([res, amt]) => addEdge("R:" + res, n.key, "cost", { amount: amt }));
            }
            if (n.kind === "tier") {
                Object.entries(x.needs || {}).forEach(([res, amt]) => addEdge("R:" + res, n.key, "need", { amount: amt, unit: "/s" }));
            }
        });

        // Propagate domain for any unclassified builder-draft item
        Object.values(nodes).forEach(n => {
            if (!classifyDomain(n.kind, n.item)) {
                const parentEdge = edges.find(e => e.b === n.key && e.t !== "cost");
                if (parentEdge && nodes[parentEdge.a]) {
                    n.domain = nodes[parentEdge.a].domain;
                }
            }
        });

        // Cycle-safe topological depth from structural edges only (ignore cost edges)
        const outAdj = {};
        const inAdj = {};
        Object.keys(nodes).forEach(k => {
            outAdj[k] = [];
            inAdj[k] = [];
        });
        edges.forEach(e => {
            outAdj[e.a].push(e);
            inAdj[e.b].push(e);
        });

        const dfsState = {};
        const backEdges = new Set();
        const walk = k => {
            dfsState[k] = 1;
            outAdj[k].forEach(e => {
                if (e.t === "cost") return;
                if (dfsState[e.b] === 1) backEdges.add(e);
                else if (!dfsState[e.b]) walk(e.b);
            });
            dfsState[k] = 2;
        };
        LANES.forEach(l => {
            Object.values(nodes).forEach(n => {
                if (n.kind === l.id && !dfsState[n.key]) walk(n.key);
            });
        });

        const maxIter = Object.keys(nodes).length;
        for (let i = 0; i < maxIter; i++) {
            let changed = false;
            edges.forEach(e => {
                if (e.t === "cost" || backEdges.has(e)) return;
                if (nodes[e.a].depth + 1 > nodes[e.b].depth) {
                    nodes[e.b].depth = nodes[e.a].depth + 1;
                    changed = true;
                }
            });
            if (!changed) break;
        }

        state.nodes = nodes;
        state.edges = edges;
        state.outAdj = outAdj;
        state.inAdj = inAdj;
    }

    function traceSubgraph(startKey) {
        const keep = new Set([startKey]);
        // Walk upstream and downstream across structural edges + immediate cost inputs of startKey
        const bfs = (adjMap, keyProp) => {
            const seen = new Set([startKey]);
            const queue = [startKey];
            while (queue.length) {
                const cur = queue.shift();
                (adjMap[cur] || []).forEach(e => {
                    if (e.t === "cost") return;
                    const next = e[keyProp];
                    if (!seen.has(next)) {
                        seen.add(next);
                        queue.push(next);
                    }
                });
            }
            seen.forEach(k => keep.add(k));
        };
        bfs(state.outAdj, "b");
        bfs(state.inAdj, "a");

        // Also include direct build/research cost resources of the selected node
        (state.inAdj[startKey] || []).forEach(e => {
            if (e.t === "cost") keep.add(e.a);
        });
        return keep;
    }

    function getOneHop(key) {
        const keep = new Set([key]);
        (state.outAdj[key] || []).forEach(e => {
            if (isEdgeRendered(e, key)) keep.add(e.b);
        });
        (state.inAdj[key] || []).forEach(e => {
            if (isEdgeRendered(e, key)) keep.add(e.a);
        });
        return keep;
    }

    function isEdgeRendered(e, focusKey) {
        if (e.t === "cost") {
            return state.visibleEdges.has("cost") || (focusKey && e.b === focusKey);
        }
        return state.visibleEdges.has(e.t);
    }

    function getActiveNodeSet() {
        const allKeys = Object.keys(state.nodes);
        if (state.isolateMode && state.selectedKey && state.nodes[state.selectedKey]) {
            const chain = traceSubgraph(state.selectedKey);
            return {
                active: new Set([...chain].filter(k => state.visibleLanes.has(state.nodes[k].kind))),
                context: new Set()
            };
        }

        if (state.domain === "all") {
            return {
                active: new Set(allKeys.filter(k => state.visibleLanes.has(state.nodes[k].kind))),
                context: new Set()
            };
        }

        const primary = new Set(
            allKeys.filter(k => state.nodes[k].domain === state.domain && state.visibleLanes.has(state.nodes[k].kind))
        );
        const context = new Set();
        // Include direct 1-hop structural prerequisites/outputs as subdued context so chains stay intact
        primary.forEach(k => {
            (state.inAdj[k] || []).forEach(e => {
                if (e.t !== "cost" && !primary.has(e.a) && state.visibleLanes.has(state.nodes[e.a].kind)) {
                    context.add(e.a);
                }
            });
            (state.outAdj[k] || []).forEach(e => {
                if (e.t !== "cost" && !primary.has(e.b) && state.visibleLanes.has(state.nodes[e.b].kind)) {
                    context.add(e.b);
                }
            });
        });

        const combined = new Set([...primary, ...context]);
        return { active: combined, context, primary };
    }

    function computeLayout() {
        const { active, context, primary } = getActiveNodeSet();
        const visibleLanes = LANES.filter(l => state.visibleLanes.has(l.id));
        const lanePos = Object.fromEntries(visibleLanes.map((l, idx) => [l.id, idx]));

        const byLane = {};
        visibleLanes.forEach(l => { byLane[l.id] = []; });
        active.forEach(k => {
            const n = state.nodes[k];
            if (byLane[n.kind]) byLane[n.kind].push(n);
        });

        // Initial sort by depth, then data order
        visibleLanes.forEach(l => {
            byLane[l.id].sort((a, b) => a.depth - b.depth || a.order - b.order);
        });

        // Normalized rank coordinate [0..1] per node for barycenter passes
        const normRank = {};
        const updateNormRanks = () => {
            visibleLanes.forEach(l => {
                const list = byLane[l.id];
                const denom = Math.max(1, list.length - 1);
                list.forEach((n, i) => {
                    normRank[n.key] = list.length === 1 ? 0.5 : i / denom;
                });
            });
        };
        updateNormRanks();

        const activeEdges = state.edges.filter(e =>
            active.has(e.a) &&
            active.has(e.b) &&
            e.t !== "cost" &&
            state.visibleEdges.has(e.t)
        );

        const nbrs = {};
        active.forEach(k => { nbrs[k] = []; });
        activeEdges.forEach(e => {
            nbrs[e.a].push(e.b);
            nbrs[e.b].push(e.a);
        });

        // 4 alternating barycenter passes to pull connected nodes into horizontal alignment
        for (let pass = 0; pass < 4; pass++) {
            const dir = pass % 2 === 0 ? visibleLanes : [...visibleLanes].reverse();
            dir.forEach(l => {
                const list = byLane[l.id];
                if (list.length <= 1) return;
                const score = {};
                list.forEach(n => {
                    const ns = nbrs[n.key];
                    if (!ns.length) {
                        score[n.key] = normRank[n.key] + n.depth * 0.02;
                    } else {
                        const avg = ns.reduce((sum, nk) => sum + normRank[nk], 0) / ns.length;
                        score[n.key] = avg * 0.85 + Math.min(1, n.depth / 12) * 0.15;
                    }
                });
                list.sort((a, b) => score[a.key] - score[b.key] || a.depth - b.depth || a.order - b.order);
                updateNormRanks();
            });
        }

        // Assign concrete pixel positions
        const coords = {};
        let maxY = TOP_PAD + 120;
        visibleLanes.forEach((l, li) => {
            const baseX = 20 + li * COL_W + LANE_PAD_L;
            const list = byLane[l.id];
            let curY = TOP_PAD;
            list.forEach(n => {
                coords[n.key] = {
                    x: baseX,
                    y: curY,
                    laneCol: li
                };
                curY += STEP_Y;
            });
            if (curY > maxY) maxY = curY;
        });

        // Collect all edges that may be displayed (including selected node's cost edges)
        const focusKey = state.selectedKey && active.has(state.selectedKey) ? state.selectedKey : null;
        const renderEdges = state.edges.filter(e =>
            active.has(e.a) &&
            active.has(e.b) &&
            isEdgeRendered(e, focusKey)
        );

        // Compute deterministic port offsets so edges leaving/entering the same node don't pile on 1 line
        const outPorts = {};
        const inPorts = {};
        renderEdges.forEach((e, idx) => {
            e._idx = idx;
            (outPorts[e.a] = outPorts[e.a] || []).push(e);
            (inPorts[e.b] = inPorts[e.b] || []).push(e);
        });

        Object.values(outPorts).forEach(list => {
            list.sort((e1, e2) => coords[e1.b].y - coords[e2.b].y);
            list.forEach((e, i) => {
                const frac = (i + 1) / (list.length + 1);
                e._y1Off = 7 + frac * (NODE_H - 14);
            });
        });
        Object.values(inPorts).forEach(list => {
            list.sort((e1, e2) => coords[e1.a].y - coords[e2.a].y);
            list.forEach((e, i) => {
                const frac = (i + 1) / (list.length + 1);
                e._y2Off = 7 + frac * (NODE_H - 14);
            });
        });

        // Track slot for same-lane vertical edges so they route cleanly in the lane's right-side channel
        const laneTrackCount = {};
        renderEdges.forEach(e => {
            const ca = coords[e.a], cb = coords[e.b];
            if (ca.laneCol === cb.laneCol) {
                const c = ca.laneCol;
                laneTrackCount[c] = (laneTrackCount[c] || 0) + 1;
                e._track = laneTrackCount[c] - 1;
            }
        });

        const totalW = Math.max(400, 20 + visibleLanes.length * COL_W + 24);
        const totalH = maxY + 32;

        return {
            active,
            context,
            primary,
            visibleLanes,
            lanePos,
            byLane,
            coords,
            renderEdges,
            totalW,
            totalH
        };
    }

    function buildEdgePath(e, coords) {
        const ca = coords[e.a];
        const cb = coords[e.b];
        const y1 = ca.y + (e._y1Off || NODE_H / 2);
        const y2 = cb.y + (e._y2Off || NODE_H / 2);

        // Same-lane edge: route cleanly through the right-hand intra-lane gutter so it never crosses node cards
        if (ca.laneCol === cb.laneCol) {
            const xRight = ca.x + NODE_W;
            const channelOffset = 14 + ((e._track || 0) % 6) * 6;
            const cx = xRight + channelOffset;
            const r = Math.min(10, Math.abs(y2 - y1) / 3);
            if (Math.abs(y2 - y1) < 2) {
                return `M${xRight},${y1} L${cx},${y1}`;
            }
            const dir = y2 > y1 ? 1 : -1;
            return [
                `M${xRight},${y1}`,
                `L${cx - r},${y1}`,
                `Q${cx},${y1} ${cx},${y1 + dir * r}`,
                `L${cx},${y2 - dir * r}`,
                `Q${cx},${y2} ${cx - r},${y2}`,
                `L${xRight + 2},${y2}`
            ].join(" ");
        }

        // Forward cross-lane
        if (cb.laneCol > ca.laneCol) {
            const x1 = ca.x + NODE_W;
            const x2 = cb.x - 2;
            const span = cb.laneCol - ca.laneCol;
            if (span === 1) {
                const dx = Math.max(26, (x2 - x1) * 0.45);
                return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
            }
            // Skip-lane arc: route cleanly along the nearest inter-row gap (between nodes) when crossing intermediate lanes
            const rowIdx = Math.max(-1, Math.round(((y1 + y2) / 2 - TOP_PAD - NODE_H / 2) / STEP_Y));
            const rowGapY = TOP_PAD + rowIdx * STEP_Y + NODE_H + 7;
            const laneExitX = x1 + 22;
            const laneEntryX = x2 - 22;
            return `M${x1},${y1} C${laneExitX},${y1} ${laneExitX},${rowGapY} ${(x1 + x2) / 2},${rowGapY} C${laneEntryX},${rowGapY} ${laneEntryX},${y2} ${x2},${y2}`;
        }

        // Backward cross-lane (e.g. Building -> Job, or Tech -> Job)
        const x1 = ca.x;
        const x2 = cb.x + NODE_W + 2;
        const span = ca.laneCol - cb.laneCol;
        if (span === 1) {
            const dx = Math.max(26, (x1 - x2) * 0.45);
            return `M${x1},${y1} C${x1 - dx},${y1} ${x2 + dx},${y2} ${x2},${y2}`;
        }
        const rowIdx = Math.max(-1, Math.round(((y1 + y2) / 2 - TOP_PAD - NODE_H / 2) / STEP_Y));
        const rowGapY = TOP_PAD + rowIdx * STEP_Y + NODE_H + 7;
        const laneExitX = x1 - 22;
        const laneEntryX = x2 + 22;
        return `M${x1},${y1} C${laneExitX},${y1} ${laneExitX},${rowGapY} ${(x1 + x2) / 2},${rowGapY} C${laneEntryX},${rowGapY} ${laneEntryX},${y2} ${x2},${y2}`;
    }

    function getNodeSubtitle(n) {
        const x = n.item;
        if (n.kind === "deposit") return `${x.perTile} ${getResourceName(x.resource)} · ${x.regrow ? "regrows" : "finite"}`;
        if (n.kind === "resource") return `Cap ${x.cap}${x.manual ? " · hand" : ""}`;
        if (n.kind === "job") {
            const outs = Object.entries(x.outputs || {}).map(([k, v]) => `+${v} ${getResourceName(k)}/s`);
            return outs[0] || (x.surplusOnly ? "Market trade" : "Worker");
        }
        if (n.kind === "building") {
            if (x.effects && x.effects.length) return formatEffect(x.effects[0]);
            return "Production";
        }
        if (n.kind === "tech") return x.repeat ? "Repeatable tech" : `Tier ${n.depth}`;
        if (n.kind === "policy") {
            const grp = (state.gameData.policyGroups || []).find(g => g.id === x.group);
            return grp ? grp.name : x.group;
        }
        if (n.kind === "tier") {
            const era = x.minEra !== undefined && state.gameData.eras ? state.gameData.eras[x.minEra] : null;
            return era ? `${era.name} era` : "Settler need";
        }
        return "";
    }

    function truncate(str, max) {
        return str.length > max ? str.slice(0, max - 1) + "…" : str;
    }

    function renderGraph() {
        const layout = computeLayout();
        state.renderData = layout;
        state.domRefs = { nodes: {}, edges: [] };

        const svg = $("tree-svg");
        svg.replaceChildren();

        // Arrowhead markers
        const defs = svgEl("defs");
        EDGE_TYPES.forEach(et => {
            const marker = svgEl("marker", {
                id: `arrow-${et.id}`,
                viewBox: "0 0 10 10",
                refX: "8",
                refY: "5",
                markerWidth: "5",
                markerHeight: "5",
                orient: "auto-start-reverse"
            }, svgEl("path", { d: "M 0 1.5 L 9 5 L 0 8.5 z", fill: et.color }));
            defs.append(marker);
        });
        svg.append(defs);

        const viewport = svgEl("g", { id: "svg-viewport" });

        // Lane columns
        layout.visibleLanes.forEach((l, li) => {
            const x = 20 + li * COL_W;
            const count = (layout.byLane[l.id] || []).length;
            viewport.append(
                svgEl("rect", {
                    x,
                    y: 0,
                    width: COL_W - GUTTER_W + 24,
                    height: layout.totalH,
                    rx: 6,
                    fill: li % 2 === 0 ? "#10141c" : "#0d1016"
                }),
                Object.assign(svgEl("text", {
                    x: x + LANE_PAD_L,
                    y: 26,
                    fill: l.color,
                    class: "lane-label"
                }), { textContent: l.label.toUpperCase() }),
                Object.assign(svgEl("text", {
                    x: x + LANE_PAD_L + NODE_W,
                    y: 26,
                    "text-anchor": "end",
                    class: "lane-count"
                }), { textContent: `${count}` })
            );
        });

        // Edges layer
        const edgeLayer = svgEl("g", { id: "edge-layer" });
        const costLabelLayer = svgEl("g", { id: "cost-label-layer" });

        layout.renderEdges.forEach((e, idx) => {
            const et = EDGE_BY_ID[e.t];
            const d = buildEdgePath(e, layout.coords);
            const isSkip = Math.abs(layout.coords[e.b].laneCol - layout.coords[e.a].laneCol) > 1;
            const baseOpacity = e.t === "cost" ? 0.85 : (isSkip ? 0.22 : 0.42);
            const path = svgEl("path", {
                d,
                stroke: et.color,
                "stroke-width": e.t === "cost" ? 2 : 1.5,
                "stroke-dasharray": et.dash,
                "marker-end": `url(#arrow-${e.t})`,
                opacity: baseOpacity,
                class: "edge-path"
            });
            path._baseOpacity = baseOpacity;
            path._edge = e;
            path.addEventListener("mouseenter", () => {
                if (!state.selectedKey) {
                    const na = state.nodes[e.a], nb = state.nodes[e.b];
                    setStatus(`${getDisplayName(na)} → ${getDisplayName(nb)} (${et.label})`);
                }
            });
            path.addEventListener("click", ev => {
                ev.stopPropagation();
                selectNode(e.b === state.selectedKey ? e.a : e.b);
            });
            edgeLayer.append(path);
            state.domRefs.edges[idx] = path;

            // Show explicit cost amounts on the selected node's incoming cost edges
            if (e.t === "cost" && state.selectedKey && e.b === state.selectedKey && e.meta && e.meta.amount !== undefined) {
                const ca = layout.coords[e.a];
                const cb = layout.coords[e.b];
                const mx = cb.laneCol > ca.laneCol ? cb.x - 24 : (cb.laneCol < ca.laneCol ? cb.x + NODE_W + 24 : cb.x + NODE_W + 28);
                const my = cb.y + (e._y2Off || NODE_H / 2);
                const txt = `${e.meta.amount}`;
                const w = txt.length * 6.5 + 10;
                costLabelLayer.append(
                    svgEl("rect", { x: mx - w / 2, y: my - 9, width: w, height: 18, rx: 4, class: "edge-label-bg" }),
                    Object.assign(svgEl("text", { x: mx, y: my + 3.5, "text-anchor": "middle", class: "edge-label-text" }), { textContent: txt })
                );
            }
        });
        viewport.append(edgeLayer);

        // Nodes layer
        const nodeLayer = svgEl("g", { id: "node-layer" });
        layout.visibleLanes.forEach(l => {
            (layout.byLane[l.id] || []).forEach(n => {
                const pos = layout.coords[n.key];
                const isContext = layout.context.has(n.key);
                const icon = getIcon(n);
                const rawTitle = (icon ? icon + " " : "") + getDisplayName(n);
                const title = truncate(rawTitle, 20);
                const sub = truncate(getNodeSubtitle(n), 24);

                const g = svgEl("g", {
                    class: "node-group" + (state.selectedKey === n.key ? " selected" : ""),
                    transform: `translate(${pos.x},${pos.y})`,
                    opacity: isContext ? 0.55 : 1
                },
                    svgEl("rect", {
                        width: NODE_W,
                        height: NODE_H,
                        rx: 6,
                        stroke: l.color,
                        class: "node-card"
                    }),
                    Object.assign(svgEl("text", { x: 10, y: 18, class: "node-title" }), { textContent: title }),
                    Object.assign(svgEl("text", { x: 10, y: 34, class: "node-sub" }), { textContent: sub })
                );

                g._baseOpacity = isContext ? 0.55 : 1;
                g.addEventListener("mouseenter", () => handleNodeHover(n.key));
                g.addEventListener("mouseleave", () => handleNodeHover(null));
                g.addEventListener("click", ev => {
                    ev.stopPropagation();
                    selectNode(n.key);
                });

                nodeLayer.append(g);
                state.domRefs.nodes[n.key] = g;
            });
        });
        viewport.append(nodeLayer);
        viewport.append(costLabelLayer);
        svg.append(viewport);

        applyTransform();
        applyHighlight();
        updateBanner(layout);
        updateLaneCounts(layout);
    }

    function applyHighlight() {
        const layout = state.renderData;
        if (!layout) return;

        let focusSet = null;
        let activeKey = null;

        if (state.selectedKey && layout.active.has(state.selectedKey)) {
            activeKey = state.selectedKey;
            focusSet = traceSubgraph(state.selectedKey);
        } else if (state.hoveredKey && layout.active.has(state.hoveredKey)) {
            activeKey = state.hoveredKey;
            focusSet = getOneHop(state.hoveredKey);
        }

        Object.entries(state.domRefs.nodes).forEach(([k, g]) => {
            g.classList.toggle("selected", k === state.selectedKey);
            if (!focusSet) {
                g.setAttribute("opacity", g._baseOpacity);
            } else {
                g.setAttribute("opacity", focusSet.has(k) ? 1 : 0.14);
            }
        });

        state.domRefs.edges.forEach(p => {
            if (!p) return;
            const e = p._edge;
            if (!focusSet) {
                p.setAttribute("opacity", p._baseOpacity);
                p.setAttribute("stroke-width", e.t === "cost" ? 2 : 1.5);
            } else {
                const inChain = focusSet.has(e.a) && focusSet.has(e.b);
                const direct = activeKey && (e.a === activeKey || e.b === activeKey);
                p.setAttribute("opacity", direct ? 1 : (inChain ? 0.78 : 0.04));
                p.setAttribute("stroke-width", direct ? 2.4 : (inChain ? 1.8 : 1.2));
            }
        });
    }

    function handleNodeHover(key) {
        state.hoveredKey = key;
        if (!state.selectedKey) {
            applyHighlight();
            if (key && state.nodes[key]) {
                const n = state.nodes[key];
                setStatus(`${getDisplayName(n)} · ${LANE_BY_ID[n.kind].label} · ${DOMAIN_LABEL[n.domain]} — click to inspect chain & costs`);
            } else {
                setDefaultStatus();
            }
        }
    }

    function selectNode(key, center = false) {
        if (key && state.selectedKey === key && !center) {
            state.selectedKey = null;
            if (state.isolateMode) {
                state.isolateMode = false;
            }
        } else {
            state.selectedKey = key;
        }
        $("isolate-btn").disabled = !state.selectedKey;
        $("isolate-btn").classList.toggle("btn-active", state.isolateMode);
        $("isolate-btn").textContent = state.isolateMode ? "Show Full Tree" : "Isolate Chain";

        // Re-render so the selected node's incoming cost edges & labels appear dynamically
        renderGraph();
        renderInspector();
        if (center && state.selectedKey) {
            centerOnNode(state.selectedKey);
        } else if (state.isolateMode && state.selectedKey) {
            fitGraph();
        }
        setDefaultStatus();
    }

    function toggleIsolate() {
        if (!state.selectedKey) return;
        state.isolateMode = !state.isolateMode;
        $("isolate-btn").classList.toggle("btn-active", state.isolateMode);
        $("isolate-btn").textContent = state.isolateMode ? "Show Full Tree" : "Isolate Chain";
        renderGraph();
        renderInspector();
        fitGraph();
    }

    function setDefaultStatus() {
        if (state.selectedKey && state.nodes[state.selectedKey]) {
            const n = state.nodes[state.selectedKey];
            const chain = traceSubgraph(n.key);
            setStatus(`Selected: ${getDisplayName(n)} · ${chain.size} connected nodes in chain`);
            return;
        }
        const total = state.renderData ? state.renderData.active.size : Object.keys(state.nodes).length;
        setStatus(`Showing ${total} nodes · Drag to pan, scroll to zoom, click any node to trace & view costs`);
    }

    function setStatus(msg) {
        $("canvas-status").textContent = msg;
    }

    function updateBanner(layout) {
        const banner = $("canvas-banner");
        if (state.isolateMode && state.selectedKey && state.nodes[state.selectedKey]) {
            const n = state.nodes[state.selectedKey];
            $("banner-text").textContent = `Isolated chain for ${getDisplayName(n)} (${layout.active.size} nodes)`;
            $("banner-clear").textContent = "Show Full Tree";
            banner.hidden = false;
        } else if (state.domain !== "all") {
            $("banner-text").textContent = `Domain: ${DOMAIN_LABEL[state.domain]} (${layout.primary ? layout.primary.size : layout.active.size} primary · ${layout.context.size} linked)`;
            $("banner-clear").textContent = "Show All Domains";
            banner.hidden = false;
        } else {
            banner.hidden = true;
        }
    }

    function updateLaneCounts(layout) {
        LANES.forEach(l => {
            const badge = document.getElementById(`lane-count-${l.id}`);
            if (badge) {
                badge.textContent = layout.byLane[l.id] ? `${layout.byLane[l.id].length}` : "0";
            }
        });
    }

    /* Viewport Pan & Zoom */
    function applyTransform() {
        const vp = document.getElementById("svg-viewport");
        if (vp) {
            vp.setAttribute("transform", `translate(${state.view.x.toFixed(1)}, ${state.view.y.toFixed(1)}) scale(${state.view.scale.toFixed(4)})`);
        }
        $("zoom-pct").textContent = `${Math.round(state.view.scale * 100)}%`;
    }

    function fitGraph() {
        const layout = state.renderData;
        if (!layout) return;
        const pane = $("canvas-pane").getBoundingClientRect();
        if (pane.width < 10 || pane.height < 10) return;

        const pad = 28;
        const sx = (pane.width - pad * 2) / layout.totalW;
        const sy = (pane.height - pad * 2) / layout.totalH;
        const scale = Math.max(0.22, Math.min(1.15, Math.min(sx, sy)));

        state.view.scale = scale;
        state.view.x = Math.max(12, (pane.width - layout.totalW * scale) / 2);
        state.view.y = Math.max(12, (pane.height - layout.totalH * scale) / 2);
        applyTransform();
    }

    function zoomAt(factor, clientX, clientY) {
        const svg = $("tree-svg");
        const rect = svg.getBoundingClientRect();
        const px = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
        const py = (clientY !== undefined ? clientY - rect.top : rect.height / 2);

        const prev = state.view.scale;
        const next = Math.max(0.18, Math.min(2.4, prev * factor));
        if (next === prev) return;

        const worldX = (px - state.view.x) / prev;
        const worldY = (py - state.view.y) / prev;
        state.view.scale = next;
        state.view.x = px - worldX * next;
        state.view.y = py - worldY * next;
        applyTransform();
    }

    function centerOnNode(key) {
        const layout = state.renderData;
        if (!layout || !layout.coords[key]) return;
        const pos = layout.coords[key];
        const pane = $("canvas-pane").getBoundingClientRect();
        const targetScale = Math.max(state.view.scale, 0.9);
        state.view.scale = Math.min(1.4, targetScale);
        state.view.x = pane.width / 2 - (pos.x + NODE_W / 2) * state.view.scale;
        state.view.y = pane.height / 2 - (pos.y + NODE_H / 2) * state.view.scale;
        applyTransform();
    }

    function wirePanZoom() {
        const svg = $("tree-svg");
        let dragging = false;
        let moved = false;
        let startX = 0, startY = 0, originX = 0, originY = 0;

        svg.addEventListener("pointerdown", ev => {
            if (ev.button !== 0) return;
            if (ev.target.closest(".node-group")) return;
            dragging = true;
            moved = false;
            startX = ev.clientX;
            startY = ev.clientY;
            originX = state.view.x;
            originY = state.view.y;
            svg.classList.add("panning");
            svg.setPointerCapture(ev.pointerId);
        });

        svg.addEventListener("pointermove", ev => {
            if (!dragging) return;
            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
            state.view.x = originX + dx;
            state.view.y = originY + dy;
            applyTransform();
        });

        svg.addEventListener("pointerup", ev => {
            if (!dragging) return;
            dragging = false;
            svg.classList.remove("panning");
            if (svg.hasPointerCapture(ev.pointerId)) svg.releasePointerCapture(ev.pointerId);
            if (!moved && ev.target === svg && state.selectedKey) {
                selectNode(null);
            }
        });

        svg.addEventListener("wheel", ev => {
            ev.preventDefault();
            const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
            zoomAt(factor, ev.clientX, ev.clientY);
        }, { passive: false });

        $("zoom-in-btn").onclick = () => zoomAt(1.22);
        $("zoom-out-btn").onclick = () => zoomAt(1 / 1.22);
        $("fit-btn").onclick = fitGraph;
        $("reset-view-btn").onclick = () => {
            state.domain = "all";
            state.isolateMode = false;
            state.selectedKey = null;
            state.visibleLanes = new Set(LANES.map(l => l.id));
            state.visibleEdges = new Set(EDGE_TYPES.filter(e => e.defaultOn).map(e => e.id));
            syncControlsUI();
            renderGraph();
            renderInspector();
            fitGraph();
            setDefaultStatus();
        };
    }

    /* Inspector Panel */
    function makeNodeLinkButton(key, subtext = "") {
        const n = state.nodes[key];
        if (!n) return htmlEl("span", "fact-val", key);
        const btn = htmlEl("button", "node-link");
        btn.type = "button";
        const icon = getIcon(n);
        const left = htmlEl("span", "", `${icon ? icon + " " : ""}${getDisplayName(n)}`);
        const right = htmlEl("span", "node-link-sub", subtext || LANE_BY_ID[n.kind].label);
        btn.append(left, right);
        btn.onclick = () => {
            // Ensure target's lane is visible and jump cleanly
            if (!state.visibleLanes.has(n.kind)) {
                state.visibleLanes.add(n.kind);
                syncControlsUI();
            }
            if (state.domain !== "all" && n.domain !== state.domain && !state.isolateMode) {
                state.domain = "all";
                syncControlsUI();
            }
            selectNode(key, true);
        };
        return btn;
    }

    function renderReqTree(cond, isRoot = true) {
        if (!cond) return null;
        if (cond.all || cond.any) {
            const list = htmlEl("ul", isRoot ? "req-tree root" : "req-tree");
            const opLabel = cond.all ? "All of:" : "Any of:";
            const items = cond.all || cond.any;
            const head = htmlEl("li");
            head.append(htmlEl("span", "req-op", opLabel));
            const sub = htmlEl("ul", "req-tree");
            items.forEach(c => {
                const li = renderReqTree(c, false);
                if (li) sub.append(li);
            });
            head.append(sub);
            list.append(head);
            return isRoot ? list : head;
        }
        const wrap = isRoot ? htmlEl("ul", "req-tree root") : null;
        const li = htmlEl("li");
        let targetKey = null;
        let suffix = "";
        if (cond.tech !== undefined) {
            targetKey = "T:" + cond.tech;
            suffix = " (tech)";
        } else if (cond.resource !== undefined) {
            targetKey = "R:" + cond.resource;
            suffix = ` ≥ ${cond.gte}`;
        } else if (cond.building !== undefined) {
            targetKey = "B:" + cond.building;
            suffix = ` ≥ ${cond.gte}`;
        } else if (cond.policy !== undefined) {
            targetKey = "P:" + cond.policy;
            suffix = " (policy)";
        }

        if (targetKey && state.nodes[targetKey]) {
            const btn = htmlEl("button", "inline-link", getDisplayName(state.nodes[targetKey]));
            btn.type = "button";
            btn.onclick = () => selectNode(targetKey, true);
            li.append(btn, document.createTextNode(suffix));
        } else {
            li.textContent = JSON.stringify(cond);
        }
        if (wrap) {
            wrap.append(li);
            return wrap;
        }
        return li;
    }

    function renderInspector() {
        const panel = $("inspector");
        panel.classList.toggle("collapsed", !state.inspectorOpen);
        $("inspector-toggle").textContent = state.inspectorOpen ? "Hide Inspector" : "Show Inspector";

        panel.replaceChildren();

        if (!state.selectedKey || !state.nodes[state.selectedKey]) {
            const guide = htmlEl("div", "empty-guide");
            guide.append(
                htmlEl("h2", "", "Select a node to explore"),
                htmlEl("p", "", "Build and research cost links are hidden by default to keep the dependency map legible. Click any node to reveal its material costs, upstream prerequisites, and everything it unlocks.")
            );

            const stats = htmlEl("div", "stat-summary");
            LANES.forEach(l => {
                const count = Object.values(state.nodes).filter(n => n.kind === l.id).length;
                const row = htmlEl("div", "stat-item");
                row.append(htmlEl("span", "", l.label), htmlEl("span", "", String(count)));
                stats.append(row);
            });
            guide.append(stats);

            const quick = htmlEl("div", "inspector-section");
            quick.append(htmlEl("h3", "", "Starter Chains"));
            const links = htmlEl("div", "link-list");
            ["R:wood", "T:writing", "T:metallurgy", "B:university", "P:standing_army", "PT:bookshelf"].forEach(k => {
                if (state.nodes[k]) links.append(makeNodeLinkButton(k, DOMAIN_LABEL[state.nodes[k].domain]));
            });
            quick.append(links);
            guide.append(quick);

            panel.append(guide);
            return;
        }

        const n = state.nodes[state.selectedKey];
        const x = n.item;
        const chain = traceSubgraph(n.key);

        // Header
        const head = htmlEl("div", "inspector-head");
        head.append(
            htmlEl("div", "inspector-meta", `${LANE_BY_ID[n.kind].label} · ${DOMAIN_LABEL[n.domain]} · Tier ${n.depth}`),
            htmlEl("h2", "inspector-title", `${getIcon(n) ? getIcon(n) + " " : ""}${getDisplayName(n)}`)
        );
        if (x.desc) {
            head.append(htmlEl("p", "inspector-desc", x.desc));
        }

        const actRow = htmlEl("div", "inspector-actions");
        const isoBtn = htmlEl("button", state.isolateMode ? "btn-active" : "btn-primary", state.isolateMode ? "Show Full Tree" : "Isolate Chain");
        isoBtn.type = "button";
        isoBtn.onclick = toggleIsolate;
        const centerBtn = htmlEl("button", "", "Center");
        centerBtn.type = "button";
        centerBtn.onclick = () => centerOnNode(n.key);
        const clearBtn = htmlEl("button", "", "Clear");
        clearBtn.type = "button";
        clearBtn.onclick = () => selectNode(null);
        actRow.append(isoBtn, centerBtn, clearBtn);
        head.append(actRow);
        panel.append(head);

        // Key Properties
        const facts = [];
        if (n.kind === "deposit") {
            facts.push(["Resource", getResourceName(x.resource)]);
            facts.push(["Terrain", (x.terrain || []).join(", ")]);
            facts.push(["Per tile", `${x.perTile} (±${Math.round((x.variance || 0) * 100)}%)`]);
            facts.push(["Regrowth", x.regrow ? `${x.regrow}/s` : "Finite"]);
        } else if (n.kind === "resource") {
            facts.push(["Base cap", `${x.cap}`]);
            facts.push(["Trade value", `${x.value}`]);
            if (x.spoil) facts.push(["Spoilage", `${(x.spoil * 100).toFixed(2)}%/s`]);
            if (x.manual) facts.push(["Gathering", "Manual action"]);
            if (x.tradable === false) facts.push(["Tradable", "No"]);
        } else if (n.kind === "job") {
            if (x.slots) facts.push(["Workplace", `${x.slots.per} per ${getDisplayName(state.nodes["B:" + x.slots.building] || { item: { name: x.slots.building } })}`]);
            if (x.deposit && state.nodes["D:" + x.deposit]) facts.push(["Deposit", getDisplayName(state.nodes["D:" + x.deposit])]);
            if (x.surplusOnly) facts.push(["Mode", "Surplus market trade"]);
            if (x.reserve) facts.push(["Assignment", "Idle settlers"]);
        } else if (n.kind === "building") {
            if (x.terrain) facts.push(["Terrain", x.terrain.join(", ")]);
            if (x.near) facts.push(["Must border", x.near.join(", ")]);
            if (x.upkeep) facts.push(["Upkeep", formatAmountMap(x.upkeep, "/s").join(", ")]);
        } else if (n.kind === "tech") {
            if (x.repeat) facts.push(["Repeatable", x.repeat.max ? `Up to level ${x.repeat.max} (×${x.repeat.cost})` : `Unlimited (×${x.repeat.cost})`]);
        } else if (n.kind === "policy") {
            const grp = (state.gameData.policyGroups || []).find(g => g.id === x.group);
            facts.push(["Policy group", grp ? grp.name : x.group]);
            if (x.upkeep) facts.push(["Upkeep", formatAmountMap(x.upkeep, "/s").join(", ")]);
        } else if (n.kind === "tier") {
            const era = x.minEra !== undefined && state.gameData.eras ? state.gameData.eras[x.minEra] : null;
            if (era) facts.push(["Min Era", `${era.name} (${era.pop}+ pop)`]);
            if (x.effects) {
                Object.entries(x.effects).forEach(([k, v]) => facts.push([`Bonus (${k})`, `+${Math.round(v * 100)}%`]));
            }
            if (x.lack) {
                Object.entries(x.lack).forEach(([k, v]) => facts.push([`If lacking (${k})`, `${Math.round(v * 100)}%`]));
            }
        }

        if (facts.length) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", "Details"));
            const fl = htmlEl("div", "fact-list");
            facts.forEach(([k, v]) => {
                const row = htmlEl("div", "fact-row");
                row.append(htmlEl("span", "fact-key", k), htmlEl("span", "fact-val", v));
                fl.append(row);
            });
            sec.append(fl);
            panel.append(sec);
        }

        // Effects (Buildings, Techs, Policies)
        if (x.effects && Array.isArray(x.effects) && x.effects.length) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", "Effects"));
            const fl = htmlEl("div", "fact-list");
            x.effects.forEach(eff => {
                const row = htmlEl("div", "fact-row");
                row.append(htmlEl("span", "fact-key", formatEffect(eff)));
                fl.append(row);
            });
            sec.append(fl);
            panel.append(sec);
        }

        // Build / Research / Policy Costs
        if (x.cost && Object.keys(x.cost).length) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", "Cost"));
            const list = htmlEl("div", "link-list");
            Object.entries(x.cost).forEach(([res, amt]) => {
                list.append(makeNodeLinkButton("R:" + res, `×${amt}`));
            });
            sec.append(list);
            panel.append(sec);
        }

        // Pop Tier Ongoing Needs
        if (n.kind === "tier" && x.needs && Object.keys(x.needs).length) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", "Consumption per Settler"));
            const list = htmlEl("div", "link-list");
            Object.entries(x.needs).forEach(([res, amt]) => {
                list.append(makeNodeLinkButton("R:" + res, `${amt}/s`));
            });
            sec.append(list);
            panel.append(sec);
        }

        // Job Inputs & Outputs
        if (n.kind === "job") {
            if (x.inputs && Object.keys(x.inputs).length) {
                const sec = htmlEl("div", "inspector-section");
                sec.append(htmlEl("h3", "", "Inputs"));
                const list = htmlEl("div", "link-list");
                Object.entries(x.inputs).forEach(([res, amt]) => list.append(makeNodeLinkButton("R:" + res, `-${amt}/s`)));
                sec.append(list);
                panel.append(sec);
            }
            if (x.outputs && Object.keys(x.outputs).length) {
                const sec = htmlEl("div", "inspector-section");
                sec.append(htmlEl("h3", "", "Outputs"));
                const list = htmlEl("div", "link-list");
                Object.entries(x.outputs).forEach(([res, amt]) => list.append(makeNodeLinkButton("R:" + res, `+${amt}/s`)));
                sec.append(list);
                panel.append(sec);
            }
        }

        // Unlock Requirements
        if (x.requires) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", "Unlock Condition"));
            const tree = renderReqTree(x.requires, true);
            if (tree) sec.append(tree);
            panel.append(sec);
        }

        // Direct Upstream & Downstream Links
        const upstream = [];
        const seenUp = new Set();
        (state.inAdj[n.key] || []).forEach(e => {
            if (e.t === "cost" || seenUp.has(e.a)) return;
            seenUp.add(e.a);
            upstream.push({ key: e.a, type: EDGE_BY_ID[e.t].label });
        });

        if (upstream.length) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", `Direct Prerequisites & Inputs (${upstream.length})`));
            const list = htmlEl("div", "link-list");
            upstream.forEach(u => list.append(makeNodeLinkButton(u.key, u.type)));
            sec.append(list);
            panel.append(sec);
        }

        const downstream = [];
        const seenDown = new Set();
        (state.outAdj[n.key] || []).forEach(e => {
            if (e.t === "cost" || seenDown.has(e.b)) return;
            seenDown.add(e.b);
            downstream.push({ key: e.b, type: EDGE_BY_ID[e.t].label });
        });

        if (downstream.length) {
            const sec = htmlEl("div", "inspector-section");
            sec.append(htmlEl("h3", "", `Unlocks & Feeds (${downstream.length})`));
            const list = htmlEl("div", "link-list");
            downstream.forEach(d => list.append(makeNodeLinkButton(d.key, d.type)));
            sec.append(list);
            panel.append(sec);
        }

        // For Resources: list what costs this resource (so hiding cost lines never hides information!)
        if (n.kind === "resource") {
            const spentOn = (state.outAdj[n.key] || []).filter(e => e.t === "cost");
            if (spentOn.length) {
                const sec = htmlEl("div", "inspector-section");
                sec.append(htmlEl("h3", "", `Spent on Construction & Research (${spentOn.length})`));
                const list = htmlEl("div", "link-list");
                spentOn.slice(0, 24).forEach(e => {
                    const amt = e.meta && e.meta.amount ? `×${e.meta.amount}` : "cost";
                    list.append(makeNodeLinkButton(e.b, amt));
                });
                if (spentOn.length > 24) {
                    list.append(htmlEl("span", "fact-key", `…and ${spentOn.length - 24} more`));
                }
                sec.append(list);
                panel.append(sec);
            }
        }

        const summary = htmlEl("div", "inspector-section");
        summary.append(htmlEl("div", "fact-row", undefined));
        const row = summary.firstChild;
        row.append(
            htmlEl("span", "fact-key", "Full dependency chain"),
            htmlEl("span", "fact-val", `${chain.size} nodes`)
        );
        panel.append(summary);
    }

    /* Toolbar Controls & Search */
    function buildToolbarUI() {
        const domainWrap = $("domain-tabs");
        domainWrap.replaceChildren();
        DOMAINS.forEach(d => {
            const btn = htmlEl("button", "seg-btn", d.label);
            btn.type = "button";
            btn.dataset.domain = d.id;
            btn.onclick = () => {
                state.domain = d.id;
                state.isolateMode = false;
                syncControlsUI();
                renderGraph();
                fitGraph();
                setDefaultStatus();
            };
            domainWrap.append(btn);
        });

        const laneWrap = $("lane-toggles");
        LANES.forEach(l => {
            const btn = htmlEl("button", "toggle-btn");
            btn.type = "button";
            btn.dataset.lane = l.id;
            const sw = htmlEl("span", "swatch-lane");
            sw.style.backgroundColor = l.color;
            const cnt = htmlEl("span", "meta-count", "0");
            cnt.id = `lane-count-${l.id}`;
            btn.append(sw, document.createTextNode(l.label), cnt);
            btn.onclick = () => {
                if (state.visibleLanes.has(l.id)) {
                    if (state.visibleLanes.size === 1) return; // keep at least 1 lane
                    state.visibleLanes.delete(l.id);
                } else {
                    state.visibleLanes.add(l.id);
                }
                syncControlsUI();
                renderGraph();
                fitGraph();
            };
            laneWrap.append(btn);
        });

        const edgeWrap = $("edge-toggles");
        EDGE_TYPES.forEach(et => {
            const btn = htmlEl("button", "toggle-btn");
            btn.type = "button";
            btn.dataset.edge = et.id;
            const sw = htmlEl("span", "swatch-line");
            sw.style.borderTopColor = et.color;
            if (et.dash) sw.style.borderTopStyle = et.id === "source" ? "dotted" : "dashed";
            btn.append(sw, document.createTextNode(et.label));
            btn.onclick = () => {
                if (state.visibleEdges.has(et.id)) state.visibleEdges.delete(et.id);
                else state.visibleEdges.add(et.id);
                syncControlsUI();
                renderGraph();
            };
            edgeWrap.append(btn);
        });

        $("isolate-btn").onclick = toggleIsolate;
        $("banner-clear").onclick = () => {
            if (state.isolateMode) {
                state.isolateMode = false;
            } else {
                state.domain = "all";
            }
            syncControlsUI();
            renderGraph();
            renderInspector();
            fitGraph();
            setDefaultStatus();
        };

        $("inspector-toggle").onclick = () => {
            state.inspectorOpen = !state.inspectorOpen;
            renderInspector();
        };

        syncControlsUI();
    }

    function syncControlsUI() {
        document.querySelectorAll("#domain-tabs .seg-btn").forEach(btn => {
            btn.classList.toggle("active", btn.dataset.domain === state.domain);
        });
        document.querySelectorAll("#lane-toggles .toggle-btn").forEach(btn => {
            btn.classList.toggle("active", state.visibleLanes.has(btn.dataset.lane));
        });
        document.querySelectorAll("#edge-toggles .toggle-btn").forEach(btn => {
            btn.classList.toggle("active", state.visibleEdges.has(btn.dataset.edge));
        });
        $("isolate-btn").disabled = !state.selectedKey;
        $("isolate-btn").classList.toggle("btn-active", state.isolateMode);
        $("isolate-btn").textContent = state.isolateMode ? "Show Full Tree" : "Isolate Chain";
    }

    function wireSearch() {
        const input = $("search-input");
        const clearBtn = $("search-clear");
        const box = $("search-results");

        const closeBox = () => {
            box.hidden = true;
            state.searchActiveIdx = -1;
        };

        const choose = key => {
            const n = state.nodes[key];
            if (!n) return;
            if (!state.visibleLanes.has(n.kind)) state.visibleLanes.add(n.kind);
            if (state.domain !== "all" && n.domain !== state.domain) state.domain = "all";
            state.isolateMode = false;
            syncControlsUI();
            selectNode(key, true);
            closeBox();
            input.blur();
        };

        const updateResults = () => {
            const q = input.value.trim().toLowerCase();
            clearBtn.hidden = !q;
            if (!q) {
                closeBox();
                return;
            }
            const matches = Object.values(state.nodes)
                .filter(n =>
                    getDisplayName(n).toLowerCase().includes(q) ||
                    n.item.id.toLowerCase().includes(q) ||
                    LANE_BY_ID[n.kind].label.toLowerCase().includes(q)
                )
                .sort((a, b) => {
                    const aStarts = getDisplayName(a).toLowerCase().startsWith(q) ? 0 : 1;
                    const bStarts = getDisplayName(b).toLowerCase().startsWith(q) ? 0 : 1;
                    return aStarts - bStarts || a.laneIndex - b.laneIndex || a.depth - b.depth;
                })
                .slice(0, 14);

            state.searchMatches = matches;
            state.searchActiveIdx = matches.length ? 0 : -1;
            box.replaceChildren();

            if (!matches.length) {
                box.append(htmlEl("div", "search-empty", `No items match "${input.value.trim()}"`));
            } else {
                matches.forEach((n, idx) => {
                    const btn = htmlEl("button", "search-item" + (idx === 0 ? " active" : ""));
                    btn.type = "button";
                    btn.setAttribute("role", "option");
                    const icon = getIcon(n);
                    btn.append(
                        htmlEl("span", "search-item-title", `${icon ? icon + " " : ""}${getDisplayName(n)}`),
                        htmlEl("span", "search-item-meta", `${LANE_BY_ID[n.kind].label} · ${DOMAIN_LABEL[n.domain]} · Tier ${n.depth}`)
                    );
                    btn.onclick = () => choose(n.key);
                    box.append(btn);
                });
            }
            box.hidden = false;
        };

        input.addEventListener("input", updateResults);
        input.addEventListener("focus", () => {
            if (input.value.trim()) updateResults();
        });

        input.addEventListener("keydown", ev => {
            if (ev.key === "ArrowDown") {
                if (!state.searchMatches.length) return;
                ev.preventDefault();
                state.searchActiveIdx = (state.searchActiveIdx + 1) % state.searchMatches.length;
                Array.from(box.children).forEach((el, i) => el.classList.toggle("active", i === state.searchActiveIdx));
            } else if (ev.key === "ArrowUp") {
                if (!state.searchMatches.length) return;
                ev.preventDefault();
                state.searchActiveIdx = (state.searchActiveIdx - 1 + state.searchMatches.length) % state.searchMatches.length;
                Array.from(box.children).forEach((el, i) => el.classList.toggle("active", i === state.searchActiveIdx));
            } else if (ev.key === "Enter") {
                if (state.searchMatches.length && state.searchActiveIdx >= 0) {
                    ev.preventDefault();
                    choose(state.searchMatches[state.searchActiveIdx].key);
                }
            } else if (ev.key === "Escape") {
                closeBox();
                input.blur();
            }
        });

        clearBtn.onclick = () => {
            input.value = "";
            clearBtn.hidden = true;
            closeBox();
            input.focus();
        };

        document.addEventListener("click", ev => {
            if (!ev.target.closest(".search-wrap")) closeBox();
        });

        document.addEventListener("keydown", ev => {
            if (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA") return;
            if (ev.key === "/") {
                ev.preventDefault();
                input.focus();
                input.select();
            } else if (ev.key === "Escape") {
                if (state.selectedKey) selectNode(null);
            } else if (ev.key === "+" || ev.key === "=") {
                zoomAt(1.2);
            } else if (ev.key === "-") {
                zoomAt(1 / 1.2);
            } else if (ev.key === "0") {
                fitGraph();
            }
        });
    }

    async function loadGameData(useDraft = false) {
        $("canvas-error").hidden = true;
        setStatus("Loading game data…");
        try {
            if (useDraft) {
                const raw = localStorage.getItem(DRAFT_KEY);
                if (!raw) throw new Error("No builder draft found in browser storage.");
                state.gameData = JSON.parse(raw);
            } else {
                const res = await fetch("gamedata.json", { cache: "no-cache" });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                state.gameData = await res.json();
            }
            state.selectedKey = null;
            state.isolateMode = false;
            buildGraph(state.gameData);
            syncControlsUI();
            renderGraph();
            renderInspector();
            fitGraph();
            setDefaultStatus();
        } catch (err) {
            $("error-msg").textContent = "Could not load gamedata.json: " + err.message;
            $("canvas-error").hidden = false;
            setStatus("Error loading data");
        }
    }

    function init() {
        buildToolbarUI();
        wirePanZoom();
        wireSearch();

        const draft = localStorage.getItem(DRAFT_KEY);
        if (draft) {
            const btn = $("draft-btn");
            btn.hidden = false;
            btn.onclick = () => {
                state.showDraft = !state.showDraft;
                btn.textContent = state.showDraft ? "Show repo version" : "Show builder draft";
                loadGameData(state.showDraft);
            };
        }

        $("retry-btn").onclick = () => loadGameData(state.showDraft);

        window.addEventListener("resize", () => {
            applyTransform();
        });

        loadGameData(false);
    }

    init();
})();
