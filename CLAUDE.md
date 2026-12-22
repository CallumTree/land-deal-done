# Plot Line (working name) — UK generative site-planning & feasibility

## Mission
The UK's answer to TestFit. Drop in a site boundary, get compliant, buildable housing layouts with live yield, cost and viability numbers. UK first, housing first. TestFit is US-only and enterprise-priced — the wedge is being the affordable alternative that works for a solo first-time developer and a volume architect/consultant/housebuilder alike.

## Stage
Pre-product. **Goal: fit as many compliant homes as possible on small single-road sites (up to 3 ha).**

- **Real schemes are benchmarks, not pass/fail gates.** Each is one valid answer out of many.
  - At or above the real count with 0 checker failures = pass. If far above, audit it.
  - Below the real count = investigate. Either the engine is missing something, or the real site has something we don't model.
- **The independent checker and fuzz tests define "correct".** They must stay at 0 failures.
- 3 ha is the only cut-off. Above it, layouts are "indicative".
- `claude/network-generator-topology` failed its kill test. No topology or road-generator work unless Callum asks for it.
- **Next engine item: a diagnosis of Sageston (11 vs 12).** Fern Rise is audited: the old 14 was a wrong boundary plus silently swapped terraces; like for like the engine builds 7 of the real 9. The turning-head fix on the existing double ribbon is already merged (`605317c`, 8 → 10). Any further fix needs a before/after scorecard.
- **Next product priority: feedback from real users on the live app.**

Riskiest assumption — we can auto-generate a credible, buildable housing layout on small single-road UK sites up to 3 ha, fast enough to feel live as inputs change. Everything else (full persistence, auth flows, monetization, data ingestion) is deliberately deferred until Fern Rise is audited, Sageston's shortfall is explained, and 3 real users have tried the live app.

A prior build of this product existed under a different design (Vite + React, WGS84 lng/lat local-plane geometry, a 12-type house catalogue, SaaS dashboard/pricing/subscription scaffolding). That app code has been reset — preserved at the `pre-reset` branch/tag, not deleted history — so a fresh frontend and layout engine could be built without the old architecture dictating the new one. The Supabase backend (auth, Postgres) is retained.

## Scorecard
Run on 2026-12-22, after house shapes were measured from approved plans and roads got 2 m pavements. 0 checker failures on every fixture. Re-run `npm run test:scorecard` and `npm run test:fixtures` (the only one that lists Gibbas Way) before relying on these numbers.

| Scheme | Site | Real | Engine | Status | Reading |
|---|---|---|---|---|---|
| Fern Rise | 0.51 ha | 9 | 7 | Approved. Informed | Below: audited, straight road only |
| Pond Bridge | 4.55 ha | 123 | 88 | Approved | Below: investigate (indicative, over 3 ha) |
| Gibbas Way | 2.70 ha | 50 | 49 | Proposed, not approved. Informed | One below: investigate |
| Sageston | 0.65 ha | 12 | 11 | Proposed, not approved. Informed | Below: investigate |
| Slade Lane | 4.24 ha | 105 | 42 | Approved. Informed | Below: investigate (indicative, over 3 ha) |
| Meads | 2.93 ha | 59 | 62 | Approved | Non-comparable (scheme includes flats) |

- Informed = already used to guide fixes or set a parameter, so not a hold-out. Fern Rise's floor plans set the 25% market-size uplift.
- Real counts are houses and bungalows only: Slade Lane leaves out 10 flats, Meads leaves out 30.
- Keeston Hill is also non-comparable, and is not a fixture.
- We have 0 clean hold-outs.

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
- First principles. Don't copy TestFit — strip each problem to physical, legal and economic truths and rebuild from there.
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
- House types for the first pass: 2-bed terrace, 3-bed semi, 4-bed detached (expand later; don't start from the old 12-type catalogue's names/assumptions).
- Live outputs on every input change: unit count, mix, net/gross dph, total GIA, rough GDV (£/sq ft input), build cost (£/sq ft input), residual land value.
- Compliance is shown as colour, not paragraphs of text.
