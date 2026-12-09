# Roadmap

What is scheduled, in order, and what is known to be weak. Ideas that are not scheduled live in [PARKING_LOT.md](PARKING_LOT.md). Update this file when a step is finished.

## Next up

1. **Housekeeping** (this commit): roadmap split out of the parking lot, README status, preview images in `docs/`, a quick test tier (`node tests/run.js --quick`).
2. **Long-game depth.** The 8 h balance soaks (`tests/balance/REPORT.md`) finish all 98 techs between 3h53 and 4h24 and have 38 to 59% of settlers idle at the end, with food at capacity about 80% of the time. Plan: repeatable techs or eras so research never ends; a civic sink for idle people (unemployment slowing arrivals or driving emigration, or a per-settler service that always has work); then re-run the balance baseline.
3. **War and army charts.** Army strength, soldiers fallen and front position in `stats.js`, and a per-war timeline from the `ev` list in `S.war[pid]`, so a lost war can be studied afterwards.
4. **Naval raids and blockades.** Warships currently never fight (`war.js` has land fronts only) and the soaks build none. Give them a job: raids on coastal tiles, cutting a colony's haul link, war with no shared border.
5. **Faster war-game harness.** A game takes about 1.5 minutes of one core (`tests/wargame.js`); a coarse stepping mode and many seeds are needed before any policy can be evolved against it (`Settlement.policy.war` is the seam).

## Known weak spots (from the balance report)

- Often empty: sand, salt, leather, gold, jewellery. Often at capacity: food, marble, nails, tiles, paper, stone.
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
