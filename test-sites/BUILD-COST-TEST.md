# Do our building costs hold up outside Pembrokeshire?

27 December 2026. Until now every site in the country was built at
Pembrokeshire's cost. Now where the site is decides, best first:

1. the council's own viability study, where we've read it
2. one cost for the country, moved by what building trades are paid in that region
3. the country's figure, if we can't tell where it is

## Why pay

Materials cost much the same everywhere and people don't. The published
regional factors belong to the Building Cost Information Service, even where a
government body prints them, so they can't go in the app. What building trades
earn in each region is an official figure that anyone may use.

The rule was fixed before it was compared with anything: cost moves one for one
with the middle hourly pay in specialised construction trades, averaged over
2024 to 2026 (ONS earnings survey, table 5.5a).

## What it's set from

Councils' own figures, all moved to May 2024 with the ONS cost index, £ per m².

| Study | Region | Homes | Theirs | Ours | |
|---|---|---|---|---|---|
| Pembrokeshire 2024 | Wales | 10 to 49 | 1,393 | 1,393 | level |
| Carmarthenshire 2024 | Wales | 10 to 19 | 1,425 | 1,430 | level |
| Carmarthenshire 2024 | Wales | 20 to 50 | 1,350 | 1,375 | +2% |
| Carmarthenshire 2024 | Wales | 51 to 100 | 1,250 | 1,250 | level |
| Central Lancashire 2025 | North West | up to 50 | 1,482 | 1,482 | level |
| Central Lancashire 2025 | North West | over 50 | 1,309 | 1,330 | +2% |
| Uttlesford 2024 | East of England | big sites | 1,393 | 1,370 | -2% |

**This isn't a blind test.** The one cost for the country was set from these four
studies. What it does show: take regional pay out, and four studies by three
firms in three regions agree to within a few per cent. Before that they were up
to 11% apart.

## The blind one: passed

**Charnwood** (East Midlands), viability report, October 2025, table 5.12. The
prediction was written down and committed on 27 December, before the table was
opened on the 28th. Its costs are from April to June 2025.

| | Ours, moved to then | Theirs | |
|---|---|---|---|
| Under 50 homes | £1,519 | £1,508 | +1% |
| 50 or more | £1,361 | £1,333 | +2% |

The pass mark was 10%. One council in one region: a second one somewhere dear
would say more. A search result had shown an older Charnwood figure (£1,468,
January 2025) on the way to this one, after the prediction was fixed.

Studies also allow more for roads and outside works on big sites: Charnwood 10%
of building costs under 50 homes and 20% over. Ours are measured off the layout,
at the same rate per metre whatever the size.

Since then the costs run smoothly between sizes instead of stepping at 50 homes:
see `LAND-VALUE-TEST.md`.

## Home sizes

No open figures give the size of a new home by type for each council, so every
site uses the middle sizes of 2,532 estate homes measured from Pembrokeshire's
energy certificates. Two checks:

- **Prices agree.** Central Lancashire's study has new homes selling at about
  £3,000 a m². South Ribble's middle new semi sold for £242,000 and detached for
  £354,000 (ONS), which makes them 81 m² and 120 m². Ours are 84 and 115.
- **Official averages are bigger.** New houses in 282 councils average 10% to 12%
  more than our sizes give for the same mix. That average takes in one-off
  houses, which are far bigger than estate ones, so some of the gap is real and
  some isn't. We can't split it with open data.

Councils' studies use 79, 93 to 100 and 130 m² for 2, 3 and 4 beds. Those are
the space standard and a rule of thumb, not measurements.

The better answer is the full national certificate file, which needs somebody to
sign in and download it.

## What gets built

`scripts/local-homes.py` counts what each council gained between 2014 and 2024.
On Pembrokeshire, where certificates say what was really built: terraces 12%
against 11%, bungalows 16% against 19%, semis 37% against 46%, detached 35%
against 24%. Some one-off houses still get through, most in rural councils.
