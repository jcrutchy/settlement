"use strict";
// Macro pack: a crude growth model of the world economy. It replaces the engine's step with its own, so the village rules in the data are never used.
//   Y = A * K^alpha * L^(1 - alpha)          output from productivity, capital and labour
//   dK = (saving * Y - depreciation * K) dt  capital grows by what is saved and wears out
//   dL = labour growth(t) * L dt             labour force growth, fading over time
//   dlnA = (tfp growth + shocks) dt          productivity growth plus the scenario's dated events (key "tfp")
// Everything it needs to tune is in mod.json "params"; the dated shocks are in scenario.json. It records what it makes with Settlement.observe, and the Indicators panel draws it.
Settlement.mod({ name: "World economy (crude demo)", description: "Growth model of the world economy with dated shocks." });

const MACRO = "macro";

function macroInit(S) { // 1960: output 100, capital three years of output, labour 100; productivity is whatever makes that add up
    const a = Settlement.param(MACRO, "alpha"), K = 300, L = 100, Y = 100;
    S.macro = { K, L, lnA: Math.log(Y / (Math.pow(K, a) * Math.pow(L, 1 - a))), Y, gr: 0.03, lnY: Math.log(Y) };
}

function macroStep(S, dt) { // dt game seconds
    if (!S.macro) macroInit(S);
    const M = S.macro, yrs = dt / Settlement.timeCfg().secondsPerYear, year = Settlement.year(S);
    const a = Settlement.param(MACRO, "alpha"), s = Settlement.param(MACRO, "saving"), d = Settlement.param(MACRO, "depreciation");
    const n = Settlement.param(MACRO, "labourGrowth") * Math.exp(-Settlement.param(MACRO, "labourDecay") * (year - 1960)) + Settlement.shockAt(year, "labour");
    const g = Settlement.param(MACRO, "tfpGrowth") + Settlement.shockAt(year, "tfp");
    M.lnA += g * yrs; M.L *= Math.exp(n * yrs);
    M.K = Math.max(1, M.K + (s * M.Y - d * M.K) * yrs - Settlement.shockAt(year, "capital") * M.K * yrs);
    M.Y = Math.exp(M.lnA) * Math.pow(M.K, a) * Math.pow(M.L, 1 - a);
    const lnY = Math.log(M.Y); M.gr += ((lnY - M.lnY) / yrs - M.gr) * Math.min(1, yrs); M.lnY = lnY; // growth, smoothed over about a year
    S.time += dt;
    Settlement.observe(S, "gdp", M.Y, 0.25); Settlement.observe(S, "growth", M.gr * 100, 0.25);
}

Settlement.on("newgame", S => { macroInit(S); S.pop = 0; });
Settlement.override("step", (S, dt, next) => S.pid ? next(S, dt) : macroStep(S, dt));
