# Arnor (codename) — UK site design and feasibility for housing

Formerly Plot Line. **Arnor is a codename only: nothing launches under it until a trademark solicitor clears it.**

## What it does
Pick a piece of UK land. Arnor designs the roads, plots and homes by itself, checks them against the rules, costs that exact layout and says what the land is worth. Then the user can drag any of it and everything updates.

**The edge is the design engine.** Others already do land maps and lender comparison; a chatbot can do the sums. What we own is a checked layout with costs measured off it.

The flow: map → pick or draw land → **design** → report. Later: allocated and for-sale land on the map, lender comparison through an authorised partner.

## Settled with Callum, 22 and 23 Dec 2026
- **The user never has to draw a road.** The engine designs; dragging is optional.
- **Show the likely scheme first (23 Dec):** the one most likely to get planning that is also viable. The most homes that fit is one tap away, never the headline. Why: on Beaconing Fields the most that fit was 38% over what was approved, and it wasn't the scheme worth most either.
  - *Viable* is the council's own test (`Metrics.viable`): the target profit is met **and** what's left for the land is enough for the owner to sell.
  - *Likely to get planning* has to come from what has actually been approved and built nearby, not from our opinion. That evidence isn't in the app yet.
- UK-wide from the start. Pembrokeshire is where we test, not the product.
- Houses only. Commercial and industrial come later and need their own layout engine.
- One project at two depths: a quick check before buying, a full pack before borrowing.
- Launch without lending. Our cut is always disclosed and never changes a figure or the order of lenders.
- The current look is being replaced from scratch. Don't polish it.
- Parked: flats, commercial, planner accounts, lender integration, for-sale listings.

New ideas go on the parked list. This section changes only when Callum agrees and the reason is written down.

## How the engine works
`src/engine/generateLayout.ts` is the way in. Read its header first.
- `designer.ts` tries thousands of complete road patterns, fills each with homes and keeps improving the best. It must never go back to growing one road network step by step: that failed (`claude/network-generator-topology`).
- `userRoads.ts` fills any set of roads with homes. Designed and hand-dragged roads go through exactly the same code.
- `mixPlan.ts` holds the mix: a type can only be built while it is due its share, and homes over their share count for nothing when layouts are compared. Never compare layouts on raw home count: small terraces win and the mix drifts.
- `openSpace.ts` leaves enough land open, with one proper green on a street from 10 homes up.
- The app shows a quick design in a couple of seconds, then swaps in better ones from a longer search in the background.

**The independent checker (`scripts/invariants*.ts`) defines "correct"** and must stay at 0 failures. It works only from finished shapes and must not share road, plot or open space code with the engine.

## Scorecard
Run 23 Dec 2026, 0 checker failures. `npm run test:scorecard`, or `npx tsx scripts/draw-layouts.ts` to see the layouts.

| Scheme | Site | Real | Old engine | Arnor | Reading |
|---|---|---|---|---|---|
| Pond Bridge | 4.55 ha | 123 | 88 | 124 | Within 1% |
| Slade Lane | 4.23 ha | 105 | 55 | 103 | Within 2%. Test site corrected first (hedge traced across the only way through) |
| Sageston | 0.65 ha | 12 | 11 | 13 | One more |
| Fern Rise | 0.51 ha | 9 | 7 | 8 | One short |
| Gibbas Way | 2.70 ha | 50 | 49 | 68 | Far above: audit before believing it |
| **Beaconing Fields (blind)** | 4.08 ha | 81 | not run | 119 | **Failed the blind test: 112, 38% over.** 39 of the real homes are bungalows, our default mix has none. Now has its second entrance too. Given the real mix and garages: 71 |
| **Nant y Dderwen (blind)** | 2.04 ha | 39 | not run | 58 | **Failed the blind test: 49% over** (23% if the 8 flats count). Given the real mix: 44, 13% over. On the land the real scheme actually used, with the real mix: 35, 10% short |
| Meads | 2.93 ha | 59 | 62 | 87 | Not comparable: the real scheme includes 30 flats |

- **Going over the real count isn't a fail in itself (Callum, 23 Dec).** More homes on the same usable land, with the same mix and every rule kept, is a win. More homes from a different mix or from land that can't be built on is not. Check which before calling it either.
- **By that measure we don't beat a real architect yet.** With the real mix and fair land, Arnor is short on all four schemes we can check: Slade Lane 14%, Beaconing Fields 13%, Fern Rise 11%, Nant y Dderwen 10%. Slade Lane's "within 2%" above comes from the default mix and hides it. Oversized homes are the main suspect. Closing that gap, then passing it, is the engine's target.
- **The default mix failed both blind tests.** Rules, runs and diagnosis: `test-sites/BLIND-TEST-beaconing-fields.md` and `BLIND-TEST-nant-y-dderwen.md`. The other sites were in front of us while the engine was built. No sealed site is left.
- Never tune a setting to hit one of these numbers.

## Known gaps
- **Nothing finds unbuildable land for the user.** Trees, a pumping station and unused corners have to be marked by hand, and only where a site has them. Drainage needs no extra land: in the approved schemes it takes about the 5% the green already covers.
- **The likely scheme is built but switched off** (`scheme: "likely"`, evidence in `approvedSchemes.ts`). First test: 21% average miss, against 30% for today's default and 18% for a flat density guess. Don't switch it on until it beats the guess. See `test-sites/LIKELY-SCHEME-TEST.md`. Until then the app shows the default, which packs in the most homes with no bungalows: don't present it as what a user would get.
- The search picks layouts on homes in the mix, not on money or on the viability test.
- Every house type sells at the same price per m² (bungalows +20%) and costs the same to build per m². That probably flatters large detached homes and bungalows. Don't rank mixes on land value until there are real prices by type.
- The same site moves by about 5% depending on how long the search runs. Don't read anything into smaller differences.
- Garages are off unless asked for (`garages` input: one beside each detached house and bungalow). No screen offers them yet. The evidence splits: Beaconing Fields kept 43, Slade Lane had all of its taken out in October 2023. Only single garages beside the house: no pairs, doubles or integral ones.
- **Like for like we come out about 13% short on Beaconing Fields:** real mix, garages and both entrances give 69 to 71 against 81. No single cause found. Tried one at a time (23 Dec): shorter gardens and spacing +1 to 6, 90m² bungalows +2 to 4, no play area, pump or pipeline 0 to +4, no green +1 to 3, less parking 0. Not tried: roads that join up, and parking beside the house instead of in front.
- A semi can end up standing alone when its other half doesn't fit.
- Two entrances at most (`secondEntrance` input). The engine only uses the second where it helps, and it has to be told where it is: it doesn't know where public roads run, or how far apart entrances must be. No screen or share link carries it yet.
- Roads can't loop round and rejoin yet: every road is a dead end, so two entrances are never joined up. At Beaconing Fields the real ones are.
- Slope doesn't shape the design, and the green isn't placed at the low point where drainage needs it.
- The size of the green (5%, from 10 homes) is our choice, not a sourced standard.
- **Homes are built 25% above the space standard, on evidence from one bungalow scheme, partly misread.** Dropping to the minimum added 12 to 28% more homes on four sites, so this matters as much as the mix. Needs real floor areas (energy certificates). Don't change it to make a scorecard number fit.
- **The app isn't UK-wide yet.** It uses Pembrokeshire's rules, prices and build costs wherever the site is.

## Users
Two audiences, one tool, priced accessibly for both:
- First-time / solo UK property developers doing their own feasibility.
- Architects, land promoters/consultants, and housebuilders running feasibility at volume.

## Stack
- **Frontend**: Next.js + TypeScript, deployed to Vercel.
- **Backend**: existing Supabase project (Postgres + Auth). No Stripe, no PostGIS, no storage buckets currently — add only when a real need earns it.
- **Layout generation runs client-side** — must be fast enough to regenerate live as inputs change, not a server round-trip per edit.
- Coordinates: **British National Grid (EPSG:27700) metres**, not lat/lng — a UK site boundary should never need equirectangular reprojection or suffer latitude distortion; BNG is already a flat metric plane.

## Operating rules
- First principles. Learn from TestFit, but strip each problem to physical, legal and economic truths and rebuild from there.
- Simplest tool that works. A new dependency needs a one-line justification, every time.
- Best part is no part, best step is no step. Challenge every screen and every click before building it.
- Visual style: neutral base, a few purposeful accents, colour carries meaning (e.g. compliance shown as colour — green/amber/red — never as text alone). Clean, restrained, futuristic.
- Default view dead simple. Assumptions and overrides are one click away, never in the way.
- No destructive DB operations (drops, resets, truncates, migration rewrites) without explicit sign-off. Schema changes go through new migrations only, additive by default.

## UK hard constraints the engine must encode (no shortcuts)
- **NDSS** (Nationally Described Space Standards) minimum GIA per house type.
- **21m back-to-back** distance and **10m garden depth** — editable defaults, not hardcoded.
- **Parking ratio** — editable.
- **Road width, turning head, fire/refuse access** — basic Manual-for-Streets-level checks.
- **Boundary offsets and no-build zones** — a layout must respect them, not just the outer boundary.
- Live outputs on every input change: unit count, mix, net/gross dph, total GIA, rough GDV (£/sq ft input), build cost (£/sq ft input), residual land value.
- Compliance is shown as colour, not paragraphs of text.
