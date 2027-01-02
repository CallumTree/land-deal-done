---
name: uk-housing-layout
description: Use when designing, changing or judging where homes, plots, gardens, parking, private drives or greens go on a UK housing site. Also when a layout leaves land over, bunches homes along one road, misses the number of homes the council wants, leaves a corner empty, or doesn't look like a real estate.
---

# Laying out homes on a UK site

**Every bit of land belongs to somebody:** a home's plot, a road, a green somebody chose, or a strip kept clear for a reason you can name. If some of it belongs to nobody, the layout isn't finished.

Most of what goes wrong is that one thing. Homes bunch along one road because their gardens stop at a fixed depth. The council's number can't be reached because the land that would hold the last few homes is lying in strips.

## The order to work in

1. **Take off what can't be built on:** trees, hedges, pipes, flood, steep ground. What's left is the only area that counts.
2. **Divide the number by that area.** Homes per hectare picks the kind of place (next section). Don't start with house types.
3. **Way in, then roads.** As little road as reaches everything. Streets that join up beat dead ends.
4. **Blocks:** two rows of homes, backs to each other, gardens meeting. About 40 to 50 m from street to street.
5. **Corners and pockets** (below).
6. **Edges** (below).
7. **One green, on purpose.** Not what was left.
8. **Look for land that belongs to nobody** and go back to 4.

## The number picks the homes

Homes per hectare of land you can build on. The bands are our own reading of the evidence, not a standard.

| Homes/ha | Homes | Cars | The land |
|---|---|---|---|
| Under 15 | Don't spread them thinner than this | Beside the house | Build at 15 to 20 and make the rest one real green |
| 15 to 25 | Detached, bungalows, some semis | Beside the house | Gardens run back to the fence |
| 25 to 35 | Semis and terraces, a few detached | Beside, or in front | Ordinary gardens |
| 35 to 50 | Terraces and small semis, corner homes | In front of short rows, at the end of a row, in small courts people can see | Smallest gardens the rules allow |
| Over 50 | Houses rarely get there | | Say how many do fit. Flats are parked |

Why we think so:
- 76 estates in Pembrokeshire run from about 15 to 34. Bungalows and big detached homes are at the bottom, terraces and small semis at the top. The kind of home predicts homes per hectare; what's nearby doesn't (`test-sites/ESTATE-DENSITY.md`).
- On 44 fields where councils want 30 to 45, swapping to small terraces and semis took the ones we reach, or come within 5% of, from 14 to 24. Shorter gardens or one parking space did much less.
- The Essex Design Guide changes its advice at 20: detached homes among trees below it, joined-up rows above it. It's stricter than what gets built.
- Two fields at Blakeney, 30 homes each. One fills its 1.5 ha. The other is 3.1 ha with about half left open. Both come to 18 to 20 on the land they use. (From search extracts, not the council's own papers. Two fields is thin.)

## Corners and pockets

- **The end home faces both streets:** door on one, windows on the other. Its garden wall on the street is 1.8 m high and as short as it can be.
- **A pocket deeper than one plot, too small for a road:** a shared private drive, up to 5 homes.
- **A pocket too small for a home:** it goes to the garden next to it. Never a sliver called open space.
- **A strip between two rows of back gardens:** the gardens meet in the middle.

## Edges

- **Neighbours' back gardens:** ours back on to them, fence to fence. Keep the distances below.
- **A street, a path or a green:** homes face it. A back fence along one is a mistake, and no path runs between back gardens.
- **Countryside:** homes look out over it, or the green goes there.
- **A hedge, bank or ditch:** it keeps a strip of its own and the garden fence stops short of it. Ecologists in England commonly ask for 5 to 10 m. Inside a garden nobody can promise it stays.

## Figures, and whose they are

None of these is law. Councils differ, and a council's own figure beats this table.

| What | Figure | Whose |
|---|---|---|
| Homes on a private drive | 5 at most | Essex, Herefordshire, North East Lincolnshire, Bristol |
| How wide it is | 3 m, and 5.5 m for the first 6 m off an ordinary street. 3.7 m if a fire engine uses it | Essex. North East Lincolnshire wants 4.1 m |
| Passing place and turning | Past 18 m long | Essex |
| Bins | Put out within 25 m of the road, carried 30 m at most | Essex. North East Lincolnshire wants 20 m |
| Fire engine | Within 45 m of the home | Approved Document B, and the app's rule |
| Back to back | 21 m in the app | Essex now says 25. The government's design code shows 15 to 20 |
| Side of one home to the back of another | About 10 m | Government's design code |
| New home to a neighbour's back fence | 15 m | Essex |
| Back garden | 10 m deep in the app. 100 m², or 50 m² for one and two beds | Essex for the areas |
| Parking in front | House 6 m back from the pavement | Government's design code |

Sources: National Model Design Code part 2 (Open Government Licence), Essex Design Guide, each council's highways guide. Read 2 January 2027. Ideas and figures only: the Essex guide's words and drawings are theirs.

**American guides don't carry over.** Wide bulbs at the end of a road, back alleys and lots sized in feet aren't how it's done here.

## When it's done

- Under 10% of the land belongs to nobody.
- The council's number is met, or the app says how many fit.
- Every home has its front to a street or a private drive, and nobody's back fence is on one.
- No corner is empty that a private drive could reach.
- An architect couldn't point at a strip and ask whose it is.

## Common mistakes

| Mistake | Instead |
|---|---|
| Calling leftover land a green, a verge or "landscaping" | A green is 10 m wide or more, on a street, and somebody would sit on it |
| More homes to use the land up | The number was settled in step 2. Bigger gardens, then a green |
| Every garden the same depth | The same least depth. Past that they take what's behind them |
| Gardens in odd shapes to soak up every metre | Straight fences, one piece, nothing narrower than a mower |
| One kind of home everywhere | The band sets the mix, not one type |

## In this repo

- A plot is a fixed rectangle today: `HomeShape` in `src/engine/generateLayout.ts`. Everything that reads `plotBng` takes it to be one.
- The mix is settled in `src/engine/mixPlan.ts`, the green in `openSpace.ts`, leftover land in `landUse.ts`.
- **`npm run report:architect` measures it** on 80 fields councils set aside. On 2 January 2027 none left under 10% to nobody. Where the council wants few homes the middle field left 62%, where it wants many 38%, and 14 of 44 came within 5% of the number. On the land, homes and number a real architect had at Nant y Dderwen: 39 of 39, with 41% nobody's.
- `scripts/invariants*.ts` says what's legal. Never loosen it to pass. Never tune a setting to hit one scheme.
