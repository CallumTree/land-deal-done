# How close is our count to what the council's own plan expects?

Councils that set land aside for homes usually say how many they expect on it. Nobody here has looked at those numbers while building the engine, so they make a blind test, and there are hundreds.

## The rules, written before it was run (29 Dec 2026)

- **Which land:** every piece in `public/land` that is in one piece, 0.3 to 5 ha, and has a number of homes. A range counts as its middle.
- **Houses only:** left out if the council expects more than 45 homes a hectare, because that means flats and we don't do flats.
- **Mixed uses left out,** because we don't know how much of the land the other use takes.
- **How many:** 150, picked at random with a fixed seed (2912).
- **What's compared:** the count on the app's own starting settings, with nothing marked on the land and no ground levels, against the council's number.
- **What it has to beat:** a flat guess of 30 homes a hectare on all the land. If it doesn't, our count adds nothing over a sum on the back of an envelope.
- No setting gets changed to improve the result.

A council's number is an estimate made years before anybody designs anything, often a density times an area. So this measures agreement with planners, not with what gets approved or built.

## What happened (30 Dec 2026)

**A draw, so it fails its own rule.** 150 pieces out of the 233 that fit, in ten councils. Every one is in `council-numbers.jsonl`.

| | Middle miss | Leans | Within 20% |
|---|---|---|---|
| Our count | 22% | 12% over | 45% |
| 30 a hectare | 23% | 14% over | 47% |

- **Where the council plans ordinary estates we're close:** Sheffield 14% out and leaning neither way, Pembrokeshire Coast 11%. Pieces of 2 to 3 ha, 11%.
- **Where it plans very loosely we're far over:** Tunbridge Wells expects about half what fits, Lancaster a little over half. We haven't read why. The likely reason is policies that keep part of a site open, for trees, views or the edge of a village.
- Leaving out the top and bottom tenth, councils range from 12 to 36 homes a hectare and ours from 24 to 34. So what decides the council's number is mostly something we don't know about.
- Run at the speed of an old phone, which costs a home or two on each, and with no homes facing a road outside, because the real roads weren't looked up.

## What it means for the app

- **Where the council has given a number, show it** beside ours and say whether ours is over. Done: the Design tab, the Site tab and the report.
- Don't claim our count predicts what a council will accept anywhere else. It still doesn't beat a sum on the back of an envelope.
- What might beat it is reading how much of each site the policy keeps open. That's in the plan's words, not in its maps. Not tried.
