# Is the land value right outside Pembrokeshire?

28 December 2026. A field in Preston came out at a loss of about £1m. Estates
do get built in Preston, so either our sums were wrong or something real was
going on. Three checks, and one fault found.

## 1. Against the council's own study

Central Lancashire's viability report (February 2025) tests a 150-home field at
30% affordable, with the same levy and contributions we use. Ours is a 4 ha
field, 134 to 138 homes, at each council's own prices.

| | Sales a home | Land a home |
|---|---|---|
| Theirs, low prices | £222,000 | -£12,800 |
| **Preston, ours** | £231,000 | **-£13,500** |
| **South Ribble, ours** | £250,000 | **+£5,000** |
| **Chorley, ours** | £261,000 | **+£9,400** |
| Theirs, middling prices | £260,000 | +£10,200 |

Read off their line at the same sales, ours are within £6,000 a home either way.
**Their study says what we do: where Preston is cheap, a field doesn't pay with
everything the council asks for.** All its low-price schemes lose money. So do
the 30-home ones at middling and high prices.

How estates got built there all the same: since the end of 2016 building has
gone up 55% (ONS) and new homes in Preston 19%.

## 2. Against the government, council by council

The government publishes what housing land is worth in every English council
(2023, published March 2026) and what it assumed: no affordable homes, no levy
or contributions, a serviced site. The method was written before the result was
seen: our sums on those assumptions, at end of 2023 prices, for 247 councils
outside London where its site is all houses.

- **They put councils in almost the same order** (rank agreement 0.95).
- **The middle council is 1.3% of sales over.** 8 in 10 are between 9% under and
  14% over.
- Preston: ours £1.25m a hectare, theirs £1.01m. So we aren't low there.
- **Where homes are dear we come out high.** The dearest quarter of councils
  (over about £4,700 a m²) is 12% of sales over, the cheapest quarter 6% under,
  and it's the same inside every region.

Nothing in the app is set from this, and it mustn't be. The government's costs
are BCIS's, and working those back out isn't allowed.

## 3. Why dear places come out high

Not settled. Two things point different ways:

- **For:** new homes are bigger where they're dearer. Official average sizes go up
  about 0.17% for each 1% on the price, give or take 0.05, inside regions and
  with one-off houses allowed for. We use one set of sizes everywhere, so we'd
  read a big home's price as a high price per m².
- **Against:** councils' own studies don't show it. In Charnwood they use £3,100 to
  £4,300 a m² by size and place, and ours averages £3,660. In York we're 4%
  under theirs, not over.

It could also be that building costs more in dear districts than the region's
figure says. Not changed until there's something better to go on: floor areas
for new homes in each council, from the national energy certificate file.

Tried and dropped: taking each council's middle semi, terrace and detached to be
the average size for its own mix. It moved Preston by under 1% and Newcastle-under-Lyme
further from its own study.

## The fault: a cliff at 50 homes

Studies give one building cost for smaller sites and one for bigger ones. Used
as they stood, **the 50th home in Preston put £930,000 on the land**, and a
39-home site was charged like a 10-home one. Now the cost runs smoothly between
the sizes a study tested, usually 30 and 75 homes (`src/rules/buildCost.ts`).
Pembrokeshire's report has its own table of eight sizes, used as it is.
