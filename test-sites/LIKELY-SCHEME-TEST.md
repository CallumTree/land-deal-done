# Likely scheme: first test, 23 Dec 2026

**Result: not good enough to show users yet. It is built (`scheme: "likely"`) but the app does not use it.**

Each site was designed with the mix from the *other* approved schemes, never its own, and compared with what was really approved. Rules were committed before the first run (`54a1602`): it earns its place only if its average miss beats both today's default and a flat yardstick (average density of the other schemes). Run it with `npm run report:likely`. These sites have been looked at before, so this is not a blind test.

| Site | Real | Likely | Today's default | Yardstick |
|---|---|---|---|---|
| Pond Bridge | 123 | 95 (-23%) | 124 (+1%) | 98 (-20%) |
| Slade Lane | 105 | 68 (-35%) | 103 (-2%) | 83 (-21%) |
| Beaconing Fields | 81 | 101 (+25%) | 119 (+47%) | 92 (+14%) |
| Nant y Dderwen | 39 | 41 (+5%) | 58 (+49%) | 45 (+15%) |
| Gibbas Way (not known to be approved) | 50 | 56 (+12%) | 68 (+36%) | 58 (+16%) |
| Sageston (not known to be approved) | 12 | 10 (-17%) | 13 (+8%) | 14 (+17%) |
| Fern Rise | 9 | 12 (+33%) | 15 (+67%) | 11 (+22%) |
| **Average miss** | | **21%** | **30%** | **18%** |

The run reported 8 checker failures. They were the checker not knowing about the new mix, not the layouts; it has been taught, and the four sites rerun came back clean with the same counts.

## Why

**1. Four schemes can't stand in for a site.** Bungalows are 8% of Slade Lane and 100% of Fern Rise. An average of the others is wrong for nearly every site.

**2. House size moves the answer as much as the mix.** Each site with its own real mix:

| Site | Real | Homes 25% above minimum (today) | Homes at minimum size |
|---|---|---|---|
| Slade Lane | 105 | 90 (-14%) | 115 (+10%) |
| Beaconing Fields, no garages | 81 | 77 (-5%) | 98 (+21%) |
| Nant y Dderwen, as traced | 39 | 44 (+13%) | 51 (+31%) |
| Fern Rise | 9 | 8 (-11%) | 9 (0%) |

The 25% rests on two plans from one 2004 bungalow scheme, one of them misread.

**3. With the real mix and fair land, Arnor is short everywhere:** Slade Lane 14%, Beaconing Fields 13% (with garages), Fern Rise 11%, Nant y Dderwen 10%. Oversized homes are the obvious suspect, not yet proven. Slade Lane's "within 2%" on the scorecard comes from the default mix and hides this.

## Drainage

No extra land needs setting aside. In the newer schemes the drainage takes roughly 4 to 5% of the site (Sageston 3.7% as traced, Nant y Dderwen about 5% and the Meads ponds about 4%, both by eye). Slade Lane and Beaconing Fields put theirs under or in the open space, and the Meads ponds sit in it too. The green the engine already leaves is 5%.

## What it needs

Real floor areas and house types for homes built near a site. Energy certificates carry floor area, house or bungalow, and how it's attached, for England and Wales. They don't give bedrooms, and Scotland and Northern Ireland need another source.
