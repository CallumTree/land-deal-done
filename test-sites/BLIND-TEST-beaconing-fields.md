# Blind test: Beaconing Fields

Written before any file for this site was opened.

- **Engine under test:** commit `ea98786`. No engine change until the result is recorded.
- **Search:** 6000 tries, no time limit, council mix, market tenure: the same settings as the scorecard.
- **Inputs allowed:** site boundary, scale, access point, and land that can't be built on (drains, buffers, trees, basins, flood). Traced from drawings.
- **Not to be looked at first:** the number of homes, or the accommodation schedule. If a drawing used for tracing shows the proposed homes, that is written down here, and they are not counted.
- **One run.** The first result stands, whatever it is. Tracing mistakes found afterwards are reported next to it, never swapped in for it.
- **Pass:** 0 rule breaks, and at least 90% of the real number of houses. More than 125% counts as "too good: audit", not as a pass.
- **Yardstick:** a flat 22 homes per hectare on the site area. The engine has to be closer than that to have earned its keep.
- **Flats:** houses and bungalows are compared; flats are left out, as on the other sites.

## What was seen while tracing

- Opened: the house-type sheets, and the Proposed Site Plan (revision H). **Not opened:** the decision notices, the officer's report and the application form.
- The site plan shows the proposed homes. It was redrawn from its layers with homes, plots and new roads left off, and only that version was used. Some proposed plot fences were visible in two corners (north-west, and beside the entrance lane), where the site edge had to be found.
- Plot numbers showed up in three places: revision notes mentioning plots 48, 49 and 74, so there are **at least 74 homes**. No schedule or total was seen, and nothing was counted.
- Stated site area 4.06 ha, so the yardstick is 22 x 4.06 = **89 homes**.
- Full tracing notes, including what was left out, are in `beaconing-fields-milford-haven.json`.

## The run (recorded before the answer was opened)

- 22 Dec 2026, engine identical to `ea98786`, inputs locked in commit `4f851da`, one run of 6000 tries, 16.5 seconds.
- **112 homes, 669m of road, 37% open land, 0 rule breaks.** Drawing: `source/beaconing-fields/blind-run-result.svg`.

## The answer (opened after the run was pushed)

**81 homes, no flats. Arnor's 112 is 38% over. Result: NOT A PASS.**

- Over 125%, so by the rules above it is "too good: audit".
- It lost to the yardstick: a flat 22 per hectare gives 89, which is 10% out.
- Rule breaks: 0, as required.

## Why (diagnosis only: none of this changes the result)

- 39 of the 81 real homes are bungalows, most with garages, on wide plots. Arnor's default mix has none, so it drew narrow two-storey homes in tight rows.
- Same engine, same site, given the real mix as its target: **83 homes**, 0 rule breaks.
- That 83 flatters it. It drifted off the mix it was given (33 bungalows, not 39; 16 two-bed terraces, not 4), it draws no garages, and it leaves most of the north-west corner empty where the real scheme has about 9 homes off a second entrance. Those errors partly cancel.

## What it tells us

1. Which homes get built moves the count more than the road pattern does. The mix has to be a question the user sees, not a hidden default.
2. "Most homes the rules allow" is a ceiling, not what a scheme will get. The app must not show it as the likely number.
3. One entrance isn't enough: real sites this size can have two.

## Afterwards

22 Dec 2026: the engine was changed to keep to the mix it's given. With the real mix it now gives 77 homes in close to the real proportions (37 bungalows, 22 semis, 9 four-beds, 4 and 5 terraces), and 109 on the default mix. This site is no longer blind, so neither number is a test result.

23 Dec 2026: with garages and the real second entrance added as well, the real mix gives 71 homes and the default mix 119.
