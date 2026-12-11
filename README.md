# Settlement

A small, graphics-free settlement builder that runs in the browser. Gather food and wood, house and assign settlers, claim land, and build up a production chain. Everything is numbers, rates and emoji, so it plays the same on a phone, laptop or desktop.

**Play:** https://jcrutchy.github.io/settlement/

Status: early (v0.13). The engine is stable enough to play and covers the economy, research, policies and events, an endless or real-Earth map, AI neighbours with trade, colonies and towns by sea, and land war with diplomacy. Balance is soaked headlessly for 8 hours on three seeds with every automation on (`node tests/balance.js`), but it has had little play testing by hand. The late game is the weakest part: see [ROADMAP.md](ROADMAP.md) for what is next and what is known to be weak.

## How to play

- **Gather** food and wood by hand to get started, then build **Timber Huts** to attract settlers.
- Settlers arrive while there is free housing and food. Each one eats food every second, so watch the **Net** rate on each stockpile (P = production, C = consumption).
- Assign idle villagers to **jobs** with the + and - buttons. Some jobs consume one resource to make another.
- **Stockpiles have a capacity.** Build storehouses and granaries to raise it.
- **The map** is endless and generated from the seed: grassland, forests, hills, ore beds, clay banks, rivers, lakes and ocean. Drag to pan; pinch, scroll or use the +/- buttons to zoom (from a wide overview of the whole region to a close-up of one tile; zoomed far out you see flat terrain colours with your territory tinted and your town centre marked). Claim tiles next to your land (the price rises as you grow), then press **Build** on a structure. It goes on the best free tile automatically (depots where they cut hauling loss the most, everything else near the town centre). Select a building's tile to **Move** it (costs 25%) or **Demolish** it (refunds half).
- **Deposits live on tiles.** Forests regrow, hills and clay banks don't. Cutting wood faster than the forest regrows empties it.
- **Fishing:** a Fishing Hut must stand next to water and gives 2 fisher slots. Fish come from water tiles you have claimed (claiming water is allowed, building on it isn't), and they regrow.
- **Hauling matters.** Gatherers deliver less the further their deposit tiles are from a depot (your town centre, or a Storehouse). The Land panel shows the current hauling percentage for each deposit.
- **Research:** a Library (unlocked by the Writing tech) gives scholar slots; scholars make knowledge, and knowledge plus goods buys technologies. Techs unlock new structures and give permanent boosts. Techs show up in the Research panel as their requirements are met. **Repeatable techs** (Higher Learning, Civic Works, Storehouse Science, Arts and Letters, Vigilance, and mastery techs for salt, sand, leather and gold) can be bought again and again: every level adds the effect once more and costs 1.35 to 1.4 times the last (never more than 90% of what a stockpile can hold, so the next level is always reachable). Research never runs out. After Schooling, settlers with nothing else to do can work as **Students**: a small trickle of knowledge each, with no building needed, so a settlement with idle hands keeps researching. Students count as available when soldiers and ships need crews.
- **Hunting and weaving:** Hunting Lodges stand in forests and hunters draw on wild game. Flax fields and looms turn flax into cloth, which Townhouses and some techs need.
- **Farms** need plain tiles and give farmer slots (3 per farm). Farmers out-produce foragers, so farms are how food scales.
- **Finite deposits** (stone, clay, iron) give full output until they run out; regrowing ones (forests) yield less as they thin. The Land panel shows which, plus how long a finite one will last.
- **New Run** takes an optional seed from the box in the footer (tap twice to confirm). The same seed gives the same map on every device.

## Cloud sync (optional)

Progress saves in your browser automatically. To play on several devices:

1. Create a **secret gist** on GitHub (any placeholder file is fine) and copy its ID.
2. Create a GitHub token that can read and write gists.
3. Open **Cloud Sync** in the game, paste both, then use **Push** on one device and **Pull** on another.

The token and gist ID are stored only in that browser's local storage. Each save carries a revision counter that goes up with every player action. If the cloud has progress from another device that this one hasn't seen, Push asks before overwriting, and the automatic push when you leave the tab skips instead of overwriting.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html`, `ui.html`, `style.css` | Loader shell, game markup and styling |
| `modules.json` | The scripts to load, in order: the core modules, then any mods (see *Modules and mods*) |
| `kernel.js`, `rules.js`, `map.js`, `sim.js`, `actions.js` | The engine: rules and costs, the map and tile ownership, state and simulation, player actions. No page code at all |
| `automation.js`, `world.js` | The automation planners, and AI neighbours with trade |
| `pools.js`, `colony.js` | Pools (kinds of unit capped by building capacity: settlers, colony boats, transport boats; any pool with a built supply is a *fleet pool* with a role of colonise, haul or war), and colony boats with ports, berths and sea expeditions |
| `ui-core.js`, `ui-map.js`, `ui-panels.js`, `ui-world.js`, `ui-setup.js` | The page: helpers, settings and the panel registry with its layout and `act()` (core); the map, renderers and flow lines (map); the game panels and top bar (panels); neighbours and colonies (world); new game, automation and display screens (setup) |
| `history.js`, `link.js` | Stats history sampling; second-screen windows (see *Panels and second screens*) |
| `save.js`, `main.js` | Saving and gist sync; startup |
| `mods/` | Optional extra scripts (one example) |
| `maps/`, `tools/mkearth.py` | The real-Earth maps (raster and meta files, sinusoidal and Mercator) and the tool that builds them |
| `tests/` | Optional layered tests (Node, no dependencies): `node tests/run.js` (about 3 min) or `node tests/run.js --quick` (about 40 s) |
| `docs/` | Preview images (zoomed-out map, flow lines, sea reach) |
| `ROADMAP.md`, `PARKING_LOT.md` | What is scheduled and known to be weak; ideas not yet scheduled |
| `gamedata.json` | All content: resources, jobs, buildings, deposits, land, population rules |
| `validate.js`, `validate.html` | Data checker (see below) |
| `builder.html`, `builder.js` | Form-based editor for `gamedata.json` with live validation; exports the file for you to commit |
| `tree.html`, `tree.js` | Read-only tech tree: what unlocks, costs and feeds what |
| `help.js` | In-game help pages (the `?` on each item): built from `gamedata.json` |
| `listfilter.js` | Filter boxes above the job, tech and building lists |
| `stats.html`, `stats.js` | Live charts of stockpiles, rates, population, deposits, army and war (see below) |

## New game options and automation

**New Game…** (footer) opens a panel with presets (Standard, Relaxed, Hard) and every option listed under `newGame` in `gamedata.json`: starting settlers, starting buildings and resources, starting land radius, and rule tweaks such as food eaten per settler, arrival and starvation speed, claim prices, spoilage and hauling loss. Rule options override a number in the game data by dotted path (for example `resources.food.spoil`), and the overrides are saved with the run. To expose another number, add an option with `"kind": "rule"` and its path; the checker verifies that the path exists.

**Automation** (header button) is for casual play and works while the game is open. It can assign idle settlers, keep food supplied, build storehouses and depots, research technologies, build the buildings a production chain needs (a kiln for bricks, a library for knowledge), build housing, and claim land. The panel lists those purchase categories in priority order, with a checkbox and up/down arrows for each: higher ones go first, and a purchase being saved up for is never spent on something lower down. **Resource focus** (Low, Normal, High) steers which jobs idle settlers prefer. Automation keeps a spending reserve, releases workers from exhausted or over-staffed deposits, and stops buying land once it costs more than `automation.claimMaxMult` times the starting price. The **Expansion** setting in the panel (Cautious, Normal, Expansive, Land-hungry; also a New Game option under Automation) says how readily it claims land: how pricey land may get (`price`, a multiplier on `claimMaxMult`), how long it may take to pay itself off (`payback`), how many spare building tiles to keep in hand (`spare`) and how much cash to hold beyond the price (`margin`). Normal is the original behaviour; the levels are plain data in `automation.expansion` in `gamedata.json`, so adding or tuning one needs no code. It doesn't run while the game is closed. **Colonise by sea** is a separate switch (off by default, and one of the purchase priorities, just ahead of land on foot): when land runs short on foot, or from the Expansive level up, it heads your land claims for the nearest shore tile, keeps that tile free (the building automation would otherwise fill it) and builds the cheapest port on it; then it builds a boat at a time up to your berths and sends it to shore that adds a deposit you lack, or, from Expansive up, any shore with deposits, saving up for the price so land on foot does not spend it first. A colony still needs a depot of its own.

## What there is to find

The data library (all in `gamedata.json`) has 54 resources, 78 jobs, 89 buildings, 82 technologies (nine of them repeatable), 33 policies in six groups, 47 events, 18 deposit types, 17 needs tiers, four gauges and five eras. Past the early game it grows into chains: grain to flour to bread and ale; wax to candles; dyed cloth and clothes; sand and charcoal to glass; clay to roof tiles; lead, silver and gold, then coins from a mint and jewellery; iron to steel; paper to books to universities; herbs to medicine and hospitals. Two new gauges, **security** (watchtowers, guardhouses, palisades, town hall, courthouse, defence policies; low security invites bandits and raiders) and **culture** (amphitheatres, monuments, temples, patronage), join happiness and health. Luxuries (cheese, wine, jewellery, candles, medicine) are consumed through needs tiers, which reward a well-supplied settlement with growth and output. `node tests/validate-data.js` checks the data's shape and reachability, and `node tests/content.js` plays every job, building effect, tier and policy.

**Eras, expectations and policy slots.** The settlement passes through five eras (Hamlet, Village, Town, City, Realm; `eras` in `gamedata.json`, each starting at a population) and never goes back. Three things hang off them. (1) *Expectations*: each gauge has `expect` (lost per era) and `expectPop` (lost per 1000 settlers beyond the Village), so a gauge that is full in a hamlet needs more to stay full in a city, and Culture and Security no longer sit at 1.00. (2) *Appearing late*: any need, policy or other item with `minEra` does not unlock before that era (six needs appear in the Town, City and Realm eras: tiled roofs, letters, coin, fine stonework, books, carts and steel), and an event can have `minEra` and `maxEra`, so early-game events fade out and bigger ones replace them. (3) *Policy slots*: a policy group holds `policySlots.base` policies (one), plus one more for each Culture threshold reached (`policySlots.culture`, currently 0.4 and 0.65). Adopting into a full group replaces its lowest-ranked policy (the oldest of equals); automation fills free slots but never replaces. Culture falling again does not revoke policies already held.

## The real Earth

New Game, **World**, offers the real Earth next to the generated endless map (the rules come from the preset you pick, such as Relaxed). One tile is 10 km by 10 km (100 km2) everywhere, so deposits and yields mean the same thing on every continent. The map is an equal-area (sinusoidal) projection: tile (0, 0) is where the equator meets the prime meridian, and tapping a tile shows its latitude and longitude. Pick a **Start region** or let the seed choose one; the game settles you on the nearest spot that meets the start rules. Beyond the map's edge is open ocean. Deserts and ice caps are new terrains (no farms on desert; ice is unbuildable).

There is also an **Earth (Mercator)** map (also under **World**): the familiar rectangular world with straight meridians and parallels, cut off at 85.05° N/S so it is square (4003 x 4003 tiles). A tile is 10 km by 10 km only at the equator and covers less ground the nearer the poles, so far-north land is stretched (Greenland looks huge) and the game does not compensate for that yet. Tile (0, 0) is still where the equator meets the prime meridian, and the start regions are the same. Zoomed well in (12 pixels per tile or more), **resource flow lines** show how far everything travels: every tile you work for a deposit gets a line to its nearest depot, drawn white up to the free hauling radius and shading from yellow to red as the distance costs more efficiency, with pulses running along it in a colour of their own for each resource and faster where more is moving. They mirror the hauling model (a mean distance per deposit type), so a long red line is a hint to build a depot closer. Switch them off under Display. On a real-world map you can also zoom out until the whole world is as wide as your screen (a coarse overview that keeps your territory and neighbours visible); the minimum zoom follows the map width, so it is the same idea on every screen size. Under **Map**, the **Wrap around east-west** box (offered only for maps that can wrap, so not the sinusoidal one) makes the world repeat left to right: walk off the east edge and you arrive in the west, a town can sit across the date line, and distances go the short way round. It is stored in the save with the map.

Each map is two plain files in `maps/` (for example `earth-10km.json` and a gzipped one-byte-per-tile raster), listed in `maps/index.json`; the game reads them only when an Earth game is started or loaded. Land, lakes and rivers come from Natural Earth, land cover from NASA Blue Marble and uplands from NOAA ETOPO1 and shaded relief, all public domain. `tools/mkearth.py` rebuilds them (numpy, scipy and pillow; the game itself needs none of that): `python3 tools/mkearth.py` for the sinusoidal map, `python3 tools/mkearth.py --projection mercator` for the Mercator one. Hills hold ore beds and shores hold clay banks as blobs, the same as on generated maps; real deposit data is not used yet. Saves record the map id, so a game always reloads on the world it was started on.

## Neighbours and trade

The **Neighbours** panel adds AI settlements to your map (or set **AI neighbours** in New Game…, or use the *With neighbours* preset). Each neighbour is an ordinary settlement with every automation switched on, and a personality (a purchase order and resource focus, see `ai` in `gamedata.json`). They start `ai.spacing` tiles away, claim land first come, first served (a tile held by anyone is closed to everyone else), and are drawn in their own colour. 📍 pans the map to one. **AI skill** (Easy, Normal, Sharp, Ruthless; in New Game or at the top of the Neighbours panel) sets how sharp they are: how readily they claim land (the same expansion levels as your own automation), how often they act, how hard they race for land beside other settlements, and which automations they skip. Normal is the original behaviour; the levels are data in `ai.levels` in `gamedata.json`. **Where neighbours settle** (Close, Normal, Far, Remote, Scattered; New Game or the Neighbours panel, which applies to neighbours added from then on) sets how far from the others a new one starts; on a real-world map, Scattered puts each at the named start region farthest from everyone so far, so other continents come first. Data in `ai.spreads`.

**Towns.** The **Town Hall** (Navigation) is a second town: a hauling depot that also houses 8 and stores 150 of everything. It must be at least 12 tiles from every other town, so it belongs in a colony: settle a shore by sea, claim some land around it, and build the hall there (it is placed where hauling improves most, as with any depot). Building and claiming lean towards the nearest town. Automation never builds Town Halls; that is your call. You can also **Found a town by sea**: with Navigation, a shore tile in reach of your ports that is 12+ tiles from every town offers a second button beside Settle by sea. It costs the settling price plus a Town Hall, and the colonists build the hall as they land. **Transport boats** (berthed at Harbours and Deepwater Ports, built in the Colonies panel) carry goods home from colony towns: land nearer a colony town than the capital sends its output home at 20% with no boats, plus 40% per boat, and a colony can use 2 (`land.link` in the data). So a colony needs a hall *and* a fleet.

**Military.** Two more fleet pools: **soldiers** (berthed in **Barracks**, from Militia drill) and **warships** (berthed in a **Naval Yard**, from Navigation plus Militia drill). Each unit adds to your land or sea strength (1 per soldier, 8 per warship; only berthed units count), shown in the Colonies panel. Units are people: a soldier takes 1 idle settler and a warship 8 as crew (they leave the settlers, and the housing they free fills up again), and each unit eats and wears out stock every second. Units you cannot feed are not ready, and strength is units × power × readiness. **Disband** (Colonies panel) sends an idle unit's crew home. Soldiers fight when you declare war (below); warships fight for the sea (below).

**War and diplomacy** (`war.js`, tuned in `gamedata.json` under `war`). The Neighbours panel has a Diplomacy block: pick a neighbour (or tap its row) to see its attitude to you, both sides' force, and to declare war, propose peace or accept its proposal. Where your land touches theirs there is a front. Each second the two forces (soldiers plus a little militia for every tile held; the side that did not declare the war defends, at ×1.5) are weighed and the front creeps towards the weaker side; at either end that side loses its border tile nearest the other's centre, building razed. Town centres and Town Halls can never be taken. Both sides lose soldiers all the time, in proportion to the other's strength, and militia never runs out. Attitude (−1 to 1) rises with trade and cools with shared borders, land you take and war you declare. Peace is two-sided (the neighbour accepts unless it is winning; one that is clearly losing proposes it) and is followed by a truce. At the Sharp and Ruthless skill levels a neighbour declares war on you when the game is past its first 90 minutes, your lands touch, it fields a real army (20 force) and is far enough ahead of your defences. Those neighbours also grow towards you once the early game is over, so lands do meet. A neighbour decides how much of its population to keep as soldiers from what it sees of you (a border, a stronger you, a war) and drafts them from its workers; at war, yours and theirs raise an army before anything else (yours keeps 15% of your people as soldiers while a war lasts, `automation.military.warShare`, drafted from workers if there are no idlers, unless you have set your own automation order). There is no trade while at war, and a war only advances in live play. Each war's record is in your save as `S.war`.

**The sea war** (`war.js`, `war.sea` in `gamedata.json`). At war, fleets fight whether or not the lands touch. *Sea control* runs from -1 (they hold the sea) to +1 (you do) and moves with the difference between the two fleets (berthed, fed warships); with no ships on either side it drifts back to 0. Whoever holds the sea does two things to the other: a **blockade**, cutting its colony haul link by up to 60%, and from half control upwards a **raid** every 4 minutes that razes the building on one of its coastal tiles (never a town centre or Town Hall) and carries off 2% of each of its stockpiles; a raid never takes the tile. Neighbours with a port keep a fleet through their own automation, so they can do the same to you. The Diplomacy note shows sea control, both fleets, the blockade and the raids made and suffered, and the stats page charts sea control with a marker for every raid.

**Smarter neighbours.** Every war decision a neighbour makes goes through `Settlement.policy.war`: `declare(obs)`, `acceptPeace(obs)`, `suePeace(obs)` and `armyShare(obs)`, each a function of one flat object of numbers (`warObs()`, keys in `WAR_OBS`, as an array with `obsVector()`). `BASE_WAR_POLICY` is the hand-written default; assign your own (rules, a network, something evolved by running many headless games) and nothing else changes. Chance is the seeded `hash()`, so games replay the same way. `node tests/wargame.js` plays headless games against that policy (or one you supply with `--policy`) and scores the neighbour; see `tests/README.md`.

**Automation** (the Colonise by sea switch) now also founds colony towns when it is short of land and can afford the Town Hall (up to 2), keeps transport boats for them, and builds a Harbour for their berths when there are none. A new **military** switch keeps soldiers in proportion to your people (8 per 100) and warships for your port and each colony town (`automation.military` in the data), building Barracks and a Naval Yard as needed. Neighbours use the same automation: Easy ones never colonise by sea or keep an army, Normal ones colonise by sea but keep no army, Sharp and Ruthless do both.

**Colonies.** On foot you can claim at most 2 water tiles in a row out from your land (4 with Seafaring; `land.water` in `gamedata.json`), so a river or narrow strait can be crossed but an ocean cannot be bridged tile by tile. Ports let you settle shore that is not next to your land. A **Landing Stage** (Seafaring), the **Harbour** and the **Deepwater Port** (Navigation) are three levels of port: each gives *berths* for colony boats (1, 2 and 4) and a *reach* in water tiles (10, 24 and 60). Build boats in the **Colonies** panel (a cost and a build time each, up to your berths). The Harbour (1) and Deepwater Port (2) also berth **transport boats**, a second fleet pool for carrying goods between towns; they have no task yet, so for now they only wait at the quay. Shore tiles in reach of a port are ringed on the map; tap one and press **Settle by sea**: it costs the normal claim price plus a little per tile sailed, the boat is busy for the round trip, and the tile is yours when it lands (or the price is refunded if someone else took it meanwhile). Reach is found by flood-filling the sea or lake from the port, so a port cannot claim across land or up a river, and wrapping maps work. A colony tile is an ordinary tile of yours, so it needs a depot of its own to haul well. Boats are a *pool* (`pools.js`): a kind of unit whose number is capped by building capacity. Settlers are the other pool, read from the existing population and housing, so every pool answers the same status question (count, capacity, busy, free); how units are supplied and assigned is deliberately not shared yet. Pools, ports and the sea speed and price are data (`pools` in `gamedata.json`, `port` and `berths` effects on buildings, `naval` on terrain). Not yet automated; neighbours do not colonise.

Neighbours play on the same clock as you. When you were away they catch up in coarse steps (`ai.awayStepSec`) for at most `ai.awayMaxSec` of it, which keeps coming back quick and means a night's sleep doesn't cost you the whole frontier.

**Trade** needs a Market (unlocked by Bartering). Every resource has a `value`; a settlement prices it higher when its stockpile is low and lower when it is full (`trade.scarce`, `trade.glut`), with a `trade.spread` either way, so a round trip always loses a little. Neighbours keep a reserve (`trade.keep`, plus what their settlers eat) and won't sell below it. They also trade with each other, and now and then send you an offer to accept or decline. Resources flagged `"tradable": false` (knowledge) stay home.

Jobs flagged `"surplusOnly": true` (the Market's traders) only use stock above what the next buildings, the next piece of land and five minutes of the settlers' food need, so they can't drain a resource you are saving for. A processing job whose products are all at capacity stops instead of burning its inputs. AI neighbours also keep at least `ai.minFrontier` claimable tiles open and prefer open and contested land, so they are harder to box in.

Saves carry the neighbours' states, so they sync through the gist with everything else. Old saves load with no neighbours.

## Panels and second screens

Everything in the three columns is a **panel**, and where each one sits is up to you: **Display > Panels** lists them with a column choice and up/down buttons (plus **Reset layout**). A panel can go to *Column 1, 2 or 3*, be *Hidden*, or be placed on the **Second screen**; the fold button (▾) in a panel's heading collapses it, and ⧉ opens it in a window of its own. The arrangement is saved per browser. On a phone the columns stack 1, 2, 3 once you have arranged them yourself (until then the original order applies). The **Automation** panel starts hidden; place it anywhere to keep the priorities in view.

A **second-screen window** (Display > **Open second screen**, or `index.html?screen=2`, or `?panels=research,log` for an ad hoc set) shows chosen panels live and works the same way: buttons there act on the real game. It never advances, saves or syncs anything itself: the main window owns the game and sends a copy of the state (it is small) once a second and straight after each action, over a `BroadcastChannel`, so both windows must be in the same browser. Keep the main window visible (on the other monitor is fine): browsers slow a hidden or minimised page right down, and the second screen would then update slowly (the game itself catches up correctly). The map cannot be shown on a second screen yet. If the game is opened twice in one browser, the later window warns you, because both would save to the same place.

**A mod can add a panel**: `Settlement.panel({ id, title, col, html, build(), update(r) })` (see the header of `ui-core.js`); it gets the same layout, fold and second-screen support. A panel that throws is skipped and logged, the others carry on.

## Display and graphics

The **Display** button in the game header picks the graphics (renderer) and map height, and the choice is saved per browser. `settings.json` holds the defaults and the list of available renderers.

Rendering is pluggable. A renderer is a small script, `render-<id>.js`, that registers an object on `window.SettlementRenderers` with a `draw()` function, an optional `options` list (shown as checkboxes in the Display panel) and an `animated` flag. The game handles panning, zooming and tapping, and hands the renderer a read-only view of the world (terrain, owned tiles, buildings, selection). `render-classic.js` is the reference implementation and documents the contract. `render-painted.js` draws shaded ground, soft shorelines, trees, mountains, ore, fields and buildings procedurally (no image files). To add one, create the file and add it to `available` in `settings.json`.

## Stats

The game records a history of stockpile levels, production and consumption rates, population and deposits, and `stats.html` charts it. Open `stats.html` in a second window or on a second monitor **in the same browser** and it updates live as you play. Ranges run from 10 minutes up to 14 days. Hover or touch a chart to read exact values. Once you have soldiers or have been at war it also charts your army, the strength of both sides, the front (up when you are winning) and the running toll in tiles and soldiers. Each war, current or finished (the last 12 are kept), gets its own pair of charts: the front over the whole war with a line for every tile taken (green) or lost (red), and both sides' strength.

The history is stored per device (it isn't synced through the gist), starts again with each New Run, and also resets if you add or remove resources or deposits in `gamedata.json`. Keep the game tab in a visible window for the smoothest data, because browsers slow down background tabs.

## Help pages

Buildings, jobs, techs and policies have a small `?` at the top right of their box. It opens a page built from `gamedata.json`: description, what the item needs (the whole prerequisite chain, with a tick against what you already have), cost, upkeep, what it produces, and what it leads to (techs, buildings and jobs it unlocks, where a resource is found, what uses it). Every name on a page is a link, so you can walk the tree, and the back button returns. Escape or a click outside closes it.

The `?` also appears on goals, needs tiers, stockpile cards and, in the resource bar, beside the details of the selected resource. The long lists (jobs, techs, buildings) have a filter box: type to narrow by name or description, or tick "Available now" to keep only what you can act on. The box stays hidden until a list has 8 or more rows.

There is nothing to maintain: a new item in `gamedata.json` gets a page. Two optional fields on any item improve it: `"help"` (longer text, shown instead of `desc`) and `"see"` (a list of related keys such as `["tech:masonry", "bld:farm"]`, shown as "See also"). Keys are `res:`, `job:`, `bld:`, `tech:`, `pol:`, `tier:` or `dep:` followed by the id; the data checker rejects a `see` that points at nothing.

## Checking the game data

Run the checker after editing `gamedata.json` by opening `validate.html` next to the game.

It flags broken references, unknown effect types and bad numbers. It also does a reachability pass over the whole economy, so it catches resources nothing can produce, buildings that can never be afforded, and costs that exceed a stockpile's capacity with nothing to raise it. Dead-end resources and buildings that do nothing show up as warnings.

The engine is data-driven. Adding a resource, job or building is a JSON edit. Buildings declare `effects` (`housing`, `capacity`, `outputMult`), and unlock rules are conditions such as `{ "resource": "stone", "gte": 10 }`, combinable with `all` / `any`.

## Running locally

There is no build step and there are no dependencies. Serve the folder with any static server, because `gamedata.json` is loaded with `fetch` and won't load from a `file://` page:

```
php -S localhost:8000
```

(Any static file server works.) The whole project is plain HTML, CSS and JavaScript, hosted as-is on GitHub Pages.

`index.html` is a tiny loader that fetches `style.css`, `ui.html` (the game markup), `modules.json` and every script it lists, with revalidation, so a new version reaches players on their next page load with no cache busting or force-refresh. When offline it falls back to the cached copies.

## Modules and mods

The scripts are plain classic scripts loaded in the order of `modules.json`; they share one global scope, so there is no import machinery and no build step.

- **The engine takes the settlement as its first argument.** `step(S, dt)`, `build(S, id)`, `capOf(S, k)`, `runAuto(S)`: every function that reads or changes a settlement is passed one, named `S`, so any number of settlements can exist at once (yours, AI neighbours, a test fixture). The page layer (the `ui-*.js` files, `save.js`, `main.js`) keeps the player's settlement in a global `S` and passes it in.
- **The engine never touches the page.** `kernel.js`, `rules.js`, `map.js`, `sim.js`, `actions.js` (and `automation.js`, `world.js`) use no DOM, storage, timers or UI state, so they run in any JavaScript host. Anything that has to reach the screen goes through events: `Settlement.emit("changed", S)` after a structural change, `"dirty"` after a numbers-only change, `"log"`, `"built"`, and so on. The full list is at the top of `kernel.js`. The UI subscribes; a neighbour's settlement emits the same events and the UI simply ignores everyone but the player.
- **Per-settlement scratch** that is never saved (the hauling cache, whether this step should log, the starvation floor during catch-up) lives in `RUN(S)`, a `WeakMap` entry, not in the state or in globals.
- **Time is passed in.** `advance(S, now)` takes the clock as an argument (default `Date.now()`), which is what makes a run reproducible.

**Changing the game from a panel**: every button in a panel names an action (`data-act`), and `act(name, ...args)` in `ui-core.js` runs it (in a second-screen window it is sent to the main window instead). Only the names in `ACTIONS` are accepted. That one door is what makes second screens possible, so new panel buttons should go through it too.

**A mod** is one script listed under `"mods"` in `modules.json` (see `mods/milestones.js`). It loads after the core modules, can call any engine function, and subscribes with `Settlement.on(event, fn)` (for example `"tick"` to add a mechanic, `"newgame"` to set up extra state, `"built"` to react to a building). It can also keep its own fields on the state, which are saved and synced with the rest. A mod that fails to load is skipped; a listener that throws is logged and skipped. New content (resources, buildings, techs, events) doesn't need a mod at all: it is just `gamedata.json`.

## License

MIT. See [LICENSE](LICENSE).
