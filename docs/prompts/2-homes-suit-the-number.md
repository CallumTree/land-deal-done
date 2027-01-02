# 2. The homes suit the number

Read `docs/prompts/README.md` first. It applies here. Job 1 has to be in.

## Why
The council's number says what kind of place it wants. Thirty homes on a big field is detached homes and bungalows. Ninety on the same field is terraces. We use the same mix, what gets built locally, for both. So a small number leaves land over and a big one can't be reached. Small terraces and semis alone took us from 14 of 44 fields to 24.

## What to build
When the council's number is known and the user hasn't picked their own homes, choose **the biggest homes that still reach the number.**

- Start from what's really built in that council (`src/rules/localHomes.ts`) and tilt it: a few steps towards bigger, a few towards smaller. So it stays local, and every step still has at least three kinds of home.
- Go down from the biggest step until a quick count reaches the number, then search properly with that one. If none reaches it, use the smallest step and say how many fit, as now.
- Bungalows stay together, as they are now.
- Land with no council number keeps "Built locally".
- **Check what it does to the land value and say so in your report.** Bigger homes sell for less a square metre, and the number comes first here, not the money.

## On screen
Design tab, "Which homes": a new first choice, **"Suits the number"**, then "Built locally" and "My own". It's only there when the council's number is. One tap on "Built locally" gives back exactly today's design. Share links made before this open as they did.

## Pass marks
- Many homes wanted: the number reached, or within 5%, on 24 of 44 or better.
- Few homes wanted: still 32 of 36.
- Nobody's land no worse than after job 1, on either group.

## Show it
One field where the council wants few and one where it wants many: today's homes beside the new ones, with the mix, the count and the land value of each.

Stop here.
