# Balance report

8 h simulated, all automation on. Baseline: tests/balance/baseline.json.

| run | pop | idle | army (soldiers / ships, ready) | bldgs | techs | techs done (50% / last) | longest stall | policies | happy | health | secure | culture |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| relaxed-1 | 2186 (was 2522) | 47% (was 65%) | 105 / 0, 100% | 805 | 98/98 | 1h42 / 4h24 (was 4h14) | 0h05 at 5h20 | 4 (was 3) | 0.94 | 0.91 | 0.98 | 0.86 |
| relaxed-2 | 2532 (was 2886) | 38% (was 53%) | 203 / 0, 100% | 887 | 98/98 | 1h47 / 3h53 (was 3h50) | 0h07 at 4h36 | 6 | 0.92 | 0.82 | 1.00 | 0.70 |
| relaxed-3 | 2612 (was 2820) | 59% (was 57%) | 161 / 0, 100% | 743 | 98/98 | 1h40 / 4h09 (was 4h04) | 0h06 at 4h39 | 6 | 0.83 | 0.87 | 1.00 | 0.68 |

**Often empty** (more than 25% of the time; runs affected of 3, average % of time): sand 2/3 50%, salt 2/3 34%, leather 2/3 29%, gold 1/3 36%, jewellery 1/3 33%

**Often at capacity**: food 3/3 82%, marble 2/3 44%, nails 2/3 36%, tiles 2/3 34%, paper 2/3 34%, stone 2/3 32%, wood 1/3 26%

**Flags**
- relaxed-1: 47% of settlers idle at the end
- relaxed-2: tech tree exhausted at 3h53, 4h07 with nothing to research
- relaxed-3: 59% of settlers idle at the end
