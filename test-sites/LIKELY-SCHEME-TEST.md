# Likely scheme: tests, 23 and 24 Dec 2026

## Third run: the better layout engine

**Result: further from what gets approved, not nearer. It still isn't claimed anywhere.**

The engine now weighs road cost, lets homes face the road outside, and runs gardens up to the boundary. None of that was meant to help here, and it didn't: fitting land better moves the count away from schemes approved well below what fits. 0 checker failures.

| Site | Real | Likely | Council's mix | Yardstick |
|---|---|---|---|---|
| Pond Bridge | 123 | 129 (+5%) | 158 (+28%) | 98 (-20%) |
| Slade Lane | 105 | 116 (+10%) | 134 (+28%) | 83 (-21%) |
| Beaconing Fields | 81 | 118 (+46%) | 140 (+73%) | 92 (+14%) |
| Nant y Dderwen | 39 | 54 (+38%) | 65 (+67%) | 45 (+15%) |
| Gibbas Way (not known to be approved) | 50 | 81 (+62%) | 88 (+76%) | 58 (+16%) |
| Sageston (not known to be approved) | 12 | 16 (+33%) | 19 (+58%) | 14 (+17%) |
| Fern Rise | 9 | 16 (+78%) | 19 (+111%) | 11 (+22%) |
| **Average miss** | | **39%** | **63%** | **18%** |

Each scheme's own mix on its own land (`npm run report:own-mix`): Slade Lane 120 against 105, Beaconing Fields with garages 83 against 81, Nant y Dderwen 54 against 39, Fern Rise with garages 8 against 9. Slade Lane and Nant y Dderwen also carry flats we don't draw.

## Second test: real sizes and mix from energy certificates

**Result: still not good enough to show users. It stays switched off.**

Two things changed since the first test below: homes are drawn at the middle size really built in Pembrokeshire (`builtNearby.ts`, 2,532 estate homes since 2013) and the mix is what those homes were. The rules didn't change and were committed with the change, before the run. 0 checker failures.

| Site | Real | Likely | Today's default | Yardstick |
|---|---|---|---|---|
| Pond Bridge | 123 | 125 (+2%) | 150 (+22%) | 98 (-20%) |
| Slade Lane | 105 | 107 (+2%) | 125 (+19%) | 83 (-21%) |
| Beaconing Fields | 81 | 122 (+51%) | 140 (+73%) | 92 (+14%) |
| Nant y Dderwen | 39 | 56 (+44%) | 66 (+69%) | 45 (+15%) |
| Gibbas Way (not known to be approved) | 50 | 76 (+52%) | 88 (+76%) | 58 (+16%) |
| Sageston (not known to be approved) | 12 | 13 (+8%) | 14 (+17%) | 14 (+17%) |
| Fern Rise | 9 | 16 (+78%) | 19 (+111%) | 11 (+22%) |
| **Average miss** | | **34%** | **55%** | **18%** |

**It got worse on average because the old homes were too big, and that was hiding how much the engine packs in.** The two dense estates now land within 2%. The bungalow-led and edge-of-village ones are far over: what got approved there is well below what the rules would let you fit.

### The layout on its own

Real mix, on the land the scheme really used:

| Site | Real | Arnor | Homes drawn at |
|---|---|---|---|
| Slade Lane | 105 | 117 (+11%) | its own real sizes. 10 flats also stand on the real site, so roughly level |
| Beaconing Fields, with garages | 81 | 75 (-7%) | sizes from a run of certificates that probably is this scheme (its 28 three-beds and 4 two-bed terraces match exactly; bungalows and four-beds less surely). 85 at county sizes |
| Nant y Dderwen | 39 | 44 (+13%) | county sizes; its own aren't known |
| Fern Rise, with garages | 9 | 8 (-11%) | county sizes; the real ones are about 100 m2, so this flatters us |

So the layout is about level with a real architect, over on two and under on two. The earlier finding that we were 10 to 14% short everywhere was mostly oversized homes.

### What's missing

How dense the approvals really are in a given place. The four approved schemes run from 18 to 27 homes per hectare, flats included; Arnor's likely scheme on the same land runs from 25 to 32 without any. More homes that fit is the "most you could fit" answer, not the likely one.

---

## First test: mix from four approved schemes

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
