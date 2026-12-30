# Our own copies of open maps

Cut into 10 km National Grid squares and read by `src/lib/ourCopy/server.ts`. Don't edit them by hand: run the script again.

| Folder | What | From | Script |
|---|---|---|---|
| `england` | Protected land, trees and buildings: 16 maps | [Planning Data](https://www.planning.data.gov.uk), Ministry of Housing, Communities and Local Government | `scripts/england-maps.py` |
| `wales` | Outlines of 1.6 million registered titles | [HM Land Registry](https://use-land-property-data.service.gov.uk/datasets/inspire) | `scripts/wales-titles.py` |

`about.json` in each says when it was copied. `public/land` is the land people can choose from on the map, from `scripts/land-to-find.py`.

## Licences

All under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

England: © Crown copyright and database right 2026. Contains data from Historic England, Natural England, HM Land Registry, Ordnance Survey and local councils.

Wales: This information is subject to Crown copyright and database rights 2026 and is reproduced with the permission of HM Land Registry. The polygons (including the associated geometry, namely x, y co-ordinates) are subject to Crown copyright and database rights 2026 Ordnance Survey 100026316. [Conditions](https://use-land-property-data.service.gov.uk/datasets/inspire/#conditions).
