# Changelog and findings
## Auto-play and tier goods (Jan 1, 2027)
- While a tenth of the settlement is studying, full auto adds a workshop (at most one every 2 minutes) for a consumed good that has run out, and staffs it from the students.

## Droughts and wet seasons (Dec 31, 2026)
- With pressures on, the last 4 of every 20 minutes are a drought (less food: 15/30/45% by severity) or a wet season (15% more), announced 2 minutes ahead. Farms beside fresh water and the Great Aqueduct soften a drought.

## Carts and town stores (Dec 31, 2026)
- New Carter job (needs a Town Hall): each adds cart capacity. With idle settlers on automatic, carters are hired and released to match, up to a tenth of the population.
- Land towns no longer also lose a share of goods to distance. Longer routes slow their carts instead (`map.carts.slow`).
- Carts show on the map as dots running to the capital: red where the road is full, amber where the capital's stores are. The flow lines switch hides them.
- A town joined by land holds its surplus locally; carts bring it home at `map.carts` rates (faster by road, wheelwrighting, paving). A full local store wastes the excess. Yours only; overseas towns still use boats. Balance not re-measured.
## Town flows (Dec 30, 2026)
- A Towns panel (from the second town) shows each town's share of homes and what it makes and uses a second. Display only: stock is still shared. The split is an estimate from where workplaces, deposits and homes are.
- `tests/soak.js` now loads Great Works and pollution. The balance baseline has not been re-measured.

## Shared tiles (Dec 29, 2026)
- Up to four of the same small building (footprint a third of a tile or less) share a tile. New ones fill a started tile first.

## Building footprints (Dec 29, 2026)
- `size: [width, depth]` in tiles for buildings in gamedata.json (default half a tile). The painted map draws to it.
- A road cannot cross a building that fills its whole tile. Maximum zoom doubled.

## Bigger mountains (Dec 29, 2026)
- On the painted map, many 2 by 2 blocks of clear hills are drawn as one large peak. Drawing only.

## Roads through built tiles (Dec 29, 2026)
- A road can now cross a tile with a building. The painted map draws that building smaller, in the corners, clear of the road.

## Saving for land (Dec 28, 2026)
- Fixed: a settlement with no free tiles could stop growing because converters (sawyers, charcoal burners) ate the wood needed for the next claim. Job automation now stands them down while that price is short and arriving slowly, but only after land has all but stopped (under 2 claims in 15 minutes).

## Land villages (Dec 28, 2026)
- With Navigation (which unlocks the Town Hall), 40+ people and room under `automation.towns.max`, the land automation claims out to distant deposits, founds a town and lays a road home. `automation.towns.land: false` turns it off.
- Fixed: land villages were treated as overseas colonies (20% delivered without boats). A town joined by land now sends goods by cart: less the longer the walk, more by road (`map.cart`).
- Not yet measured in a long game or seen in a browser. Towns still share one stockpile.

## Roads take their own tiles (Dec 28, 2026)
- A tile with a built road takes no building or Great Work. "Road to here" goes round buildings where it can and never paves under one.
- Not changed: the drawn footpaths (cosmetic), and old saves keep any building already on a road.


## Web Worker (opt in: add `?worker` to the address)
- `worker.js` runs the engine (modules.json `"engine"`) and owns the clock; `host.js` is the page's side. The page draws and saves a copy of the state and sends commands.
- Copies are written into the existing objects (`adoptState`, link.js), so caches such as the map picture stay valid. The second screen uses it too, and no longer repaints its map every second.
- With mods on, or if the worker cannot start, the game runs on the page as before.
- A hidden tab keeps playing live in the worker (events and war included) instead of being caught up later.

## Fixed ticks and commands
- `advance` now runs whole ticks and carries the remainder, so game time no longer depends on how evenly the browser fires the timer.
- Player actions moved to `commands.js`: queued, run between ticks, and announced as a `"command"` event with the game time.
- Your automation is part of the tick (`"ticked"` event) and its purchases are paced by game time (`S.autoBuyT`), not the wall clock. `?perf` no longer has a separate `auto` row.
- `tests/replay.js` checks that the same commands give the same game. `tests/golden.json` re-recorded for the new save field; the scenarios otherwise match.

## Smoother late games with neighbours
- Neighbours are stepped every few seconds (`ai.stepEvery`, never less often than they make decisions), spread across ticks.
- Panel rebuilds caused by automation are gathered up and drawn at most every 3 s. Your own actions and new unlocks still draw at once.
- A long simulation step can deliver more than one settler or death (at most one per second of step), which also applies to away catch-up.
- Fixed the water and power views freezing all map animation west of the map origin (the pulsing ring was given a negative radius).
- The map animation loop now carries on after a frame that throws, and logs the error once.
- Golden test results re-recorded.

## Commuting

Workplaces beyond `map.commute.free` travel from a home make less. Auto-placement puts workplaces near homes and homes near far workplaces. The walker button on the map shows who is too far. Only distance counts, not how many people a home holds.

## Built roads

"Road to here" lays a paid road from the nearest town; the storage automation does the same for badly hauled deposits. Travel over a built road costs 0.4. One level only, no capacity or congestion yet.

## Travel cost and land use

Placement, claiming and hauling measure terrain travel cost (`move` per terrain, 8 directions) instead of counting tiles. Buildings use `land` out of `map.landPerTile` and that share of the tile's deposit is not worked. Balance baseline not re-measured.

What was done and measured, with the numbers behind it, moved out of [ROADMAP.md](ROADMAP.md) so that stays short and forward-looking. Dates are 2026.

## Great Works, pollution, GPU smoke and speed (Dec 25, 2026)

- Great Works with a repeatable Monument; builders come from idle and student settlers.
- Pollution with four severity levels, the Grove, and an Environment panel. `tests/golden.json` re-recorded for the new building.
- `gl-fx.js` draws drifting smoke and light on Great Works; it only slows its own frame rate when the page is busy, and no longer softens edges.
- Help: pages for Great Works (`work:`), and new sections in the Help panel.
- Auto-play: an opt-in Great Works category, and workshops sited away from homes and farms.
- Tests: `tests/works.js`. Not yet play tested; frame cost not measured on real hardware.

## Pop-out windows (Dec 24, 2026)

Fixed: popping out the Land panel failed to load ("reading 'own'"), as the map drew before the first state arrived. Popped-out panels now take the full width, with lists in as many compact columns as fit.

## Power (Dec 23, 2026)

Waterwheels (by fresh water) and windmills power workshops in reach: 30% more output from the same inputs. Auto production builds them. Bolt button on the map for the power view; sails and wheels turn; hauling lines are hidden in the water and power views.

## Water (Dec 23, 2026)

Homes need water (wells, the new water tower, aqueducts, the town centre, or a river or lake next door); the share reached is now a term of health. Auto welfare builds sources. The drop button on the map shows coverage, pipes and dry homes. Old saves are not considered.

## Work you can see (Dec 23, 2026)

Fixed: the soft top and bottom edges of the map flattened the sea there.

Painted renderer, zoom 16 up: at worked deposits the goods rise, chips fly and porters carry loads to the nearest depot (straight lines, not by road). Display only. Option under Life.

## Lamplit water (Dec 23, 2026)

Fixed: water near lights at night drew flat (no swell or surf), because `gl-fx.js` told water by colour alone.

## Map width, and the pinned map (Dec 23, 2026)

Fixed: panels under the map scrolled over it (the glow-up's panel fade made them paint on top). New: Display > Map width (one column, two, or full width) on wide screens; column arrangement is unchanged.

## Sea and shore (Dec 23, 2026)

`gl-fx.js` now takes a small grid of the tiles around the view (water, distance to land, beachable) and draws depth colour, swell, sun glitter, whitecaps, surf and sandy beaches on plain coasts. Terrain sprites are still the 2D painter's. Checked with a software GPU only.

## Glow-up (Dec 23, 2026)

- `gl-fx.js`: a WebGL2 pass over the map (moving water, bloom on warm lights, sun shafts, soft edges when close, grading). The sparkle button on the map turns it off; off by default with reduced motion.
- New backdrop, panels, title and button styling (end of `style.css`).
- Painted is now the default renderer (a saved choice of Classic is kept).
- Checked in headless Chromium with a software GPU only; frame cost not measured on real hardware, a large game or a phone.

## Wildlife (Dec 23, 2026)

Painted renderer, on by default ("Birds, jumping fish and fireflies" under Life): flocks of birds with shadows by day, fish jumping when zoomed in, fireflies in the woods at night. Drawn live from the clock, nothing saved. Checked in headless Chromium; frame cost not measured on a large game or a phone.

## Hauling speed-up (Dec 22, 2026)

On a synthetic large game (8 neighbours, about 2100 tiles) most of a tick was `haul()`. Each tile's deposits and its distance to the nearest depot are now kept (`nearDepot` in `map.js`), and so is each tile's walk by road (`roads.js`). About 195 ms a tick to about 85 ms in Node; no change to how a game plays. Not yet measured in a browser.

## Cloud sync: saves over 1 MB (Dec 2026)

A long game (108 h, 5024 tiles, eight neighbours: about 2.3 MB saved) failed to push with "Push failed: Unexpected end of JSON input". Cause: GitHub's gist API returns at most 1 MB of a file and marks it `truncated`; the check that runs before every push (is the cloud ahead of this device?) parsed the cut-off text, and so did Pull. Writing is not limited the same way. Now `gistGet` fetches the whole file from `raw_url` when it is truncated (sending no token, so the browser makes no preflight request) and says in plain words when it cannot read what it got. Still open: every push downloads the whole cloud save to compare revisions, and a gist file over 10 MB cannot be fetched this way at all. Compressing the save (the browser's `CompressionStream`, JSON compresses about tenfold) or keeping a small second file with just the revision would fix both; not done. Tests: the gist cases in `tests/save.js`, with a fake `fetch`.

## Roads as a mechanic, weather from events and seasonal fields (Dec 18, 2026)

Two things in one go. The first changes the economy (a little, late, and switchable); the second is only drawn. Both tested with the whole suite; neither seen in a browser.

- **Roads speed up hauling** (`G.map.roads`, new; `roadReach()` in `roads.js`; used by `haul()` in `map.js`). With a tier's tech, every road tile of at least its level (1 track, 2 road) is walked at `step` tiles of distance instead of 1; the lowest step of the tiers you have wins. The haul distance of a deposit tile is the smaller of the straight distance to the nearest depot and its walk to a road tile within `range` (2) plus that tile's cost from a depot, found with Dijkstra from the depots along the sides the roads leave their tiles by. Tiers: wheelwrighting 0.7 for tracks and roads, and a new tech, **Paving** (Stonecutting + Wheelwrighting), 0.6 for tracks and 0.4 for roads. `strength` scales the saving from 0 to 1 and is a new-game rule (*How much roads speed up hauling*). `haul()` says `road: true` when roads are helping, and the Land panel adds "(roads help)". A patch of deposit 9 tiles from the depot comes in to 8.0 with carts and 7.4 with paving in the test.
- **Upkeep**: every road tile in use (good enough for a tier you have) costs `upkeep` (stone, 0.00004 a second) in the flows. Unpaid, the roads' condition (`S.cond.roads`, like a building's) falls at the same rate and their effect fades down to half; the haul distances are worked out again as it moves. Without a road tech there is no upkeep, no cost, and `haul()` is exactly what it was.
- **Weather from events**: an event can carry `sky: { kind, dur }` (rain, snow, mist, dry, fire, dust, eclipse, comet, festive); when it fires the engine records `S.sky = { id, kind, t, dur, seed }`, which is saved and nothing else. `world.sky()` / `skyNow()` give its strength (eased in over the first eighth and out over the last third), and `drawSky()` draws it live over the cached picture, from the clock alone: rain with lightning in a storm, snow, mist, a yellow haze with no clouds in a drought, flames and smoke on a few of your buildings in a fire (and their glow at night and by day), dust, an eclipse, a comet that crosses the sky, and bunting, lanterns and sparks in a festival. Clouds thicken in a storm, clear in a drought and fill in a mist. Villagers and carts stay indoors in rain, snow, dust, a fire or an eclipse. 15 events are tagged; the validator checks `sky`. The `weather` option in Painted switches it off.
- **Seasonal fields**: farms and flax fields go through the year by their place's own phase (`ph` on the season, which follows latitude and hemisphere): bare soil, shoots, ripening, ripe, stubble with hay bales (close up), bare again and white under the snow; flax is blue in early summer. Climates with no seasons stay ripe.
- **Tests and the golden hashes** (`tests/golden.json` was re-recorded with `tests/record.js`, which is what it is for: a change that is meant to alter how a run plays out). I checked that this is the new content and nothing else: a copy of the tree with roads at strength 0, no `sky` data and no paving tech still matches all 21 of the old hashes, with `roads.js` loaded. What moves them is the new state (`S.sky`, the first time a tagged event fires), the paving tech (the AI researches it) and roads helping once wheelwrighting is known. `roads.js` is now in the engine module list (`ENGINE` in `tests/run.js` and the lists in the other test files), since it uses nothing from the page. `tests/ailevel.js` now compares the AI levels on totals over three seeds (26, 27, 29), like `expansion.js`: on one seed Normal and Ruthless tied (134 and 134), over three it is Easy 270, Normal 433, Ruthless 455.
- **Cost**: the network is rebuilt only when where the buildings are changes (a signature over the buildings, behind the state's `rev` and tile count as the free check; claiming bare land no longer rebuilds it: 469 rebuilds in a 30-minute game became 45), and the Dijkstra result is kept per network, techs and condition. Without a road tech none of it runs.
- Tests: `tests/roadhaul.js` and `tests/weather.js` (see tests/README.md).

## Graphics: paths and roads (Dec 18, 2026)

Drawn only: nothing is saved, simulated or changed in the economy. Still never seen in a browser (frames drawn in Node, and tests).

- **The network** (`roads.js`, new; `world.roads()`): worked out from the buildings, so it can never disagree with them. Buildings are joined nearest-the-depot first, each to the nearest part of the network already there (a depot, or a building already joined, within nine tiles, or a depot within fourteen) by whichever of the two L-shaped routes crosses less water and fewer buildings and reuses more road. Depots within thirty tiles of each other are joined too (a road between your towns). A route may cross up to three tiles of water, which get a bridge; one that would have to cross more is not built. Each tile counts the routes through it (a junction counts a route once), which is its traffic: a footpath under 3, a dirt track under 8, a road above that. Rivals' towns get roads too.
- **Painted** (`roads` option, on, in Life): a darker verge, the surface, and from 16 pixels a tile a strip of grass down the middle of a track (pale on a road, white in snow). Each tile draws its half of every side the road leaves by, jittered the same from both tiles so they meet, and a tile with two sides is one curve through its middle, so corners are round and nothing looks ruled. Where a tile and its neighbour differ in level the side takes the wider. Roads turn white-grey with the snow. Bridges have a shadow on the water, planks and rails. Trees, peaks and ground cover keep off the roads, and lamp posts stand beside about a third of the tiles of tracks and roads (from 18 pixels).
- **Alive** (the Smoke and villagers option): villagers walk along their building's own road rather than in a straight line, ox carts shuttle along the busiest roads (up to 24, by day), and the lamps glow at night, each by the night at its own place.
- Tests: `tests/roads.js` (empty without a depot, the exact tiles and sides of a simple road, matching sides on every shared edge, traffic adding up to 6 at the trunk of a row of six, footpath/track/road levels, an isolated building left alone, depot links by distance, a bridge over one tile of water and none over four, the dry route chosen when there is one, the same roads for the same buildings, the cache, the merged network, drawing at every zoom, and the option and bridges adding shapes).

## Graphics: the sun over the world, clouds, close-up detail and a full screen map (Dec 18, 2026)

Written without a browser: it was checked by drawing frames in Node (node-canvas, a development tool, not part of the game) and by the test suite, which gained `tests/fullscreen.js` and new cases in `atmosphere.js`, `renderers.js`, `zoom.js` and `page.js`. Nothing has been timed in Chrome or on a phone.

- **The sun over the world** (`worldsun`, on; Earth maps only, and only with Day and night on). Your town keeps the hour it always had, and from it the sub-solar longitude follows, so every place has its own height of the sun from its latitude, longitude and the sun's declination (which moves through the year when seasons are on and sits at the equinox when they are off). Zoomed out you see the terminator, an orange dusk band and a blue night side, long dusks in the north and short ones in the tropics, polar day and night; zoomed in the light across a screen differs by minutes. The tint is a coarse grid of colours (about twelve pixels a cell, at most 96 columns) stretched over the picture in one multiplied `drawImage`, kept until the sun or camera moves. Town and window lights glow per light, by the night at that place. Shadows and hill shading follow the sun as it is at the middle of the view (hour, five degrees of latitude and three of declination are in the cache key). Made-up maps keep the single hour of the old model, and the old tests for it still pass unchanged.
- **Seasons by latitude** (`latseasons`, on; Earth maps). The southern hemisphere is half a year out, the tropics hardly change, snow needs cold (from about 30 degrees; the poles keep some all year) and autumn colour needs a temperate climate. `world.seasonAt(y)` gives the season of a row of tiles (latitude depends on the row alone, in both projections), kept per step and two-degree band; its `ss` is a string naming exactly the numbers in it, because the renderers key sprite and leaf caches on it.
- **Clouds** (`clouds`: off, shadows, or clouds and shadows; shadows by default). One 256-pixel tileable noise bitmap, made once, in a dark and a white version, laid over the picture as repeating patterns at two scales and speeds, drifting east and a little south; the shadows are shifted away from the sun. Clouds fade out between 2 and 12 pixels a tile so that what you play on stays clear. They repaint the overlay about 12 times a second (80 ms), the flow lines 30 times, and a map with neither is still never repainted for time passing.
- **Smoke and villagers** (`life`, on, at 18 pixels a tile and more). Smoke rises from foundries, kilns, stone houses and the town fire; up to 48 villagers walk between your town centre and the buildings within six tiles, and sleep at night. Drawn live over the cached picture, and capped.
- **Deeper zoom**: the limit is 224 pixels a tile (it was 96). From 40 pixels a tile there is another level of detail (`lv` 2): five-tier jagged pines on barked trunks, oaks of leaf clusters on a forked trunk (bare branches in winter), shingle courses, a stone footing, framed windows and door handles on the buildings, a window and chimney on cottages, and ground cover (`groundcover`, on): grass blades, flowers in spring and summer, leaf litter under trees, pebbles on hills, a few strokes and dots a tile in a handful of paths. The ground bitmap gets more pixels a tile as you go in (up to 14), so it stays smooth.
- **Light and relief**: hill shading is now lit from where the sun is (Sobel gradient of the terrain heights along the shadow direction, stronger when the sun is low) instead of always from the north-west, with a soft darkening of valley floors (`ao`, on). Peaks stand 12% taller and cast longer shadows. Sun glitter (`glint`, on): short bright dashes on a share of the water tiles, more of them the higher the sun, none at night.
- **Full screen map**: ⛶ on the map or **F** (see the README, *Panels and second screens*). The whole Land panel fills the screen, so the claim, move and demolish buttons and the tile line stay; there is a corner readout of local time, season and position. The map's pop-out button now opens a big window (`?panels=land&full=1`) that fills itself and, in Chrome, asks once to be moved to your other monitor (`getScreenDetails`).
- **Safety**: every new effect (clouds, villagers, world tint, lights) runs inside `safely()`, which switches an effect that throws off for the session and says so once in the console, so an untested corner of the new code cannot break the map.
- Tests: `tests/fullscreen.js` (toggle, refusal, keys, map-only window, corner readout), the world sun (noon and midnight on opposite sides of the world, afternoon shadows to the east, keys moving by hour of sun, seasons by latitude and hemisphere, the multiplied tint), every new option at every zoom to 224, with and without offscreen canvases, and ground cover adding shapes only up close.

## Graphics: light and life for the Painted renderer (Dec 2026)

New Painted options, all in the Display panel (grouped as Terrain, Light and time, Life). The ones that only add detail are on by default; day and night and seasons are off, because they change the look of the whole map.

- **Hill shading** (`relief`, on): a height for every terrain (the middle of its `gen.elev` range, water a little lower), and the ground colour brightened where land rises towards the south-east and darkened where it falls away, so hills and coasts have relief. It works on any map, generated or Earth.
- **Shadows cast from the sun** (`sunshadows`, on, needs Shadows): a strip from the foot of a tree, peak, cottage or building to where its top falls, drawn in one path with the soft patch at the foot, so overlaps do not darken twice. With day and night off, shadows fall to the south-east; with it on they follow the sun by the hour (west in the morning, north at noon, east in the evening, long when the sun is low, none at night).
- **Day and night** (`daynight`: off, or a 24, 12 or 6 minute day): worked out from `S.time`, so a saved game, a second screen and the catch-up after being away agree and nothing is stored. The tint (orange at dusk, blue at night) is one multiplied fill laid over the cached picture, and **lights** (`lights`, on) glow from buildings, the town centre and as a soft pool round each town. The tint changes smoothly and costs one fill; only the sun's hourly step repaints the cached picture.
- **Seasons** (`seasons`: off, or a 60, 20 or 8 minute year): autumn browns the grass and turns the oaks, winter whitens land (forest least, plains most), puts snow on pines, oaks and peaks and pales the sea, and spring greens things. The year starts in early spring. The picture repaints a twelfth of a year at a time.
- **Oaks and taller, more varied buildings** (`tall`, on): about four in ten forest trees are round-crowned oaks that follow the seasons; town houses, libraries, stone houses, foundries and kilns are taller, stores and looms wider, and foundries and kilns have a chimney (with smoke when zoomed in).
- **Cottages round towns** (`village`, on): small houses on free, level land held by a settlement, thinning with distance from its towns. How far they reach grows with the square root of the population, in steps (half a tile, then a tile, then two tiles from 12, never past 16) and only ever grows, so the picture repaints only when a town has grown a step (changed after the first real-browser grab: see Performance). Neighbours' towns grow too.
- The mechanism: `atmosphere()`, `drawAtmosphere()` and `atmoTick()` in `ui-map.js`; `world.atmosphere()` and `world.settlements()` for renderers; the sun, season and town radius (in steps) in the cache key; and Display options that can be lists (`type: "select"`) and fold-out groups (`group`). Tests: `tests/atmosphere.js` and the new cases in `tests/renderers.js`. Not yet seen in a real browser.

## Performance

### Measured in a real browser, Dec 17 2026 (a long game, `?perf`)

A game 6523 minutes (108.7 h) old on the real Earth map (Mercator), seed 21742358, 5024 tiles owned and 1337 free, 8 neighbours, after about 0.7 minutes of page time, in Chrome. Milliseconds, average and worst of the last two minutes:

| phase | avg | max |
|---|---|---|
| tick (the whole one-second step) | 228.2 | 739.1 |
| advance (engine, neighbours, trade, war) | 146.4 | 713.5 |
| renderAll (rebuild every panel) | 99.8 | 219.4 |
| mapBase (repaint of the cached map picture) | 85.4 | 379.1 |
| atmo (the new once-a-second sun and season check) | 31.4 | 420.6 |
| save | 16.2 | 16.2 |
| renderDynamic (the numbers) | 12.1 | 30.1 |
| auto | 9.2 | 240.4 |
| mapDraw | 5.5 | 60.6 |
| history, link | 0.4, 0.0 | 7.1, 0.1 |

The timer ran 278.5 ms late on average (725 max); 72 fps; 31 long tasks totalling 11.6 s in the 42 s window (28% of the time). The map picture was rebuilt whole 14 times, slid twice, patched 13 times and drawn 386 times. DOM nodes 3743 (no growth), heap 72.5 MB (falling, so collected), storage 2350 KB (no growth), history rows 360/288/41, 20 log lines, no wars.

What it says: the cost is scale, not a leak. `advance` at 5024 tiles and eight neighbours is about 13 times the 4 h, one-neighbour figure below (11 ms) for about 9 times the tiles and 8 times the neighbours; `renderAll` was 3 ms in a 2 h game and is 100 ms here; and the map was rebuilt about every 3 seconds, far more often than the once a second the cache was built for.

**The `atmo` row was a regression from the light and life update, and is fixed.** Two causes. `settlements()` found each town with `towns()`, which looks at every owned tile, for all nine settlements, on every call (once a second from `atmoTick`, and twice per map draw). And the cottages' reach, from the town's population in steps, was in the cached picture's key, so a town's population wobbling across a step (settlers dying and being born) changed the key and repainted the whole map, charged to `atmo` (420 ms at worst), over and over. Now the town positions are cached until `mapSig()` changes, a town's reach only ever grows and is capped at 16 tiles (and moves in steps of two from 12), and `?perf` shows a row per panel (`p:<id>`) and one for `flows`, with the 20 costliest rows on the overlay (Copy has them all). The 14 rebuilds are probably not all from this; a second grab will show how many were.

### Measured in Node, Dec 17 2026

Relaxed game, seed 1, every automation on, one rival, headless: the cost of a game-second of engine, automation and neighbours. A phone will be several times slower.

| game time | settlers | tiles | ms per game-second |
|---|---|---|---|
| 10 min | 14 | 16 | 3 |
| 30 min | 126 | 79 | 6 |
| 1 h | 507 | 176 | 12 |
| 2 h | 1384 | 288 | 11 |
| 3 h | 2220 | 401 | 13 |
| 4 h | 3054 | 535 | 11 |

With one neighbour the cost plateaus at about 1% of a core a second, and the save is 74 KB at 4 h (the real-browser grab above, at 108 h with eight neighbours, is 13 times that). **Offline catch-up** (`advance`, without automation, at a 2 h game): 0.4 s for 10 minutes away, 1.4 s for an hour and 5.0 s for the full 8 hours (`maxOfflineSec`), all of it a synchronous freeze of the main thread when the tab comes back. A CPU profile of 600 ticks of a 1.5 h game: `eff()` and its helpers about 24% of the tick (it re-sums every building, tech and policy effect on each call), the hauling rebuild (`haul`, `terrainAt`, `dist`, `dterr`) about 12%, and `log()` about 2% (a `toLocaleTimeString` per line, even when quiet). Note that `strength()` reads `S.cond`, which wears every step for buildings with upkeep, so the effect totals are not constant between builds: a cache has to keep the upkeep-free part keyed on `S.rev` and recompute the rest.

### Earlier measurements and work

6. **Performance.** Two parts. (a) The simulation: after 2 game hours with one neighbour a second of play costs about 5.5 ms, of which the engine step for one settlement is 0.6 ms and the tick handlers (the neighbour stepping its own economy and automation, marketTick, war, pools) about 4.9 ms. A profile of a 1 h war game shows no single hot spot: `eff` (sim.js, the effect totals) 8% of the time, then `toward`, `add`, `owned`, `flows`, `tierFloor`, `wants`, `scaled`. Caching the effect totals and the owned-tile list between changes (they only change when something is built, researched or adopted) is the first thing to try. (b) The browser: you reported a long game getting laggy at home. That is not measured here (Node has no page), so the first job is to profile in a browser with a late save: the cost of one tick and one render, how long the DOM lists and the map redraw take, and whether anything grows with the game's length (logs, history rows, war series, DOM nodes). Measured so far, in Node: the save is small (85 KB after 3 game hours with two neighbours, 0.6 ms to stringify), so `saveLocal` every 30 s is not the problem. The **stats history is**: a full history is about 1.3 MB of JSON (984 rows of about 200 columns), and `sampleHist` stringifies and writes all of it to localStorage every 10 s (about 15 ms to stringify, plus a synchronous 1.3 MB write), plus an extra `flows()` pass for the rates. That is a stutter every 10 s that grows with the length of a game until the tiers are full (about 14 days of play). Done: the history is now stored in two keys. The 10 s tier alone (about 490 KB, 8 ms to stringify against 29 ms for the whole history on the same machine) is written at every sample; the 5 min and hourly tiers (about 850 KB) only when one of them gets a row (every 5 minutes), when the tab is hidden, or when the columns change. An older single-key history is read as it is and split at the next write; the stats page reads both keys. Still to do for the history: stop the extra `flows()` pass per sample, and consider appending rows instead of rewriting the recent tier. Read from the code, not yet measured in a browser: (1) the 1 Hz tick calls `renderAll()` whenever automation did anything, which late in a game is nearly every second, and that rebuilds the HTML string of every panel even though `setHTML` then skips an identical write; (2) with an animated renderer (`render-painted.js`) or the flow lines on, `drawMap` runs every frame, and the flow lines scale with the number of tiles and routes; (3) `LINK.publish()` runs every second.

**Measured in headless Chromium** (`/tmp`-style script, not in the repo: a relaxed game fast-forwarded 2 h with two neighbours and everything automated, 300 tiles, 12 panels; software canvas, so absolute times are pessimistic, the ratios are what counts). Per frame: the renderer 4 ms and the flow lines 6 ms (600 routes, two strokes each). Per second: `renderAll` about 16 to 24 ms, of which the Land panel rebuilt and redrew the map (5 ms) and the Structures panel update took 6.7 ms (`canPlace` for 89 buildings: 4.7 ms); the tick itself 4 ms; the history write 5 ms. Done from that: (1) flow lines drawn in batches, one stroke per colour and speed instead of per route: 6.0 ms to 0.4 ms per frame, and repainted at 30 frames a second when only they animate; (2) `renderMap` no longer redraws the map while the repaint loop is running; (3) the Structures panel skips buildings not yet unlocked and unchanged text; (4) `owned(S)` is cached until the tile set changes (45 microseconds per call, asked for hundreds of times a second), which took `canPlace` for all buildings from 4.7 ms to 0.4 ms and is also what automation asks most; the terrain rule per tile and building is cached too. Measured again after these: the Structures update 6.7 ms to 0.2 ms, `renderAll` (build plus update) about 16 ms to about 3 ms, a frame with flow lines about 10 ms to about 4 ms (renderer 3.4, flow lines 0.4). Left: `pop` 1.3 ms and `stock` 0.7 ms per second, the extra `flows()` per history sample, and whatever the real long game shows. Still wanted: your profile of the real long game, since a real GPU canvas, a long log and a larger map will move these numbers.

**Map drawing, second pass (Dec 2026).** Measured in Node with a real canvas (`@napi-rs/canvas`, software, dev-only and not in the repo): before, every drag step, zoom step and flow-line frame repainted the whole map, which cost per frame at 1000 x 700: Classic 12 to 27 ms (zoom 10 to 24) and 77 ms in the far view; Painted 61 to 225 ms (zoom 24 to 10) and about 70 ms far out, so Painted at the default flow-line zoom could not hold 30 fps. Done: (1) the renderer's picture is cached on an offscreen canvas a quarter screen larger on each side (`BASE` in `ui-map.js`) and only moved while you drag; the selection box, flow lines and sea rings are drawn over it, so a flow-line frame or a tap costs about 1 ms. It repaints when the zoom has settled (140 ms; until then the old picture is scaled), when the margin runs out, or when `mapSig()` (tiles and buildings, yours and the neighbours') changes, at most about once a second without a player action; (2) the far view writes its blocks into a small bitmap that is scaled up in one `drawImage` and reused across pans and zooms (about 45k `fillRect` a frame to 1 draw); (3) `world.terrainGrid()` reads terrain from 32 x 32 chunks as a typed array instead of a string-keyed lookup per tile, `world.foreignList()` and `world.owned()` replace per-tile `tile()`/`foreign()` lookups, and tiles you could claim are found from the border of your land instead of testing every tile; (4) Classic draws runs of equal colour as one rectangle and takes emoji from a bitmap cache (`world.glyph`); (5) Painted keeps one path per fill style (so the dimming and shore bands no longer double-darken where tiles overlap, which was the faint grid on unowned land), blends its ground from a few pixels a tile (soft biome edges, grain), draws the water as its own depth-shaded bitmap through the outline of the water tiles, batches trees and peaks below zoom 12 and stamps pre-rendered variants above it. A repaint of the picture at 1000 x 700 now costs about 110 ms (zoom 16) to 220 ms (zoom 10) for Painted in software and 20 ms for Classic (those happen on a zoom change, a drag past the margin and a building appearing); everything else on the map is about 0.1 to 1 ms a frame. Still wanted: the same numbers in a real browser (`?perf` now shows the map repaints, `mapDraw` and `mapBase`, and how many frames rebuilt the picture against reused it), (Update, same day: a drag past half the margin now slides the picture and repaints only the strip that came into view, and a tile or building changing repaints only the area around it, so a drag costs about 1 to 6 ms a frame with a 40 to 80 ms strip repaint every ~14 frames, and a building appearing about 3 to 10 ms instead of a full repaint; the scaled picture shown while the zoom is changing is now drawn over a cleared canvas, which fixes smeared trails from earlier frames. Slid and patched pictures were compared with a fresh full render: identical for Classic, and within image-filtering noise for Painted, at device pixel ratios 1 and 2.)

## Long-game depth: soak results and the silver investigation

2. **Long-game depth.** Repeatable techs, the student job, eras, gauge expectations, era-gated needs and culture policy slots are done. Results, 8 h relaxed soaks on seeds 1 to 3 (before the eras work in brackets): population 3460, 4088, 3602 (3075 at best); idle settlers 0%; policies held 17 (6); gauges at the end happiness 0.79 to 0.90, health 0.80 to 0.99, security 0.89 to 0.97, culture 0.54 to 0.60 (culture and security were pinned at 1.00 on two seeds); eras 3 and 4 reached at about 1h45 to 2h20 and 3h50 to 4h10; eight repeatable techs still open at the end; longest stall 7 minutes. Watch: (a) the extra policy slots lift population by 30 to 70%, so the next balance pass should expect a richer economy (the `policySlots.culture` thresholds in `gamedata.json` are the knob; raising the second to 0.8 would make the third slot rare); (b) a slot, once filled, stays filled when culture falls again, so Culture is a one-way gate (a lapse of the excess policy would make it a sustained one); (c) food sits at capacity 54 to 65% of the time, but that is not waste: the stockpile holds about 30 seconds of consumption, so it fills whenever production meets demand, and a probe at 2 h showed production only 1% above consumption (the market grain-for-copper/tin/sand jobs are already a sink; a tier that ate food above half capacity made no difference, so it was dropped); (d) `higher_learning` is never researched in these runs; (e) Civic Works housing has no ceiling.

The silver finding (seed 1, probed at 4 h): the silverseam deposit is finite and runs out by about 5 h, after which silver, coins and jewellery can only come from the silver and gold traders. Those never get a worker, because their inputs (cloth for silver, leather for gold) sit at about 70 and 26 in a 4900 stockpile with nothing above the surplus floor: the clothing need eats every cloth made, and automation only assigns a job whose input has surplus. Cheaper trade inputs (cloth 4 to 2, leather 5 to 3) and a halved jewellery need changed nothing on the soak (silver still empty 34% of the time), so they were not kept. The cause is upstream: the clothing need is only 22% supplied for hours, because the looms (weaver slots, 12 of 12) are full and `producePlan` only builds more workplaces when more than 5% of settlers are idle, which they never are. The fix belongs in the automation's production planning, not in the data. Tried: let a need that is under half supplied earn a workplace without idle hands, and when a job's input is short and flat, grow the input's maker instead (`grow` in `producePlan`). On seed 1 it doubled cloth output (clothing need 22% to 79% supplied at 4 h), cleared silver and coins from the often-empty list and got every tech researched, but the 8 h soak ended with 38 to 47% of settlers idle (baseline 0%), pop 3071 to 3535 and era 4 later (4h38 to 5h25), so it was not kept. A probe showed the idle settlers arrive in bursts (639 idle at 5 h, 143 at 6 h) while about 25 jobs have free slots, so the next step is to see why autoAssign leaves them unassigned. Bronze, copper and sand were not short on seeds 2 and 3 after the policy change, only on seed 1 (sand).

## Packs and the first macro model (Dec 2026)

Steps 2 to 6 of the plan above, in a first form. `mods.js` reads a pack's `mod.json` (rules that replace or extend `gamedata.json`, scripts, styles, panel and selector switches, a calendar, bounded params, static reference trends, dated events, charts), `Settlement.override("step" | "flows", ...)` lets a script wrap or replace the simulation, `Settlement.observe` and `fitError` record and score a model against a reference, and `tools/runmod.js` runs a pack headless and tunes its params with a held-out period. `mods/macro/` shows it all with a crude growth model of the world economy. What it does not do yet is listed in [ROADMAP.md](ROADMAP.md).

## Realism pass 1 (Dec 2026)

- **Deposits are not worked into a full store.** `flows()` records what each deposit job takes out and `step()` leaves in the ground whatever the stockpile cannot hold (the deposit's share first). Before, a miner at a full stone store still drained the quarry (145 stone a minute in a test, 985 sand for the sand pit), which fed the sand, silver and bronze shortages. 2 h soaks, seeds 1 to 3, share of the deposit left: sand pit 16, 3, 4% before and 54, 52, 21% after; population and tech levels within a few percent.
- **A demographic population.** Growth was a fixed 0.15 arrivals a second whenever there was a free house and 10 food, whatever the size or the food supply; population simply tracked housing. Now it is newcomers (`growthRate`, 0.08) plus births in proportion to the people (`birthRate`), both scaled by `foodFactor` (food in store as seconds of what settlers eat: none at `fedMin`, full at `fedFull`, halved while food is falling), and deaths in proportion to the people (`deathRate`, up to 3x at zero Health with `deathHealth`). 2 h soaks, seeds 1 to 3: population 1152, 1312, 1139 (before: 994, 843, 528); 700 to 780 deaths over the 2 h, replaced by births, techs and buildings about the same. **The baseline in `tests/balance/` is from before this and needs re-saving**, and the economy is richer, so expect to retune (`birthRate` and `deathRate` are the knobs). Storage now matters to growth early (a small store holds few seconds of food).
- **Idle hands** (`producePlan`). 35 to 40% of settlers sat idle in the first half hour because the planner only added a workplace for a short good that was also *not rising*; a trickle of knowledge or hides was enough to hold it back. Now, with more than `produceHardIdle` (2) times the usual idle count, a short good that is rising still gets another workplace. 2 h soaks, seeds 1 to 3: average idle 4.1, 5.1, 3.0% to 0.4, 4.8, 0.4% (seed 2 still has a burst of 65 idle at 30 min); technology levels at 60 min 35, 38, 37 to 87, 50, 70, and at 2 h 90, 90, 89 to 137, 106, 114; population at 2 h 1384, 1413, 1538. **The tech curve is faster**, so eras may arrive early: `produceHardIdle` is the knob (set it high to switch the rule off). I also tried holding housing back while many were idle (`idleHold`): idle fell but early population fell 10 to 30% for no gain in techs or buildings, so it ships off.
- **One tuning table** (`AUTO_TUNE` in `automation.js`, about 70 settings, each commented). Moving the numbers out of the planners changed nothing (every golden state matched). A game overrides them in `gamedata.json` under `automation.tune`, a settlement in `S.tune`, and an AI personality can carry `tune`, so neighbours can differ in how they weigh things and not only in order and focus. This is the set of numbers a calibration or evolution run searches over.
