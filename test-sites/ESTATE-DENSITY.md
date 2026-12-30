# Does "nearby" tell you what will get built? 24 Dec 2026

**No, not in Pembrokeshire. What you build tells you, where you build doesn't.**

Every new home certificated in the county (5,541) was put on the map and grouped into estates of 10 or more. 76 of them have few or no flats. Each one's density was then guessed from the others, never from itself. Repeat it with `scripts/estate-density.py`.

| Guess from | Average miss | On estates of 25 or more |
|---|---|---|
| The middle of the whole county | 26% | 18% |
| The nearest estate | 32% | 23% |
| The nearest five | 27% | 20% |
| Its share of bungalows and usual home size | **16%** | **11%** |

- The nearest estates are a worse guide than the county as a whole.
- The mix doesn't follow the neighbours either: bungalows -0.08 and home size -0.04, where 1 is always and 0 is not at all.
- Estates run from about 15 to 34 homes per hectare. Bungalows and big detached homes sit at the bottom, terraces and small semis at the top.

## What it means

The plan was to find out how dense approvals are near a site and design to that. That won't work here: the information isn't there. The count follows from the kind of scheme, and that is the developer's choice, not something to predict from a map.

So the evidence to show beside a layout is **what estates with this mix of homes run at**, not what was built down the road. That would replace the flat 18 to 27 range now on the Design tab.

## Limits

- One county. It may be different in a city.
- Land is measured from the homes outwards, so open space round the edge isn't counted. Slade Lane comes out at 28.8 against 27.2 for the whole site, Beaconing Fields 23.6 (with some neighbours caught in it) against 19.9. This needs settling before the two are compared in the app.
- Bedrooms aren't on certificates, so size stands in for them.
