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
