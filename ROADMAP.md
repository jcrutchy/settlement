# Roadmap

What is scheduled, in order, and what is known to be weak. Ideas that are not scheduled live in [PARKING_LOT.md](PARKING_LOT.md); what was done, and the measurements behind it, is in [CHANGELOG.md](CHANGELOG.md). Update this file when a step is finished.

## Next up

1. ~~Housekeeping~~ done: roadmap split out of the parking lot, README status, preview images in `docs/`, a quick test tier (`node tests/run.js --quick`), and the history moved out of this file into the changelog.
2. **Long-game depth.** Repeatable techs, the student job, eras, gauge expectations, era-gated needs and culture policy slots are done (8 h relaxed soaks on seeds 1 to 3: population 3460, 4088, 3602, no idle settlers, 17 policies, eras 3 and 4 at about 2 h and 4 h; numbers in the changelog). Open:
   - **Idle bursts, and the silver chain.** The silver seam runs out by about 5 h on seed 1, and the silver and gold traders never get a worker because their inputs (cloth, leather) have no surplus: the clothing need eats every cloth, the looms are full, and `producePlan` only adds workplaces when more than 5% of settlers are idle. A trial fix (let a badly supplied need earn a workplace, and grow the input's maker when a job's input is short and flat) doubled cloth and cleared silver, but left 38 to 47% of settlers idle in bursts while about 25 jobs had free slots, so it was not kept. **A lead, not yet checked:** in `autoAssign`, `top` starts at 0 and the test is `score > top`, so a job scoring 0 is never chosen and the loop ends at `if (!best) break` with settlers still idle. A fallback (the Student reserve job, or the job with the most slack) would be the thing to try before the planner change.
   - Why security stays near 0.9 (nothing in the economy feeds it).
   - Watch: the extra policy slots lift population 30 to 70% (`policySlots.culture` thresholds are the knob); a filled slot stays filled when culture falls (Culture is a one-way gate); `higher_learning` is never researched in the soaks; Civic Works housing has no ceiling.
   - Re-save the balance baseline in `tests/balance/` (`node tests/balance.js report --save`): `REPORT.md` still compares against the one from before the demographic population.
3. ~~War and army charts~~ done: army, strength, front and toll charts from the history, and a front and a forces chart per war. Not yet looked at in a browser with a real war.
4. ~~Naval raids and blockades~~ first version done (see README, "The sea war"): sea control from fleet strength, blockade of the colony haul link, raids that raze a coastal building and carry off 2% of stockpiles, ships lost in sea fights. Not yet seen in a full game (the war-game harness builds no ports). Still to do: capture or plunder of ports, raiding colony towns, and a way to see the sea war happen in the harness (give both sides a port).
5. ~~Faster war-game harness~~ partly done: `--jobs N` runs seeds in parallel, `--army off` makes wars happen reliably, `--fleet N[,M]` scripts fleets. A single game is still about 100 s of one core; coarse engine steps were tried and dropped (they change how the game develops), so the faithful speed-up is a cheaper engine (see 6).
6. **Performance.** The simulation costs about 1% of one core a second from 1 h to 4 h of game time (Node, one rival; see the changelog for the table), so it is not what limits play. Open, in the order I would do them:
   - **Cache `eff()`** (about 24% of a tick). The upkeep-free part keyed on `S.rev`, the rest recomputed, because `strength()` follows `S.cond`, which wears every step.
   - **Cache the deposit-to-tiles list per owned set**, so a haul rebuild stops scanning terrain (about 12%); skip log timestamps when `quiet` (about 2%).
   - **Slice the offline catch-up** into about 30 ms chunks with a progress line: an 8 h absence is a freeze of about 5 s on a fast machine and worse on a phone (the figure leaves out automation, so it is a lower bound).
   - **Profile the real long game in a browser** (`?perf`, copy the JSON report): the one thing not yet measured, and what decides whether the rest matters.
   - Smaller: the extra `flows()` pass per history sample; `pop` (1.3 ms) and `stock` (0.7 ms) panel updates a second; the history's recent tier could be appended to rather than rewritten.
   - **When to consider a worker or the GPU.** A worker: when the live tick average passes about 100 ms or `timer late` keeps growing, or the catch-up freezes for more than a second after slicing. A worker would also fix a hidden tab being throttled. The engine has no DOM references, the state is plain JSON (74 KB at 4 h) and second screens already show a copy, so a plain `Worker` loading the `modules.json` list needs no build step; the cost is the UI, which calls engine functions (`canPlace`, `owned`, `flows`) on the live state, and mods, which run with full global access. Do not split one game over several workers (nothing to gain at 1% of a core, and trade and war tie neighbours together). The GPU: not for this renderer (canvas 2D is already composited on it; the repaint cost is a CPU cost of building the picture). If a Painted repaint (110 to 220 ms in software) is slow on a phone, `OffscreenCanvas` in a worker is the cheaper step, and fits the existing scaled-picture-while-repainting design.
7. **Graphics.** Done: hill shading, cast shadows that follow the sun, day and night with lights, seasons, oaks and taller buildings, cottages that spread round towns (changelog, top). Open: look at all of it in a real browser (nothing here has seen one), and the repaint cost of the sun and season steps on a phone; Classic has none of these options. Ideas not scheduled (map themes, an isometric view) are in the parking lot.

## General simulator: mods, scenarios and calibration (planned)

The goal: use the engine as a general simulator, and in particular to **rebuild a past economy, tune parameters and add events until the trends match the record, then project forward**. The engine is already close to what this needs: it is deterministic from a seed (events and chance use seeded generators), it runs headless in Node, every rule lives in `gamedata.json` and any rule can be overridden by path (`applyRules`, `S.rules`), and mods can hook every step. What it is not yet is a model of a real economy: it is a stock-and-flow system with one aggregate population and a scripted decision-maker (automation), so it suits macro questions (population, output, prices, land use, shocks) and not individual behaviour. Planned, in order:

1. **Calendar and units.** Map game seconds to a calendar (a scenario says how many years a game hour is, and the start date) and let resources and jobs carry a unit, so a series can be compared with real figures. Needs the population model to be demographic (births and deaths in proportion to the people, food as the limit), which is the first step of it (done: see the realism pass below).
2. **Observables.** A scenario names the series it cares about (population, output of a resource, a price index, tiles held...) as expressions over the state, sampled at a fixed interval and exported as CSV or JSON. The stats history already records most of this; the work is naming and exporting it, and doing so headless.
3. **Scenario files.** One JSON file: rule overrides, the starting state, a timeline of dated exogenous events (a plague, a harvest failure, a new technology arriving at a known year), and the target series with their source. Dated events are separate from the random ones in `gamedata.json`, so a fit can tell what had to be imposed from what the model produced itself.
4. **Calibration tool** (`tools/calibrate.js`, Node, no dependencies). Runs a scenario headless, scores it against the target series (error per series, weighted), and searches over the rule paths the scenario marks as free with bounds: first random search and coordinate descent, later the parallel evolution you have floated (the run is deterministic and cheap, so it parallelises over seeds and candidates). It must split the record: **fit on the early part, check on the held-out later part**. Adding parameters and events until a curve matches will always succeed on the data it was fitted to, so only a fit that also predicts the held-out years tells you anything, and the tool reports both errors.
5. **Projection.** From the calibrated model, run many seeds past the end of the record and report a band (median and spread) instead of one line, with the held-out error shown next to it as the honest measure of how far to trust it.
6. **Packs.** A mod becomes a pack: a folder with its own `gamedata.json`, optional scripts, scenarios and a `modules.json` listing which core modules to load, so a pack can leave out war, colonies or the map and present its own panels and charts. The game is then one pack among others, and the engine plus the headless harness is what a simulation pack runs on.

Open questions: how an economy with real prices fits a game whose trade is barter at stock-dependent prices (a price model may be the first pack-sized piece of work); whether individual settlers (age, skill) are ever needed, or pools and cohorts are enough; and how much of the automation's behaviour should be a fitted parameter (the planner constants are now in one table, `AUTO_TUNE`, so they can be searched).

## Packs and the first macro model: what is missing

Steps 2 to 6 of the plan above exist in a first form (see the changelog for what they are). What they do not do yet:
- **No real data.** The GDP reference trend is a placeholder; growth, inflation and unemployment references are optional and empty. Real series (World Bank, IMF, Maddison) have to be supplied (`tools/importseries.js` converts World Bank CSV downloads) before the model means anything; I could not fetch them from the build environment.
- **The macro model** now has three blocs, output, unemployment and inflation (v0.2), but still no trade, prices of anything but the general level, money or finance, and no regions below the three blocs; the 1960 shares and the shocks' sizes are assumptions. The search in `runmod.js` is a plain random search; with one real-ish series and about 25 params it overfits and pushes params to their bounds, which the held-out error shows. Next for it: real series for all four indicators, fixing what outside knowledge fixes (shares, shocks) before searching, a smarter search (and parameter uncertainty in the band), regional detail.
- **Projection** is an ensemble with random shocks from the end of the data (`runmod.js --project`, and a band in the Indicators panel). It has shock uncertainty only, and no stored "what if" scenario variants yet (a second scenario file, switchable).
- **Map features** cannot yet be switched individually (only whole panels, or anything a CSS selector names); a layer registry in `ui-map.js` would do it.
- **Mod scripts run with full access** in the shared global scope: fine for your own, not for untrusted ones.

## Realism pass 1 (Dec 2026): what is left

Done (deposits not worked into a full store, a demographic population, the idle-hands rule, one tuning table: see the changelog). Still to do from the review: give the personalities real `tune` values and check they differ in play (the Scholar leads the Builder by a wide margin; the table is the way to even that out), and re-save the balance baseline.

## Known weak spots (from the balance report)

- After the repeatable techs, often empty: bronze and copper (one seed), sand (one seed). Often at capacity: food (about half the time).
- Gauges: no longer pinned at 1.00 (expectations per era and per 1000 settlers; culture opens policy slots). Health still sits at 0.80 to 0.99 and security near 0.9; see item 2.
- Per-town stockpiles and gauges: towns still share one pool.

## Overseas colonies and war: status

Done:
- Town Hall, founding a town by sea, transport boats carrying goods home (one link factor for all colony land).
- Military pools with strength (soldiers in Barracks, warships in a Naval Yard), with automation and AI for all of it.
- Land war (`war.js`): a front per neighbour, slow and statistical, tiles change hands; neighbours declare war, sue for peace and accept or refuse yours through `Settlement.policy.war`. Wars happen in headless play.
- The Neighbours panel shows each neighbour's army and militia, and has a Diplomacy block.
- The war-game harness `tests/wargame.js` (one 2.7 h seed: default policy 0.398, passive 0.382, naive hawk 0.353, measured before the repeatable techs).

Still to do:
- Choosing where a Town Hall goes when building it by hand; a town's own stockpile and gauges; per-resource cargo and routes between towns; trips with a visible hull on the map.
- Landings (taking a coastal tile from the sea), plunder or capture instead of razing, war weariness or a cost to keep fighting.
- Balance: wars are rarer since the repeatable techs and students (seed 1, 3 h, Ruthless neighbour, Close: a war at 143 min before; none now, because your automation raises an army as big as theirs and they want to be 1.1x ahead before they declare; `--army off` brings the war back). Whether that is right is a design question. Attrition and unit build time (in a 3.4 h Ruthless "Close" game both armies melted faster than they could be rebuilt, units being built one at a time at 30 s each); how your own automation should fight; whether a Ruthless neighbour should strike a player with no army.
