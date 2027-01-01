// The per-town split adds up to the settlement's own flows.
const path = require("path"), root = path.join(__dirname, "..");
const make = require("./adapter")(["kernel.js", "rules.js", "map.js", "roads.js", "sim.js", "actions.js", "commands.js", "automation.js", "world.js", "pools.js", "colony.js", "townflows.js"], { ui: false });
(async () => {
    const A = await make(root); await A.newGame(26, "relaxed"); A.tick(600, true);
    const bad = A.run(`(() => { __S.bld.townhall = 1; const c = __S.center; __S.own[K(c.x + 14, c.y)] = { x: c.x + 14, y: c.y, b: "townhall" }; ownChanged(__S); rebuildWorld(__S); RUN(__S).hc = null;
        const T = townFlows(__S), R = flows(__S, 1).R, bad = []; if (T.length !== 2) bad.push("towns " + T.length);
        for (const r of G.resources) for (const [m, k] of [["made", "p"], ["used", "c"]]) { const s = T.reduce((a, t) => a + (t[m][r.id] || 0), 0); if (Math.abs(s - R[r.id][k]) > 1e-6) bad.push(m + " " + r.id); }
        __S.res.wood = 100; __S.carts = { t: 1e12, at: { a: { rate: { wood: 50 }, stock: {}, cap: 2, moved: 0 } } }; cartStep(__S, 1);
        if (Math.abs(__S.res.wood - 52) > 1e-6 || Math.abs(__S.carts.at.a.stock.wood - 48) > 1e-6) bad.push("carts " + __S.res.wood);
        for (let x = c.x; x <= c.x + 14; x++) __S.own[K(x, c.y)] = __S.own[K(x, c.y)] || { x, y: c.y }; ownChanged(__S);
        const path = cartRoute(__S, __S.own[K(c.x + 14, c.y)]); if (!path || path.length !== 15) bad.push("route " + (path && path.length));
        __S.unlocked["job:carter"] = true; __S.jobs = Object.fromEntries(G.jobs.map(j => [j.id, 0])); __S.jobs.scholar = 50; __S.pop = 100; cartHire(__S, 25);
        if (__S.jobs.carter !== 2) bad.push("hire " + __S.jobs.carter);
        __S.jobs.carter = 10; cartHire(__S, 0); if (__S.jobs.carter !== 8) bad.push("release " + __S.jobs.carter);
        return bad.join(", "); })()`);
    console.log(bad ? "FAIL " + bad : "PASS town flows add up and carts are limited"); process.exit(bad ? 1 : 0);
})();
