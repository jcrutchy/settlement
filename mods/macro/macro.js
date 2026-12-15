"use strict";
// Macro pack, version 2: a crude model of the world economy in three blocs (advanced economies, China, the rest), with output, unemployment and inflation.
//   Y = exp(G) * A * K^alpha * L^(1 - alpha)     output: potential (productivity, capital, labour) times the demand gap G
//   dK = (saving * Y - depreciation * K) dt      capital grows by what is saved and wears out
//   dL = labour growth(t) * L dt                 labour force growth, fading over time
//   dlnA = (tfp growth + catch-up * (lnA_frontier - lnA) + shocks) dt     productivity: a bloc behind the frontier (the advanced bloc) grows faster
//   dG = (-phi * G + demand shocks + spill * other blocs' shocks) dt      the gap closes by itself at rate phi; a demand shock opens it, and spills over to the other blocs
//   u = uStar - okun * G                         unemployment from the gap (Okun)
//   inflation = expected + kappa * G + supply shocks;  d(expected) = (lambda * (inflation - expected) + anchor * (target - expected)) dt     (Phillips curve, adaptive expectations)
// The shocks come from scenario.json: effects "tfp", "demand", "inflation", "capital", "labour", each optionally for one bloc ("tfp:chn"). They are assumptions to tune, not measurements.
// With param "noise" above 0 (or in an ensemble) random shocks are added, drawn from a seeded generator kept in the state, so runs repeat exactly.
// The model itself is plain functions of (state, params, year, step), so the page, tools/runmod.js and the ensemble all run the same code.
Settlement.mod({ name: "World economy (crude demo)", description: "Three-bloc growth model of the world economy with unemployment, inflation, dated shocks and a projection band." });

const MACRO = "macro", BLOCS = [
    { id: "adv", name: "Advanced economies", y: 0.75, l: 0.20 }, // 1960 shares of world output and of the labour force: rough assumptions
    { id: "chn", name: "China", y: 0.05, l: 0.22 },
    { id: "row", name: "Rest of the world", y: 0.20, l: 0.58 }];
const GLOBAL = ["alpha", "depreciation", "labourDecay", "conv", "phi", "spill", "okun", "uStar", "kappa", "lambda", "anchor", "target", "noise", "sigmaTfp", "sigmaDemand", "sigmaInfl"];

function macroParams() { // every param's current value, in one object
    const P = {}; GLOBAL.forEach(k => { P[k] = Settlement.param(MACRO, k); });
    BLOCS.forEach(b => ["saving", "labourGrowth", "tfpGrowth"].forEach(k => { P[k + "." + b.id] = Settlement.param(MACRO, k + "." + b.id); }));
    return P;
}

function rnorm(M) { // a standard normal from the state's own seeded generator (mulberry32 and Box-Muller)
    const u = () => { M.rs = (M.rs + 0x6D2B79F5) >>> 0; let t = M.rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
}

function macroNew(P, seed) { // 1960: world output 100, capital three years of output, labour 100; each bloc's productivity is what makes that add up
    const M = { rs: ((seed >>> 0) ^ 0x9e3779b9) >>> 0, b: {}, gr: 0.035, lnY: Math.log(100), pi: 0.04, u: P.uStar };
    BLOCS.forEach(b => { const Y = 100 * b.y, K = 3 * Y, L = 100 * b.l; M.b[b.id] = { K, L, lnA: Math.log(Y / (Math.pow(K, P.alpha) * Math.pow(L, 1 - P.alpha))), G: 0, pie: 0.04, Y, pi: 0.04, u: P.uStar }; });
    return M;
}

function macroAdvance(M, P, year, yrs, noise) { // one step of yrs years at calendar year `year`; noise: how much random shock (0 for none)
    const sq = Math.sqrt(yrs), sh = (k, id) => Settlement.shockAt(year, k) + Settlement.shockAt(year, k + ":" + id), w = {}; let tot = 0;
    BLOCS.forEach(b => { tot += M.b[b.id].Y; }); BLOCS.forEach(b => { w[b.id] = M.b[b.id].Y / tot; });
    const zc = { t: noise ? rnorm(M) : 0, d: noise ? rnorm(M) : 0, i: noise ? rnorm(M) : 0 }, front = M.b.adv.lnA, dD = {};
    BLOCS.forEach(b => { dD[b.id] = sh("demand", b.id); });
    let sy = 0, sp = 0, su = 0, sl = 0;
    BLOCS.forEach(b => {
        const x = M.b[b.id], mix = k => noise ? noise * P[k] * sq * Math.SQRT1_2 * (zc[k === "sigmaTfp" ? "t" : k === "sigmaDemand" ? "d" : "i"] + rnorm(M)) : 0;
        const n = P["labourGrowth." + b.id] * Math.exp(-P.labourDecay * (year - 1960)) + sh("labour", b.id);
        x.lnA += (P["tfpGrowth." + b.id] + (b.id === "adv" ? 0 : P.conv * (front - x.lnA)) + sh("tfp", b.id)) * yrs + mix("sigmaTfp");
        x.L *= Math.exp(n * yrs);
        let ext = 0; BLOCS.forEach(c => { if (c.id !== b.id) ext += w[c.id] * dD[c.id]; });
        x.G += (-P.phi * x.G + dD[b.id] + P.spill * ext) * yrs + mix("sigmaDemand");
        x.Y = Math.exp(x.lnA + x.G) * Math.pow(x.K, P.alpha) * Math.pow(x.L, 1 - P.alpha);
        x.K = Math.max(1, x.K + (P["saving." + b.id] * x.Y - P.depreciation * x.K) * yrs - sh("capital", b.id) * x.K * yrs);
        x.u = Math.max(0.5, Math.min(40, P.uStar - P.okun * 100 * x.G));
        x.pi = x.pie + P.kappa * x.G + sh("inflation", b.id); // a supply shock lifts inflation while it lasts, and what people come to expect follows it up
        x.pie += (P.lambda * (x.pi - x.pie) + P.anchor * (P.target / 100 - x.pie)) * yrs + mix("sigmaInfl");
        sy += x.Y;
    });
    let Lw = 0; BLOCS.forEach(b => { Lw += M.b[b.id].L; });
    BLOCS.forEach(b => { const x = M.b[b.id]; sp += x.pi * x.Y / sy; su += x.u * x.L / Lw; });
    const lnY = Math.log(sy); M.gr += ((lnY - M.lnY) / yrs - M.gr) * Math.min(1, yrs); M.lnY = lnY; M.pi = sp; M.u = su; // growth smoothed over about a year
}

function macroOut(M) { // what is recorded: world output (1960 = 100), growth, inflation and unemployment in percent, and each bloc's share of world output
    const o = { gdp: Math.exp(M.lnY), growth: M.gr * 100, inflation: M.pi * 100, unemployment: M.u };
    BLOCS.forEach(b => { o["share." + b.id] = 100 * M.b[b.id].Y / Math.exp(M.lnY); });
    return o;
}

// ---- in the game ----
function macroInit(S) { S.macro = macroNew(macroParams(), S.seed || 1); }

function macroStep(S, dt) { // dt game seconds
    if (!S.macro) macroInit(S);
    const cfg = Settlement.timeCfg(), P = macroParams();
    macroAdvance(S.macro, P, Settlement.year(S), dt / cfg.secondsPerYear, P.noise);
    S.time += dt;
    const o = macroOut(S.macro); for (const k in o) Settlement.observe(S, k, o[k], 0.25);
}

// ---- projection: the history up to `from` as modelled, then n runs with random shocks to `to`; the band is the 10th, 50th and 90th percentile each quarter ----
function macroEnsemble(o) {
    const P = macroParams(), cfg = Settlement.timeCfg(), step = 1 / cfg.secondsPerYear, from = o.from ?? 2024, to = o.to ?? 2060, n = o.n ?? 200, noise = o.noise ?? 1; // one game second a step, as the page runs it
    const M0 = macroNew(P, 1); let year = cfg.start; const hist = {};
    while (year < from - 1e-9) { macroAdvance(M0, P, year, step, 0); year += step; }
    const runs = [], times = [];
    for (let i = 0; i < n; i++) {
        const M = JSON.parse(JSON.stringify(M0)); M.rs = ((o.seed ?? 1) * 7919 + i * 104729 + 12345) >>> 0; let y = year, k = 0, next = from;
        const out = {}; while (y < to - 1e-9) { macroAdvance(M, P, y, step, noise); y += step; if (y >= next - 1e-9) { const v = macroOut(M); for (const key in v) (out[key] = out[key] || []).push(v[key]); if (i === 0) times.push(Math.round(y * 1e4) / 1e4); next += 0.25; } }
        runs.push(out);
    }
    const res = { from, to, n, keys: {} }, pct = (a, p) => { const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i), f = i - lo; return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * f; };
    Object.keys(runs[0] || {}).forEach(key => { res.keys[key] = times.map((t, j) => { const col = runs.map(r => r[key][j]); return [t, pct(col, 0.1), pct(col, 0.5), pct(col, 0.9)]; }); });
    return res;
}
Settlement.projector(MACRO, macroEnsemble);

function macroBands() { const r = macroEnsemble({ n: 120 }); for (const k in r.keys) Settlement.setBand(k, r.keys[k]); } // the Indicators panel draws these

Settlement.bandSource(macroBands); // worked out when the Indicators panel first asks for it, not when a game starts
Settlement.on("newgame", S => { macroInit(S); S.pop = 0; Settlement.clearBands(); });
Settlement.on("load", () => Settlement.clearBands());
Settlement.override("step", (S, dt, next) => S.pid ? next(S, dt) : macroStep(S, dt));
