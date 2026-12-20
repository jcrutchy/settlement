# Tests (optional, Node only, no dependencies)

`node tests/run.js` plays scripted runs and compares them with recorded results, each layer of the game on its own and then together (about 3 minutes). `node tests/run.js --quick` skips the four slowest layers (world scenarios, economy rules, expansion level, AI skill) and takes about 40 seconds: use it while working and run the full set before a commit.

- `scenarios.js`: three runs (manual play; automation; neighbours with trade, catch-up and save/load). A state hash is taken at checkpoints.
- `golden.json`: the hashes. They were first recorded from the single-file version of the game before it was split into modules (so a pass then meant the split changed nothing), and are re-recorded with `node tests/record.js` whenever the data or rules change on purpose; the last re-record was for the content expansion.
- `harness.js`, `adapter.js`: load module files into a Node `vm` with a fake clock; with no page stubs for the engine layers.
- `page.js`, `loader.js`, `mod.js`: the page layer, the real `index.html` loader, and the example mod.
- `ui.js`: the panel registry and layout, the `act()` whitelist, second-screen copies (the copy renders the same numbers, actions are forwarded, nothing is saved), the live sanity check, and a check that no two files declare the same global name.
- `files.js`: reads the script list from `modules.json`, so tests follow when a file is added or split.
- `browser.html`: the same ideas in a real browser (open it from a local web server; it saves your game and settings first and restores them after): real columns, clicks, layout persistence, and a second-screen window controlling the main one. The title says ALL PASSED or N FAILED.

If you change rules or balance on purpose, the hashes will differ; run `node tests/record.js` to take new ones. Delete this folder any time; nothing else uses it.

- `earth.js`: the real-Earth maps, sinusoidal and Mercator (known places, start regions, save and load with neighbours, and east-west wrap-around on Mercator).
- `expansion.js`: the automation expansion level (the default level is the old behaviour; higher levels hold more land). Takes about 40 s.
- `zoom.js`: the zoomed-out world view (zoom limit from the map width, coarse blocks, wrapped copies of your town).
- `mapcache.js`: the map's cached picture (drawn once and moved while you drag; repainted when the zoom settles, the margin runs out or something it shows changes; selection and flow lines drawn over it), the far view's block bitmap, the chunked terrain grid, and the fallbacks with no offscreen canvas.
- `renderers.js`: Classic and Painted draw at every zoom, on generated and Earth maps, with every option on and off and with or without offscreen canvases, and never pass the canvas a NaN.
- `weather.js`: the sky from events (an event with sky data records `S.sky`, it eases in and out and ends, every kind draws at every zoom, clouds thicken in a storm and clear in a drought, the data checks) and fields changing colour through the year
- `roadhaul.js`: roads speeding up hauling (the haul distance with each tech, strength 0 and half, ruined roads, the range, the stone upkeep, roads decaying unpaid, and the data checks for `map.roads`)
- `roads.js`: the road network (`roads.js`): buildings joined nearest the depot first, traffic adding up on the trunks, bridges over a little water and none over a lot, isolated buildings left alone, the same sides met on both tiles of every shared edge, the cache and the merged network, and Painted drawing it at every zoom
- `atmosphere.js`: the sun, time of day and season behind Painted's light options (`atmosphere()` in `ui-map.js`): where shadows fall at each hour, how dark the night is, the seasons and their tint, that the cached picture's key moves only in whole steps while the tint moves smoothly, that the once-a-second check redraws only when something showed a change, and that a saved choice no longer on offer falls back to its default.
- `colonyui.js`: the colony UI (panel, Settle by sea button, shore rings).
- `pools.js`: the shared pool API (settlers and fleet pools answer poolInfo alike; reading settlers stores nothing; boats and transports berth, build and launch the same way).
- `military.js`: soldiers and warships (berths, strength), automation of the military, transports and town founding, and which AI skill levels use them.
- `perf.js`: the caches that keep the game fast (the owned-tile list, the per-tile terrain rule behind canPlace) never change an answer. A test that edits `S.own` by hand must call `ownChanged(S)` or `rebuildWorld(S)` afterwards.
- `sea.js`: the sea war (sea control from fleets, blockade of the colony haul link, raids on the coast, peace lifting it all).
- `stats.js`: the stats history (army and war columns, an older history kept when columns are added), the war records written for stats.html, and the war cards.
- `slots.js`: policy slots (culture opens more per group, a full group gives up its weakest, automation fills free slots), the `minEra` unlock gate, era-gated needs and event era limits.
- `repeat.js`: repeatable technologies (levels stack, each costs more, costs are capped at what a stockpile holds, max levels, old numbered tech ids become levels on load) and the student reserve job.
- `popmodel.js`: the population model (births in proportion to the people, deaths that rise as health falls, growth held back by a thin food store) and the cap on working a deposit when the store is full.
- `tune.js`: the planners' tuning table (`AUTO_TUNE`): built-in values, overrides from game data and per settlement, and AI personalities carrying their own.
- `packs.js`: packs (`mods.js`): manifest checks, merging data, overrides and the before/after events, params, the calendar, dated shocks, observing and fit error, and the macro pack run end to end.
- `packpage.js`: the macro pack in the whole stub page (replaced rules, hidden panels, the Indicators panel, a save that records the pack).
- `urlmods.js`: choosing mods from the address (`?mods=a,b`, `?mod=a&mod=b`, `?mods=` for none): the pure rule, refusal of anything but plain names, and the real page loader booting with and without them, with saves kept apart.
- `importseries.js`: `tools/importseries.js`, a World Bank indicator CSV turned into a reference trend (row by code, missing years, `--rebase`, `--from`, refusals).
- `towns.js`: the Town Hall (a second town: depot, housing, 12-tile spacing, never built by automation), founding a town by sea, and transport boats carrying goods home from colony land.
- `waterclaim.js`: the on-foot limit on claiming water in a row (2 tiles, 4 with Seafaring; straits can be crossed, oceans cannot).
- `save.js`: saves of another version, damaged or foreign files are refused with a reason; the unusable save is kept; JSON import replaces the game only when valid.
- `autosea.js`: Colonise by sea automation (builds boats and settles shore by itself; does nothing when off, without a port or without means).
- `colony.js`: colony boats and sea expeditions (ports give berths and reach, boats are built and sail, an expedition settles a shore tile, refunds, saves).
- `flows.js`: the resource flow lines (routes match the hauling model, show only when zoomed in, pulses move).
- `aispread.js`: where new AI neighbours settle (Close to Remote, and Scattered across the continents on a real-world map).
- `ailevel.js`: the AI skill levels (the default level changes nothing; levels set a neighbour's expansion, pace, rivalry and automations; sharper holds more land). Takes about 25 s.
- `content.js`: plays every job, building effect, tier and policy in `gamedata.json`.
- `validate-data.js`: runs the data validator (shape and reachability) from the command line.
- `soak.js`: long headless runs with automation on (`node tests/soak.js --hours 12 --seeds 1,2,3`; options `--preset`, `--neighbours`, `--stall`, `--csv`). Not part of `run.js` because it takes minutes. Reports when techs arrive, the longest stretch with no progress, resources often empty or at capacity, and invariant violations (NaN, negative, over capacity); exits 1 on a violation or a long stall.
- `wargame.js`: the war-game harness (`node tests/wargame.js --seeds 1,2,3 --hours 3 --level Ruthless --spread 0 --policy tests/policies/hawk.js --json out.json`). Options: `--jobs N` plays the seeds in N processes at once (same results as one after the other); `--army off` turns your military automation off so a neighbour attacks reliably; `--fleet N[,M]` gives you N and each neighbour M berthed warships at the start, so the sea war can be seen (`--fleet 0,4` for a neighbour with a fleet and you with none). Your settlement on full automation against neighbours; per game it reports when the lands touched, when and by whom the first war began, tiles taken and lost, soldiers fallen on each side, army peaks and a default score for the neighbour. `--policy` runs a script inside the game that assigns `Settlement.policy.war` (see `war.js`), so a smarter neighbour can be scored against the hand-written default without touching the engine; `tests/policies/` has a passive control and a naive hawk. One seed of 2.7 hours takes about 1.5 minutes. `run.js` only smoke-tests it.

## Balance report

`node tests/balance.js run relaxed <seed> [hours]` soaks one seed with every automation switched on (about 2 minutes for 8 hours) and saves a summary in `tests/balance/`. `node tests/balance.js report` turns the saved runs into a one-page table with deltas against `tests/balance/baseline.json` and flags problems: an exhausted tech tree, mostly idle settlers, no policies, invariant violations. `report --save` makes the current runs the new baseline. Run seeds 1 to 3 before and after any content or rules change, and re-save the baseline once a change is accepted. `soak.js --auto all` and `--json file` are the options behind it.
