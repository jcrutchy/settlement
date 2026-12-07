# Balance report

8 h simulated, all automation on. Baseline: tests/balance/baseline.json.

| run | pop | idle | bldgs | techs | techs done (50% / last) | longest stall | policies | happy | health | secure | culture |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| relaxed-1 | 2522 (was 2280) | 65% (was 66%) | 842 | 98/98 | 1h41 / 4h14 (was 4h49) | 0h08 at 7h52 | 3 (was 5) | 0.72 | 0.88 | 0.98 | 0.68 |
| relaxed-2 | 2886 (was 3358) | 53% (was 62%) | 912 | 98/98 | 1h46 / 3h50 (was 3h59) | 0h06 at 0h11 | 6 | 0.81 | 0.87 | 0.92 | 0.69 |
| relaxed-3 | 2820 (was 2560) | 57% (was 39%) | 803 | 98/98 | 1h37 / 4h04 (was 7h04) | 0h06 at 5h53 | 6 (was 4) | 0.83 | 0.87 | 1.00 | 0.68 |

**Often empty** (more than 25% of the time; runs affected of 3, average % of time): sand 3/3 45%, salt 2/3 32%, gold 1/3 36%, jewellery 1/3 33%, leather 1/3 32%, clothes 1/3 26%

**Often at capacity**: food 3/3 82%, nails 2/3 33%, tiles 2/3 30%, paper 2/3 29%, stone 1/3 31%, wood 1/3 26%

**Flags**
- relaxed-1: 65% of settlers idle at the end
- relaxed-2: tech tree exhausted at 3h50, 4h10 with nothing to research
- relaxed-2: 53% of settlers idle at the end
- relaxed-3: 57% of settlers idle at the end
