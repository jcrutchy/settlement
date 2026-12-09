# Roadmap

What is scheduled, in order, and what is known to be weak. Ideas that are not scheduled live in [PARKING_LOT.md](PARKING_LOT.md). Update this file when a step is finished.

## Next up

1. ~~Housekeeping~~ done: roadmap split out of the parking lot, README status, preview images in `docs/`, a quick test tier (`node tests/run.js --quick`).
2. **Long-game depth.** Repeatable techs and the student job are done (results at the end of this item); still to do: eras or ages as a second layer, and a closer look at the gauges, which now saturate (culture and security reach 1.00 in every soak, so their repeatable techs hit their max levels and stop mattering). Result of the first step, 8 h relaxed soaks on seeds 1 to 3: idle settlers 38 to 59% before, 0% after; about 200 research levels bought and seven repeatable techs still available at the end (the tree no longer runs out); soldiers 194 to 240 (were 105 to 203); population 2270 to 3075 (was 2186 to 2612); nothing often empty except sand in one run and bronze and copper in another; the longest stall 6 minutes. Watch: Civic Works housing has no ceiling, and food sits at capacity about half the time (it has no use beyond feeding people; a luxury or trade sink would help).
3. **War and army charts.** Army strength, soldiers fallen and front position in `stats.js`, and a per-war timeline from the `ev` list in `S.war[pid]`, so a lost war can be studied afterwards.
4. **Naval raids and blockades.** Warships currently never fight (`war.js` has land fronts only) and the soaks build none. Give them a job: raids on coastal tiles, cutting a colony's haul link, war with no shared border.
5. **Faster war-game harness.** A game takes about 1.5 minutes of one core (`tests/wargame.js`); a coarse stepping mode and many seeds are needed before any policy can be evolved against it (`Settlement.policy.war` is the seam).

## Known weak spots (from the balance report)

- After the repeatable techs, often empty: bronze and copper (one seed), sand (one seed). Often at capacity: food (about half the time).
- Gauges saturate at 1.00 by hour 8 (culture, security); health and happiness sit at 0.87 to 0.99. Either raise the ceilings (policies and events that cost more as the gauges rise) or let a gauge at 1.00 unlock something.
- Per-town stockpiles and gauges: towns still share one pool.

## Overseas colonies and war: status

Done:
- Town Hall, founding a town by sea, transport boats carrying goods home (one link factor for all colony land).
- Military pools with strength (soldiers in Barracks, warships in a Naval Yard), with automation and AI for all of it.
- Land war (`war.js`): a front per neighbour, slow and statistical, tiles change hands; neighbours declare war, sue for peace and accept or refuse yours through `Settlement.policy.war`. Wars happen in headless play.
- The Neighbours panel shows each neighbour's army and militia, and has a Diplomacy block.
- The war-game harness `tests/wargame.js` (one 2.7 h seed: default policy 0.398, passive 0.382, naive hawk 0.353).

Still to do:
- Choosing where a Town Hall goes when building it by hand; a town's own stockpile and gauges; per-resource cargo and routes between towns; trips with a visible hull on the map.
- Naval raids and landings, war with no shared border, plunder or capture instead of razing, war weariness or a cost to keep fighting.
- Balance: attrition and unit build time (in a 3.4 h Ruthless "Close" game both armies melted faster than they could be rebuilt, units being built one at a time at 30 s each); how your own automation should fight; whether a Ruthless neighbour should strike a player with no army.
- The stats page has no army or war series yet.
