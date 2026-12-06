# Balance report

8 h simulated, all automation on. Baseline: tests/balance/baseline.json.

| run | pop | idle | bldgs | techs | techs done (50% / last) | longest stall | policies | happy | health | secure | culture |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| relaxed-1 | 2280 (was 2114) | 66% (was 58%) | 790 | 98/98 (was 73) | 1h43 / 4h49 (was 3h32) | 0h06 at 7h16 | 5 (was 6) | 0.90 | 0.91 | 1.00 | 0.82 |
| relaxed-2 | 3358 (was 2677) | 62% (was 47%) | 935 | 98/98 (was 73) | 1h46 / 3h59 (was 2h59) | 0h06 at 0h11 | 6 | 0.76 | 0.84 | 1.00 | 0.69 |
| relaxed-3 | 2560 (was 2497) | 39% (was 58%) | 694 | 98/98 (was 73) | 1h37 / 7h04 (was 2h24) | 0h06 at 7h54 | 4 (was 6) | 0.93 | 0.87 | 1.00 | 0.78 |

**Often empty** (more than 25% of the time; runs affected of 3, average % of time): sand 3/3 80%, gold 3/3 56%, jewellery 3/3 55%, leather 3/3 32%, salt 3/3 30%, clothes 2/3 29%, knowledge 1/3 44%

**Often at capacity**: food 3/3 81%, marble 2/3 43%, stone 2/3 34%, limestone 1/3 40%, wood 1/3 25%, nails 1/3 25%

**Flags**
- relaxed-1: 66% of settlers idle at the end
- relaxed-2: tech tree exhausted at 3h59, 4h01 with nothing to research
- relaxed-2: 62% of settlers idle at the end
