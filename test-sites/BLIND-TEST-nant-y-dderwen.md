# Blind test: Nant y Dderwen

Written 22 Dec 2026, when Callum added the folder to the Drive case study library. **Only the file names have been read. Nothing in it has been opened.** Don't open any of it until the engine is ready and its commit is written below.

- **Not to be used until:** the engine keeps to the mix (done), draws garages (done), and allows a second entrance (done 23 Dec 2026). If the survey plan shows a second way in, it goes in as an input like the first. A sealed site can only be spent once.
- **Engine under test: `bf2ecb2`.** Written here on 23 Dec 2026, before anything was opened, after Callum said to carry on. No engine change after that until both runs are recorded.
- **Open first, for the land only:** `Location Plan and Topographic Survey Plan.PDF`, then `Appenix_2_-_Tree_Constraints_Plan.pdf`. Between them they should give the boundary, levels, hedges and trees.
- **Stay shut until run A is pushed:** everything else. That includes the decision letters, both Section 106 agreements, the phase plan, the 3D views, the Savills and sales agent reports, and the drainage drawings, which show the layout.
- If anything seen while tracing hints at the number of homes, it is written down here and not counted.

## Two runs, same engine, inputs locked in git first

- **Run A, blind:** nothing but the land. This is the number a user would see first.
- **Run B, real mix:** open the schedule, give the engine the real proportions of each type, turn garages on if most of its detached homes have them, change nothing else. This tests the layout on its own.

Each is one run of 6000 tries with no time limit, and the first result stands.

## Pass

- 0 rule breaks in both.
- Run B: between 90% and 110% of the real number of homes, flats left out.
- Run A: between 90% and 125%, **and** closer to the real number than a flat 22 homes per hectare.
- Both runs are reported whatever they say. Passing B and failing A means the layout works and the default mix doesn't.

The same site gives answers about 5% apart depending on how long the search runs, so nothing finer than that means anything.

## What was seen while tracing

- Opened: the location and survey plan, and **page 1 only** of the tree plan. Pages 2 and 3 of the tree plan are titled "Revised Site Layout", so they were not viewed.
- Neither drawing shows a proposed home, road or entrance. No home count, plot number or site area has been seen.
- Traced area 2.04 ha, so the yardstick is 22 x 2.04 = **45 homes**.
- The entrance is our own guess by a stated rule, because the real one isn't known yet. If it's wrong, that is reported beside the result, not corrected in it. All judgement calls are in `nant-y-dderwen-saundersfoot.json`.

## Run A (recorded before the answer was opened)

- 23 Dec 2026, engine identical to `bf2ecb2`, inputs locked in commit `a5a2e70`, one run of 6000 tries, 8.3 seconds.
- **58 homes, 331m of road, 35% open land, 0 rule breaks.** Drawing: `source/nant-y-dderwen/run-a-result.svg`.

## The answer (opened after run A was pushed)

- Committee report for NP/25/0614/FUL (recommended for approval): **47 homes: 39 houses and bungalows, 8 flats.** The first permission, NP/23/0168/FUL (February 2024), was 54, with 19 market apartments in the middle. The later scheme is used because it is the one made of houses. No decision notice for it is in the folder.
- Houses and bungalows: 11 bungalows (2 one-bed, 1 two-bed, 8 three-bed), 6 two-bed semis, 10 three-bed semis, 2 three-bed detached, 3 four-bed detached, 4 two-bed terraces, 3 three-bed terraces.

## Run B inputs (locked before running)

- Mix: 3-bed-bungalow 11, 2-bed-semi 6, 3-bed-semi 10, 3-bed-detached 2, 4-bed-detached 3, 2-bed-terrace 4, 3-bed-terrace 3. The engine has one size of bungalow, so all 11 use it.
- Garages off: the report says a single home has one.
- Everything else as run A. Passes at 35 to 43 homes (39, give or take 10%).

## Run B

- One run, engine still identical to `bf2ecb2`: **44 homes, 354m of road, 0 rule breaks.** Drawing: `source/nant-y-dderwen/run-b-result.svg`.
- Mix delivered: 10 bungalows, 7 two-bed semis, 11 three-bed semis, 2 three-bed detached, 3 four-bed detached, 6 two-bed terraces, 5 three-bed terraces.

## Result: NOT A PASS

| | Arnor | Real | |
|---|---|---|---|
| Run A, blind | 58 | 39 houses and bungalows (47 with the flats) | 49% over (23% over with the flats). Further out than the 22 per hectare yardstick (45) whichever way it's counted. **Fail** |
| Run B, real mix | 44 | 39 | 13% over; the limit was 10%, or 43 homes. **Fail, by one home** |

Rule breaks: 0 in both.

## Reported beside the result, not corrected in it

- **Tracing miss, mine.** The real scheme keeps a belt of trees along the north and west and leaves the north-east corner unbuilt. The green infrastructure statement puts the field at about 1.8 ha; the red line traced here is 2.04 ha. The belt was visible in green on page 1 of the tree plan and should have been marked as not buildable.
- The real scheme's 8 flats stand on some of the land Arnor gave to houses, so 39 slightly understates what the land carries.
- The entrance rule worked: the guess came out within a few metres of the real one (judged by eye against plan R548 P-42).
- The road pattern is close to the real one: in from the east, along the south, with a spur north through the middle.

## What it tells us

1. **The layout side is close.** Across the two blind sites with the real mix it is 13% under (Beaconing Fields, by then no longer blind) and 13% over (here), so there is no steady lean to tune out.
2. **The default mix is the real problem.** It failed both blind tests by far more than the layout did.
3. **Land that can't be built on has to be found first.** Trees and tree belts matter as much as the road pattern.
4. The sales agent's note (September 2025) says buyers want garages, four-bed detached homes and small bungalows, and that three and four-bed semis fall between markets. Savills (July 2025) says two and three-bed houses sell fastest and flats slowest. That is direct evidence for the likely scheme here.

## Follow-up, 23 Dec: where did the extra homes come from?

Callum's challenge: going over the real count isn't a fail if the extra homes come from using the space better. Fair, so it was checked. The results above stand; this is separate, and no longer blind.

**Correction to "Tracing miss" above.** Lining plan R548 P-42 up with the trace (six shared corners, within 0.4m) shows the belt along the west was never inside the traced site. The miss is one corner past the hedge, in the north-east: 0.19 ha. The real scheme leaves it empty; the reason hasn't been found in the documents.

Same engine (`bf2ecb2`), two search lengths each (6000 and 4000 tries), 0 rule breaks. Areas traced by eye from the plan, saved in `source/nant-y-dderwen/usable-land.json`.

| Land given to Arnor | Mix | Homes |
|---|---|---|
| As traced, 2.04 ha | default | 58 |
| As traced, 2.04 ha | real | 44 |
| Corner past the hedge out, 1.85 ha | real | 41, 40 |
| Drainage strip and pumping station out too, 1.72 ha | real | 37, 38 |
| Land under the 8 flats out too, 1.60 ha | real | **35, 35** (the real scheme has 39) |
| Same 1.60 ha | default | 42, 44 |
| Same 1.60 ha, homes at the minimum size instead of 25% above | real | 41, 36 |

- **The extra homes were not better use of space.** They were a different mix, plus land the real scheme couldn't or didn't build on.
- **On the same land with the same mix, the real architect beats Arnor by about 4 homes (10%).** Beaconing Fields was about 13% short on the same basis. So "no steady lean" above is wrong: on both sites Arnor comes out short once the land and mix match.
- House size may be part of it, but 41 and 36 from the same inputs is too noisy to say.
