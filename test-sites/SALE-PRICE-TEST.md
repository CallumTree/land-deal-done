# How close are our sale prices?

26 December 2026. Sale prices move the land value more than anything else, so
this measures how far out they are, and the app shows the land as a range from
that instead of one figure that looks exact.

## Test 1: England and Wales, hidden estates

The method, the split and the measure were written down before any result was
looked at (`scripts/where-prices.py`, top of the file).

- **Given:** every sale in the Land Registry before July 2024.
- **Hidden:** every new street of 10 or more homes that started selling after
  that. 1,282 streets, 20,458 homes, 222 councils.
- **Asked:** what did the middle home on each street sell for?

| | Usual miss | Within 10% | Within 20% | 8 in 10 real estates sold between |
|---|---|---|---|---|
| The council's middle price for new homes | 9.7% | 51% | 78% | 15% under and 28% over |
| ...and which part of the council it's in | **8.4%** | 57% | 84% | **16% under and 20% over** |

What helps is knowing the postcode sector, about 3,000 homes: what older homes
sell for there, and what new ones have. The gain is real but small, mostly on
dear estates that used to be badly under-priced.

## Test 2: Pembrokeshire, price per m²

Test 1 can't see size, because the Land Registry doesn't record it. Here floor
areas come from energy certificates, matched to sales by where they are: 49
groups of new homes sold from 2017 to 2026, moved to 2024 money and set against
the council's own prices.

| | Estates | Usual miss | 8 in 10 sold between |
|---|---|---|---|
| Inland, the council's price areas | 40 | 7.5% | 16% under and 7% over |
| Inland, allowing for size | 40 | 8.2% | **11% under and 11% over** |
| National park coast, as it was | 7 | 42% | 25% and 67% **over** |
| National park coast, with place and size | 7 | 15% | **1% under and 53% over** |

- **The park coast was badly wrong.** The council's price areas come from a plan
  that doesn't cover the national park, so St Davids was priced like the cheapest
  land next to it. It's better now but still low, on only seven estates, and the
  range says so.
- **Bigger homes sell for less per m².** On the same estate, twice the size goes for
  about 14% less per m² (slope -0.216, give or take 0.053, 71 groups). The app
  used one price for every size, which flattered 5-beds.
- **Inland, the middle estate sold about 6% under our price.** Left alone: the council's
  figures are what its own planners use, and 40 estates over nine years isn't enough
  to overrule them. It's inside the range.
- Knowing the postcode sector as well made inland Pembrokeshire slightly worse (8.8%),
  because the council's areas already say where it is. So it isn't used there.
- Bungalows showed no premium beyond their size here, against the council's 20%. Too
  few bungalow estates to change it on. Worth knowing if a scheme is all bungalows.

## What the range is made of

Each figure is moved to its worst and best by itself, and the ends are added by
squares (`src/lib/landRange.ts`).

| Figure | Moved by | Where that's from |
|---|---|---|
| Sale prices | as measured above, by where the site is | Measured |
| Building costs | 10% either way | Our judgement |
| Roads | 20% either way | Our judgement. Birmingham's rate is 36% over ours |
| Walls and earth | 40% under to 50% over | Published rates |
| Nitrogen credits | £2,500 to £7,000 a home | What England has paid. No Welsh price yet |
| Anything the user typed in | 5% (15% for the ground) | Our judgement |

The share of affordable homes, the profit and the number of homes aren't in it: those are
choices or rules, not measurements.

## Licences

Sales: contains HM Land Registry data © Crown copyright and database right 2026, under
the Open Government Licence. Floor areas and property numbers in energy certificates are
open too; their addresses and postcodes are for energy purposes only and weren't used.
Neither file is in this repository.
