# Arnor — UK site design and feasibility for housing

Formerly Plot Line.

## What it does
Pick a piece of UK land. Arnor designs the roads, plots and homes by itself, checks them against the rules, costs that exact layout and says what the land is worth. Then the user can drag any of it and everything updates.

**The edge is the design engine.** Others already do land maps and lender comparison; a chatbot can do the sums. What we own is a checked layout with costs measured off it.

**The sell (Callum, 29 Dec 2026):** "we access as much data and pain points as possible and mitigate them into designs... to actually get houses built and hurdle the bureaucracy". Everything councils, the government and surveyors publish about a piece of land, turned into a layout that already deals with it.

The flow: **land → design → snags → costs → lender pack.** See "The flow" below.

## Settled with Callum, 22 to 26 Dec 2026
- **The name is Arnor (Callum, 26 Dec 2026).** It was a codename until a trademark solicitor cleared it. He's keeping it, knowing it's a place in Tolkien's books: "if they message I'll see it as an honour and then have discussions". So it no longer holds up launch.
  - **Parked (27 Dec):** "let's just forget about the name for now, there's more important stuff". Arnor stays as the working name. Dain is in reserve.
  - Still to check: the UK trademark register, for software and property. It wouldn't let us search it. And there's already an **Arnor Ltd** (16297278, London, software, since March 2025), so our company needs a different registered name. Look at both before paying for a domain, a logo or adverts.
- **The user never has to draw a road.** The engine designs; dragging is optional.
- **Show the likely scheme first (23 Dec):** the one most likely to get planning that is also viable. The most homes that fit is one tap away, never the headline. Why: on Beaconing Fields the most that fit was 38% over what was approved, and it wasn't the scheme worth most either.
  - *Viable* is the council's own test (`Metrics.viable`): the target profit is met **and** what's left for the land is enough for the owner to sell.
  - *Likely to get planning* has to come from what has actually been approved and built nearby, not from our opinion. That evidence isn't in the app yet.
- UK-wide from the start. Pembrokeshire is where we test, not the product.
- Houses only. Commercial and industrial come later and need their own layout engine.
- One project at two depths: a quick check before buying, a full pack before borrowing.
- Launch without lending. Our cut is always disclosed and never changes a figure or the order of lenders.
- **The look (26 Dec): dark, with light one tap away.** It was light with a dark option until Callum asked for a front page like SpaceX's ("clean and sleek") and for the app to be consistent with it. The two now read as one product. Desktop first, and the phone works well. See "The look" below.
- **Must be in before launch (24 Dec):** accounts and saved projects, the PDF report, a public front page, taking payments.
- **New work goes on a private link first (24 Dec).** The live app stays as it is until Callum says. The pages ask search engines to stay out until then.
- **What's free (24 Dec):** one saved site, with the full design and costs. **About £99 a month** for as many sites as you like and the report. The number of sites is limited in the database, not just on screen. The report stays open to everyone until payments exist.
- **The design tool comes first (Callum, 24 Dec):** it has to be smooth and the figures close to right, because it's what people will pay for. Accounts, the database and payments are parked until it is. They are built and tested but switched off: the database is still empty, and no key is set on Vercel.
- Parked: flats, commercial, planner accounts, lender integration, for-sale listings.

- **The site drawing has to be the best there is (Callum, 26 Dec):** he liked how Airship Site Designer's layouts look and wants ours far more detailed and more premium. Same idea, our own style. See "The drawing" below.

- **Planner-ready, in four stages (Callum, 26 Dec):** what could stop it, real ground levels, land value as a range, the planner's pack. Why: "the more we can do for the planner, the quicker the process will be". Refusals and delays in the real papers were nitrogen, pipes and missing information, never the layout. All four are built. See "What could stop it" and what follows.

- **Costs is titles and figures (Callum, 26 Dec):** the main sums at first glance and the detail somewhere else. Why, in his words: "if we need to explain something it's probably not the right title". The detail is the full appraisal. See "The money".

- **Where the site is decides every figure (Callum, 27 Dec):** "there's no point in having Pembrokeshire prices if they're looking in Lancashire". The council's own first, then its region's, then the country's. Never another council's. See "Local figures".

- **Smart animations that nobody else has (Callum, 28 Dec):** "see what really suits this sort of product, work on smart animations try be unique". So movement answers a question the user has asked, on the drawing itself. See "The drawing answers back".

- **Roads join up, and turning bays stay small (Callum, 28 Dec):** "to combat dead ends let's look at through roads from main roads", and of turning bays, "we have a tiny one on our street and the lorry does just fine". So the engine loops roads round and runs them through to a second way in where a real road allows. See "Roads that join up".
- **Planning has a tab of its own (Callum, 29 Dec):** the bin lorry and the animations stay ("they're actually really good and add a really sleek dimension"), but away from the design. His split: "1st being the thing that every authority looks over, then 2nd being the more secondary things like bin lorry routes". Why: "each authority will be different... you're not gonna be so hot on bat surveys in central Birmingham as you might be in rural Haverfordwest". Councils split it the same way: a national list, then each one's own. See "Planning".
  - **Nitrogen isn't front and centre (Callum, 29 Dec):** the design comes first and what snags it comes after. So it's a job to sort under Planning, never the line beside the headline figures. It stays top of the list there: in June 2026 it was holding up 102 schemes in Pembrokeshire. Same for phosphorus.
  - The day before, the lorry had come off the design screen: "is that really the developer's job to be thinking about". That still holds for the Design tab. Councils do ask for it: the highways officer wanted lorry drawings on Gibbas Way, and a scheme in Johnston needed a whole extra application for a turning head (24/0052/PA). It holds schemes up. We've found none it killed.

- **The flow is five steps and ends at the lender pack (Callum, 31 Dec 2026):** "Workflow simplified 5 steps from creation to lender pack that's it". One tab each, nothing outside them: **Land, Design, Snags, Costs, Lender pack.** His test for everything on them: "if it doesn't create a function directly linked to an outcome it's deleted". The outcomes are homes that will get planning, a land value that's right, and a lender saying yes. This replaces the five steps of 29 Dec. Applying to the council is banked (below).
  - **Step 1, Land: locked and built (Callum, 2 Jan 2027).** How it works is under "Finding land".
    - It's a map, a search box and "Draw it myself". No examples and no key to the dots: "Hate them add slop and visual clutter and no real value". Map credits stay folded away, because the licences need them.
    - Far out, every piece of land is a blue dot. Zoom in and land a council has set aside gets **a red lit outline with a ghost village inside it**, like the front page: "a little different UI style". So the ghost says what the key used to: the council wants homes here.
    - The ghost is a layout our engine really made, worked out beforehand, never decoration. It shows the council's number and says so, "Allocated 30". **Never ours:** on a field at Blakeney the council wants 30 and we drew 84.
    - Tap it and it lights up, the others fade, and the card offers "Design this land".
    - **Set-aside land that's already built gets a green outline with its real buildings,** and isn't offered. Keep it dimmer than land somebody can still go after, because green says "go" to most people. Found 31 Dec: all four pieces in Halton, near Lancaster, have buildings on them and the app still offers them.
    - Buildings on the land don't prove it was built out: town sites often have old ones. The free Sentinel pictures (10 m a pixel) can show when a field became a building site. Nobody sees them.
    - **Allocated against built is evidence of what gets through** (Callum's idea). Two limits: not built doesn't mean refused, and the map counts buildings, not homes.
    - Pembrokeshire stays as dots until the council says we can use its outlines. They're on its public map, but with no licence.
    - This is the one place red and green don't mean not met and met.
  - **Step 2, Design: locked and built (Callum, 2 Jan 2027: "Yup lets go build").** Three things to settle and nothing else: how many, which homes, and where the roads go.
    - **How many:** "Allocated 30", "Best value", "Most homes". It opens on the council's number where there is one, because the council has already said yes to that many.
    - **Which homes:** "Built locally" or "My own". Garages are part of picking your own.
    - **Roads:** all on the map.
    - Cut: homes per hectare and its bar, road length, ways in, dead ends, the schedule of homes (it's in the report), ground figures, "Design it again", "Council's mix", "Homes can face the road outside", the small pictures of each design, and the "Through road", "One way in" and "Most green" choices. **The road switch is the one to put back if people miss it:** some councils won't have homes facing a main road.
    - Plan and 3D only. The levels are still on the council's drawing.
    - Kept: what could cost somebody money ("Expect to lose some in planning", "The council must agree the second way in").
  - **Agreed cuts to the other steps (31 Dec), not built yet:** one Costs screen, where tapping a line shows what's in it. Snags is one list of what to sort, who to ring and roughly how much.
  - **The lender pack** gets what's been ruled out ("not in a flood zone"), because a lender wants it and a developer doesn't. The money goes on page one. Also how much is being borrowed, for how long and how it's paid back: our suggestion, Callum hasn't said no.
  - Still open: the council's planning pack, the CAD file and the bin lorry.
  - **For-sale land comes after launch:** there's no free feed, so it needs a partner.
- **Roads always meet, and making your own is easy (Callum, 29 Dec).** He opened a link on his phone to 74 homes on two roads that didn't join: "awful design plan two roads non connected could create my own road if could easily connect them". So no design with two ways in and no way between them is ever shown, not even the first guess, unless the land is in two halves and no road could get across. And the app finishes what somebody starts. See "Roads somebody has drawn".
- **No waffle (Callum, 30 Dec):** "a full scale ruthless waffle eradication audit there's just so much nonsense to read through, if it's no achieving anything delete especially if it information that'll pop up down the line". See "Words on screen".
- **Satellite photos to look at can wait (Callum, 30 Dec):** "probably not essential for launch more missions creep". What we found out is under "The map under it".
- **Banked, and worth working towards (Callum, 29 Dec): filling in the council's form, and sending applications in Wales ourselves.** The official form only: England's law allows no other, and Wales wants its own "or a form substantially to the like effect". "If we can eliminate pain points and be the reason planning and houses now get built would be massive for me personally." The door is open: Wales's own manual (September 2026, 7.2) says other companies may offer the service besides the Planning Portal. But Planda, which does it in England, said it would start in Wales on 12 October 2026, and its own pages disagree on whether it has. So check that first, and go through them if it's quicker. What nobody else has is the design and the evidence that go in with the form.

- **Open source worth knowing (looked 29 Dec):** [Plot](https://github.com/RobertWalterJ/plot), a street and plot designer for Toronto. Apache 2.0, so its code and ideas can be used with credit. Its best idea for us is laying streets from the edges in. The other site planners we found had no licence, or were for games.

New ideas go on the parked list. This section changes only when Callum agrees and the reason is written down.

## The look
A planning drawing lit up at night: black, hairlines, one white button for the main thing to do. The red line round the site, the ruled title block and the National Grid ticks come from UK planning drawings. Tokens are in `src/app/globals.css`, map colours in `src/map/palette.ts`. The report is always light: it's a sheet of paper.
- **Blue is only for things you can press or drag.** A blue figure in a row means tap it to see it on the plan; with no figure the word is "Show". Green, amber and red only mean met, check and not met, always with a shape as well as a colour. One tick, in the headline line: a row only gets a mark when it needs checking or isn't met, and screen readers still hear "Met" (`quiet` on `VerdictMark`).
- **An icon only where there's no room for a word (Callum, 31 Dec):** zoom, fit to screen, close, undo, redo, search, less and more, and the arrow that opens a row. Never one beside words that already say it.
- In the dark look, 3D is the same evening as the front page: lit windows and street lamps (`buildScene.ts`). For show: the layout places neither.
- Homes are coloured like roof tiles, light to dark by size. Bungalows are slate.
- One typeface: Mona Sans, with its wide cut for headlines and headline figures. Never its fixed-width digits (`tabular-nums`): they have a slashed nought and look typed. No capitals for labels, no arrows on buttons, no floating rounded cards.
- Mid-drag the figures may be rough but never misleading: a first guess that will move a lot isn't shown as a number.
- Five tabs: Land, Design, Planning, Costs, Report (the last three become Snags, Costs and Lender pack when they're built). The homes, the land value and the rules stay in the same corner whichever is open. On a phone the sheet is never taller than what's in it.
- Plain words on every screen: no planning or finance jargon without saying what it means.
- **Panel beside the map or sheet over it** is one rule in two places: `beside:`, `below:` and `short:` (a phone on its side) in `globals.css`, and the same in `src/ui/beside.ts` for code. Change both together, and never use `innerWidth`: somebody with large text set in their browser gets a different answer from the styles. Text at twice the size has to wrap, not be cut: `test:screens` checks.
- `src/workspace/useSite.ts` holds the site and every change to it. Panels only show it. Prices reprice the layout on screen; they never design it again.
- `npm run build && npm run test:screens` drives the real app in Chrome, printed pages included. Run it after any change to a screen.

## Words on screen
At phone size on Fern Rise with three things found on the land, 2 Jan 2027: finding land is 5 words, Land 38, Design 11, Planning 105, Costs 41 and Report 27. Before the first audit, on 30 Dec, those six came to 738 on a real site.
- **A line stays only if it's a figure, a control, or something to act on right there.** What turns up later in the flow goes from the earlier screen. **No sentence under a heading, the front page and the report included (Callum, 31 Dec):** if a heading needs one, change the heading.
- Said once. The headline has the count, so Design doesn't repeat it. Credits the licences ask for are folded under "Map credits".
- **Never cut to save words:** a warning that stops somebody losing money, or "couldn't check". Make them shorter instead.
- Our own checks that a layout hangs together (`isWorthSaying`) are only mentioned when one fails. No council asks for them.
- What goes in with every application is a title, who does it and a price on screen. The planning pack adds a note only where there's something to act on.
- **The tests hold the limits:** the most words each tab gets on a phone (`test:screens`) and the most anything found on the land gets (`test:site-checks`). To put something in, take something out. Never raise a limit to make room.

## Movement
Agreed with Callum 26 Dec, and cut back on 31 Dec: "things just change". Two big moments, and nothing else moves for show: no fades on hover, no arrows spinning, no words sliding or pulsing, no figures counting up, and the phone's sheet jumps to its new height. Everything after that moves only because somebody asked it something. The front page pictures still fade into each other, and the map still glides when it's sent somewhere, so nobody loses their place.
- **The first design for a piece of land draws itself:** roads out from the entrance, homes landing as they pass, 1.1 seconds (`drawing/arrival.ts`). Once, never on a drag or a better design turning up. Until it's ready the first idea is a faint pencil sketch. The last frame has to be exactly what the map shows from then on: `npm run test:drawing` checks it.
- **3D starts as the plan you were looking at,** same place and same size, then tilts back while the homes grow and the lights come on, outwards from the entrance (`scene3d/rise.ts`: one clock on the graphics card, nothing rebuilt). It's quicker the second time. The plan stays underneath, so going back is instant.
- Homes and land value change to the new figure at once.
- **A better design just replaces the last one.** Nothing lands or slides between them.
- **What a change was worth** stays beside the headline figures for 7 seconds, "+£84k" (`useChange.ts`). Only for what the user did, never for a better design turning up. No green or red: fewer homes can be the better scheme.
- Anything the user does ends it there and then. Nothing makes them wait. A device set to less movement gets the result straight away.
- To look at it, stop the page's clock (`performance.now`) and step it. Don't judge it at full speed on a machine with no graphics card.

### The drawing answers back
Why: Heer and Robertson (2007) found movement helps people follow a change when it takes about a second, keeps still things still and stops. And TestFit, Airship and Forma all explain a figure with another table or panel. Ours points at the site.
- **Tap a cost and the site goes dark except for what it pays for** (`src/map/proof.ts`): each home with its price or its size, or the roads counting up in metres. It sweeps out from the entrance and stops. Only costs measured off the drawing can be tapped. Fees, finance and profit aren't on it.
- **Tap a rule and a tape measure goes across the tightest spot,** the map going in close and back again. The rules on screen now say their number: titles and figures, like Costs. `src/lib/measure.ts` does the measuring for the screen, the plan and the pack, so they can't disagree.
- **What's on the land moves the way it does in life** (`src/map/landShow.ts`): water comes up from the lowest ground to the edge of the flood zone, bats follow the real hedges, ripples go out from the ponds, the view opens out from a car at the way in. It shows where things are, not what will happen: nobody has counted any bats.
- One at a time. Any change, another tab, a tap on the map or Escape puts it away. A better design waits until it's put away (`holdStill`).
- `answerLayer.ts` is its own canvas over the map, on for as long as something is asked. It stops painting when it stops moving.

### The bin lorry
Under "Depends on the site" on the Planning tab, and never on the Design tab. `src/map/lorryShow.ts` draws its round, quick on the straights and slow in the turns, 15 seconds at most. `src/lib/lorry` works it out, and is also used by the planner's pack and by the test that sizes the turning bays.
- `drive.ts` steers for a spot a little way ahead along the roads, and searches every tight corner and turning place. The wheels never leave the tarmac and the body goes 0.5 m over the pavement at most. It works in its own worker, 0.1 to 2 seconds.
- The lorry is the one on councils' own drawings (sizes and sources in `lorry.ts`). Three moves is met, more is amber, can't turn is red.
- `npm run test:lorry` checks every spot it stands in against the finished roads and homes, with none of the code that chose it.
- It found that a road ending in a short side road isn't somewhere to turn (28 Dec): it's a bend, and the lorry got stuck.

## Finding land
Step 1 of the flow: a map, a search box and "Draw it myself". It opens on England and Wales with every piece of land there is to choose from as a blue dot. Closer in, land set aside is a red lit outline with a village in it. Tap one and it lights up, and one button turns it into a site.
- **Four kinds** (`src/lib/find/land.ts`, drawn by `src/map/findLayer.ts`, tapped through `useFind.ts`):
  - **Set aside by a council:** 2,874 pieces from 21 plans. London's boroughs are most of it, and London's map doesn't say what each is for, so the app says that.
  - **Listed by a council that hasn't released the edges:** Pembrokeshire's 55 sites, 2,473 homes by 2033 (`scripts/land/pembrokeshire.json`). Each is a pin with its homes, size, how far along it is and whether it's publicly owned.
  - **England's brownfield registers:** 8,507 sites with no permission yet. The ones with permission are left out: most have been built. A register gives a spot and not an outline, so the edge comes from the Land Registry.
  - **Anything else:** the edge of the registered title under the tap (`/api/titles`). Our own copy in Wales, Planning Data in England.
- **The village is our engine's own design for the council's number of homes,** worked out beforehand and never decoration (`scripts/ghosts.mts`, drawn by `src/map/litLand.ts`, files in `public/ghosts`). It comes in off a real road. The label is the council's number, never ours. What gets looked up once somebody takes the land (flooding, slopes) isn't in it, so their design can differ.
  - Where the plan gives no number the village has what homes there usually come to, and no label. Over 12 ha there's only the outline. London's map doesn't say what its land is for, so London gets outlines and no villages.
  - A plan that isn't adopted hasn't allocated anything yet, so it's a dashed line and "Draft plan".
- **Land that's already built is green, with its real buildings, and isn't offered** (`scripts/land-seen.py`). 168 of the 901 pieces outside London on 2 January 2027. It goes by how many house-sized buildings stand there and how far they spread, from Ordnance Survey's open map. Checked by eye on 24: all 18 it called built were estates, and it missed one big one, since put right. It can miss flats and anything finished since the map came out.
  - It counts buildings, not homes, and doesn't know when they were built. So the card says "Homes already stand here", and nothing more.
  - **This is the one place red and green don't mean not met and met.**
- **Nobody publishes one map of what's set aside.** `scripts/land/plans.json` lists each council that gives out its outlines. **Only ones whose licence says it's open go in.** Many more are on public map servers with no licence on them: ask those councils, don't take them. The app says no blue doesn't mean none.
  - **Pembrokeshire County's outlines aren't in it, but its sites are (Callum, 30 Dec 2026: "how accurate is the overall of you missed Pembs which we have the most data for?").** Its map has no open licence, so we took the facts written in its plan papers (October 2026 update) and placed each pin ourselves from the words and Ordnance Survey's open names. **Never trace its outlines.** We've drafted an email asking for them.
  - The plan is still a draft and the notes go stale: read the council's next update and change the file. The pins were checked by hand against the council's site plans, so they're the right field, but a pin says nothing about the edge.
  - Left out: Eryri (its terms need reading) and the Yorkshire Dales (a new plan replaced it in June 2026). Sheffield's is a draft and drawn dashed.
- **A title over 20 ha isn't offered whole:** it's a farm. Its edge stays on the map, and a point drawn near it lands on it.
- Holes in a title become land to keep off. `asSite` takes corners out until there are 90 or fewer.
- **The council's number of homes is shown beside ours** where it's known, on land that's all of what was set aside. Tested blind on 150 pieces: our count is 22% out, no better than 30 homes a hectare (`test-sites/COUNCIL-NUMBERS-TEST.md`). So never present our count as what a council will accept.
- 110 real outlines went through the design and the checker with no failures.
- **Where we don't have a council's plan the card says so** (`whosePlan`). We have 51 of 318, London's 33 included. The panel used to say that too: cut, because the card says it about the land you tapped. A national park has its own plan, whichever council it's in. Greater Manchester's is its biggest sites only, so it doesn't count.
- Then `scripts/land-seen.py` and `scripts/ghosts.mts`, in that order, every time the land files change and when Ordnance Survey's open map comes out (April and October). About half an hour, mostly the villages.
- To refresh: `scripts/land-to-find.py`, or `scripts/land-to-find.py lists` after changing a council's list, which downloads nothing. `npm run test:find` checks the files.

## Our own copies of maps
`data/`, read by `src/lib/ourCopy/server.ts`: 10 km squares, one small file each, sent out with the pages that use them (`next.config.ts`).
- **England's planning maps** (16 of them, 57 MB): the service was down twice on 29 Dec 2026. Against the live one on 45 pieces of land: 54 answers of 55 the same, and the other was one listed building on the line. Milliseconds instead of about twenty questions. England's designs now keep off ancient woodland, monuments and protected wildlife, as Wales's already did.
- **Wales's registered titles** (1.6 million, 79 MB): nobody lets you ask for them, so the monthly files are cut up.
- **A square we don't hold is "couldn't check", never clear.** The Planning tab and the pack say the date of England's copy.
- **They go stale.** Run both scripts again before launch and every month after, tree orders most of all. Not automatic yet.
- Still asked for live: England's registered titles (23 million), flood maps, drinking water zones, radon and everything in Wales but titles.
- **Positions:** proj4 alone puts longitude and latitude about 2 m out on the National Grid, 3.6 m at worst. `src/lib/grid` puts that right to a few centimetres. Always go through it on the server.

## The map under it
Callum, 30 Dec 2026: "want something more modern like a actual Google maps style or satellite offering". `src/map/baseMap/`: `look.ts` is the colours (dark and light), `draw.ts` how each thing is drawn, `layers.ts` the layers.
- **It's Ordnance Survey's map sent as shapes** (OS NGD API – Tiles), so the look is ours, it's sharp at any zoom, and it's already in National Grid metres. The old picture tiles sat about 2 to 3 m out against the red line, by our own sums (2.6 m at Llangwm). OS is retiring those too. It expects its older vector service to go in autumn 2028.
- **It stays quieter than anything drawn on top.** Streets have names, houses have numbers close in, and farms only show when there's room.
- **Two layers.** OS's open map is always there and free. Closer than 0.6 m a pixel the detailed one lies over it: every kerb, garden and hedge. That one is paid for, 3.31p for four squares, with the first £1,000 a month free. A site on a phone takes about six squares, and 3D up to nine more, so 8,000 to 20,000 sites a month before it costs anything. After that it's 5p to 12p each.
- **Only the open map goes on paper.** OS doesn't allow anything from its premium APIs in a PDF or print made for somebody else. `useBaseMap` never asks for it, and a test checks.
- The squares come through `/api/map`, so that part of the key isn't in the page. Roads and nature go the same way. **Before launch take the key out of the page altogether:** rename `NEXT_PUBLIC_OS_API_KEY` on Vercel, because nothing in the browser needs it now.
- The open map goes by OS's codes. The detailed one goes by OS's own descriptions, because its codes move when OS adds something.
- Hedges, wooded strips and the edges of tree canopies are in it as lines. Useful for keeping them.
- **OS says its logo has to be on the map**, as well as the credit line (docs.os.uk, "OS API branding"). Not done: do it before launch.
- **Satellite isn't in yet: it needs a supplier.** What we found on 30 Dec 2026:
  - **Google: no.** Its terms ban tracing over its photos, and a maker of map software passes on a rule against using them with or near anybody else's map. Everything we do is on OS's.
  - **Mapbox and Esri: to look at, not to draw on.** Both are cheap and allow a paid app, but neither lets shapes drawn off their photos be used commercially. So the red line would only be drawn on the map, never on the photo.
  - **Getmapping and Bluesky: the best for Britain,** 12.5 cm photos no older than about three years. Price on request. Ask for drawing boundaries over it, a public paid app and PDFs, in writing.

## The drawing
`src/map/drawing/` draws a site once, for everything: the map, the outline, the report, the front page and 3D.
- `siteDrawing.ts` puts it together from `homes.ts` (one plot: roof, drive, cars, garden), `land.ts` (roads, green, trees) and `roof.ts`. `styles.ts` paints it in colour, dark, or black and white. `paint.ts` puts it on a canvas or into SVG. `scene3d/buildScene.ts` stands the same furnishings up.
- **It never says anything the layout doesn't.** Plots, houses, garages, roads, greens and the number of parking spaces are the engine's. Trees, cars, sheds, planting, panels, roof shapes and rounded kerbs are dressing, and the report says so. No tree on a plot, a road or land kept clear. `npm run test:drawing` checks it.
- Everything random is fixed by the plot or the place (`chance`), so nothing flickers when a layout is drawn again.
- What's too small to see isn't drawn (`upTo` in `shapes.ts`). While something is being dragged the plot numbers and finest detail wait, and unchanged plots are reused.
- Never use `closePath` on a big path: Chrome is very slow at it. It was the slowest single step of a drag.
- The map layer sits in a box of its own (`planLayer.ts`). A bare canvas gets drawn on by OpenLayers' next layer, and the red line lands in the wrong place.
- 3D shows the Ordnance Survey map too, so its credit line stays on screen there. The map fades out before its edge, and roads can't be picked up in 3D.

## The front page
`src/app/page.tsx`. One full-screen picture, one line and one button at a time. Always dark, whatever the app is set to.
- **Every picture is a site Arnor really designed, never a photo or a stock image.** No licences to pay, nothing pretended, and nobody else can use the same pictures. The page says they aren't photos.
- They're all the one made-up field in `src/front/plan.json`, from the same spots: the field, its design in lines of light, then the homes. `Stage.tsx` turns one into the next.
- To make them again after the engine or the example changes: `npx tsx scripts/front-page-plan.ts`, then `scripts/pictures/export.ts`, `render.py` (Blender, `pip install bpy`, about 4 minutes a picture) and `finish.py`. The countryside, the hour and the lamps are made up. The roads, plots, homes, parked cars and trees are the layout's.
- The picture that shows when a link is shared, and the tab and home screen icons, come from `scripts/pictures/share.mts`.
- Each picture comes in two shapes, wide and tall. The site sits above the middle, because the words go below it.
- Figures on the page come from `plan.json` or a run of `scripts/own-mix.ts`. Keep what it can't do on the page.
- The button opens the design tool. With accounts on, the top right says "Sign up or sign in".

## Accounts and saved sites
- Supabase project `arnor` (`dzayjvflngzfnvujtvtb`, London). The two older projects aren't used.
- **Sign-in is by email only:** a link, or a code to type. No passwords.
- A saved site is the same text as a share link, so there is one format to keep reading (`src/lib/siteState.ts`). Never change what an old version means.
- The first save is a button. After that every change saves itself (`src/workspace/useSaving.ts`). A change made on another device is noticed, never written over without asking.
- This browser keeps the last unsaved site and the last saved one apart (`src/account/thisBrowser.ts`), so opening one never loses the other.
- With the two `NEXT_PUBLIC_SUPABASE_` settings empty, accounts are off and nothing on screen mentions them.
- `npm run test:database` builds the database from the migrations and checks who can see and change what. Run it after touching `supabase/`.
- Next keeps the last page alive but hidden. Anything that must start clean on each visit has to say so (see `Workspace`).
- **Before launch:** our own email sender. Supabase's built-in one only reaches our own team, and on the free plan its emails can't be changed to include the code.

## How the engine works
`src/engine/generateLayout.ts` is the way in. Read its header first.
- `designer.ts` tries thousands of complete road patterns, fills each with homes and keeps improving the best. It must never go back to growing one road network step by step: that failed (`claude/network-generator-topology`). Half the time goes on wide, cheap guesses (`estimate.ts` paints squares instead of placing homes), the rest on filling the promising ones roughly. Only what's offered is worked out in full (`finishRoads`).
- **Layouts are scored on homes in the mix less what the roads cost** (as a share of a home). So the first design offered is "Best value"; "Most homes" is offered beside it only when it really differs. The score uses a fixed road cost, so changing a price never redraws a site.
- `userRoads.ts` fills any set of roads with homes. Designed and hand-dragged roads go through exactly the same code.
- `mixPlan.ts` holds the mix: a type can only be built while it is due its share, and homes over their share count for nothing when layouts are compared. Never compare layouts on raw home count: small terraces win and the mix drifts.
- **Bungalows stand together (Callum, 26 Dec):** "you have all your bungalows together, then your semis and maybe some detached in with them". Lost among two-storey homes they're overlooked on every side, and real schemes don't do it: at Meads the whole southern edge is bungalows, beside the neighbours' houses. `userRoads.ts` counts how many the mix comes to, puts them in first as a group, then fills round them. Up to four corners are tried: quiet dead ends, then by the entrance. The checker fails any bungalow with no other near it. It costs no homes: level on the same roads over ten runs.
- `openSpace.ts` leaves enough land open, with one proper green on a street from 10 homes up.
- **Road ideas are checked on the grid they'll be saved on** (2 Jan 2027). They used to be checked before. On one field every early favourite only just fitted, failed once it was moved onto the grid, and a slow phone was left with 9 homes facing the road where 130 fit. It was live, and only happened where there was a second place to come in.
- **Where a road only reaches the land at the end of a long strip,** the first glance at each way in found nothing and the app settled for 3 homes on a field that takes 80. It now looks harder when next to nothing fits. If nothing does from any real road, it designs from the nearest point to one and says how far short it is, because that's a strip of somebody else's land to buy.
- **It can aim for a number of homes** (`aim`, 2 Jan 2027): more than that count for nothing, so it finds the least road that gets there. Plots left over go to the green. Where fewer fit, as many as do. Once the roads are somebody's own the same number of plots stays spare, so a nudge never adds homes and a longer road does. Tested with a random number on 400 random shapes, 0 checker failures.
- **Homes may face the road that's already there**, and need no new road. Before this, a strip along a road got a road and one home. There's a switch, because some councils won't have it.
  - **Only where a real road runs against the red line (24 Dec).** Callum's own site had four homes with front doors onto a field, because the app took a road for granted along the whole side the entrance is on. `besideRoad.ts` finds the stretches from Ordnance Survey's road shapes (`/api/roads`): kerb within 8m, at least 15m long, and not where the road carries on into the site. Where we can't see the roads, no home faces outwards unless the user says there's one.
  - The same lookup suggests where the way in goes, and warns when it stops short of a road.
  - **It was 5m until 2 Jan 2027,** and two fields in Blakeney with ordinary verges (5.0 and 5.6m) came out as having no road. One of them brought its road in through gardens. Measured on 22 pieces of set-aside land: verges run up to 8m, side gardens start past 9m. **For Snags:** a verge is usually the highway's, not always. Say when there's one to cross, and check the Land Registry for somebody else's title on the strip.
  - We wait 2.5 seconds for the roads. If they come later, a way in guessed without them is looked at again (30 Dec: on a slow start Llangwm's was left 17m short of a road that runs along its edge).
  - **Uses "OS NGD API – Features" on the project the map key belongs to** (X-Plot on osdatahub.os.uk). Callum switched it on 25 Dec 2026. If it's ever refused, the app says it can't see the roads and carries on.
  - Checked on seven real sites (25 Dec), 0 checker failures. Told only the red line, the app puts Fern Rise's entrance within 1m of the one that was built.
- **A dead end needs a turning bay only if it runs more than 20m past its last junction:** a lorry can back up that far and turn in the side road (Manual for Streets 6.7.2). The side road has to be at least 16m long, or the engine draws stubs no lorry could turn in. Some councils only let bin lorries back up 12m: not in the app yet.
- **A short side road only counts as somewhere to back out of if the road it leaves carries on 13m past it,** or another goes off the other way (`turnsWhereItLeaves`). Under 9m and the lorry can't turn there at all. Our own test, in `test:lorry`.
- **Gardens and drives run up to the boundary; houses stand at least 1m inside it.** You own the land up to the line, and a garden fence goes on it.
- Every road needs room for a pavement on one side or the other all the way along.

### Roads that join up
- **Why:** Beaconing Fields was approved with two ways in and a road through, and Slade Lane's turning bays are 13 m stubs. England's national policy asks for streets that join up (NPPF 2026, TR4), and Surrey only takes a cul-de-sac where nothing else works.
- A side road's far end can run into another road (`SideRoad.joins`). It's worked out from that road, so it follows when that road is dragged. Two roads can't each depend on the other (`dependsOn`).
- `designer.ts` starts from rings as well as straight roads and combs, joins up the dead ends of the best designs, and each dead end after the first costs two homes in the score. Our choice. The first is free: a small site is often one short street. `streetsThatStop` counts them back to the last real junction, because the search learnt to dodge the cost with stubs.
- **A second way in** goes where a real road runs along the red line, at least 60 m from the first (Worcestershire's figure), and only counts if you can drive through. The highways officer has to agree it, and the Design tab says so.
- **Turning bays** (`turningBay.ts`) are a stub 12 m from the middle of the road, 12 to 20 m back from its end: the smallest an 11.2 m lorry turns in with three moves. The bay goes far enough back that a home still fits beyond it.
- Two ways in with no way between them isn't a design (`isSplit`): the search never keeps one.
- Where no new road earns its cost, homes face the road outside, and the design with a road is offered beside it as "Most homes".
- Against the day before, on six real sites, three searches each: level to 11% more homes (4% on average), and half the turning bays. Beaconing Fields went from 5 bays to none or one. Narrow sites (Nant y Dderwen, Meads) still need two.

### Roads somebody has drawn
- **A road goes where the finger goes (Callum, 29 Dec):** "can't really move to where I want it for reason seems to get stopped". It used to stop dead 30° off square. Now it curves, and a new one starts from further along its road if a curve isn't enough. Of the places on his site a road could really go, a new one got to 23% and now gets to 88%. The end of one already there went from 52% to 96%.
- **Pull an end near another road and it joins,** and both light up. Near means 40 px, up to 20 m, because a finger doesn't shrink when the map does (`JOIN_PX`). Only a road it's heading for, or a dead end: one it's just passing doesn't grab it. It goes square if that's close, and a road that would meet too sharply curves to do it (`dragRoad.ts`). The main road can't run into another, so there the other is made to run into it, in two pieces if it's met part way along (`mainOnto`).
- **"Add a road"** is on the map on a phone: drag from one road to another, or into empty land.
- **"Finish it for me"** keeps every road where it was put and designs the rest: joins the loose ends and adds roads where homes pay for them. It's the same search, told what to `keep`, for three seconds. One undo takes it back. On a plain field, one short road went from 26 homes to 87.
- Resting a thumb on a road isn't a drag: it has to move 6 px. An accidental nudge used to fix the roads and stop the search.

### On screen
- **How a design is found** (`src/lib/search.ts`): up to four workers look side by side, three times each and longer each time, then polish the best that any of them found. What's best so far is shown after each look with a quick fill (a home or two short, a tenth of a second). Only the few worth offering are worked out in full, at the end.
  - Before 29 Dec each worker also worked its own finalists out in full, which took more than half the time. Slowed down six times in a phone browser, his Milford Haven site ended on 92 and 62 homes. Now it ends on 119 to 125. At full speed it's level with before, and the first design comes a few seconds sooner.
  - **Each look starts again from nothing.** Carrying on from the best so far gets stuck on it: look for look, starting afresh was up to a fifth better.
  - New workers practise on a plain field until they're needed (`worker-entry.ts`): browsers run new code slowly, and a cold first half second finds a third as much. Calling a look off doesn't end its worker, for the same reason.
  - **A sketch is never built on** (`isRough` on what's shown). The maps often answer during the first look, and the app used to keep the sketch's roads and show them with figures: 41 homes on one road, where 113 fit. That's probably how he got 74.
  - While it's still looking, the line under the figures says so. A verdict on a design about to be beaten is only alarming.
  - `npm run test:search` runs the same search in Node, fast and slow, and checks everything it would have shown. It counts looks, not time, so the answer is the same on any machine.
- On a phone the panel starts down, so the drawing is the first thing seen.
- **Dragging never searches.** The roads keep their shape and follow the land or the entrance (`followRoads.ts`), and only the newest position is worked out. Letting go fills the same roads properly at once, then looks for better. `npm run test:follow` checks every frame is legal and that going back brings back the same design.
- **A dragged road never breaks** (`dragRoad.ts`). It follows the finger until a rule stops it, slides along whatever is in the way, and says why it won't go further. It checks roads in the engine's own frame (`geo.siteFrame`): worked out any other way, a road that just fits on screen can just fail in the engine. It goes square when it's nearly square, side roads shorten to make room, and pulling a road longer or shorter leaves the roads off it where they are. A side road is only added where one fits. `npm run test:hand-roads` drags roads about on random sites and checks every stop.
- `npm run report:speed` times the engine and fingerprints each layout, to prove a speed-up changed nothing. Time it bundled, not through `tsx`, which is several times slower.

### Local figures
`packAt` (`siteEngineInputs.ts`) turns a place into a council code, and `resolveJurisdiction` turns that into a pack. Pembrokeshire has its own (`pembrokeshire.ts`). Every other council's is built by `anywhere.ts`. `npm run test:places` goes through all 317 and fails if a Pembrokeshire figure turns up in one.
- **Homes built:** what each council gained on estates from 2014 to 2024, by type (`localHomes.ts`, from `scripts/local-homes.py`). 22 councils built too few and use their region's. England also has the homes per hectare the government counts on.
- **Building cost:** one cost for the country moved by what building trades are paid in each region (`regionCosts.ts`). Four councils' own studies agree with it to within about 3%, but it was set from them. **The blind one passed:** Charnwood, 1% and 2% out (`test-sites/BUILD-COST-TEST.md`).
  - **Cost falls smoothly as schemes get bigger** (`buildCost.ts`). Studies step down at 50 homes, and used like that the 50th home in Preston put £930,000 on the land. Pembrokeshire's own table is used as it is.
- **The published regional cost factors belong to BCIS,** even where the Valuation Office prints them. Never put them in the app or work them back out of the government's land values.
- **Affordable homes:** `councilAsks.ts`, 33 councils read from 27 to 29 Dec 2026, each with a link. In Lancashire, Burnley sets no share (it's agreed site by site), and the tables for Pendle (DM23) and West Lancashire (RS2) are still to read: their sites wouldn't let us open them. One share everywhere is used straight away. Greenfield or brownfield: greenfield is assumed, the other is a tap away. Where it goes by part of the council, the user taps which and the land value waits. Under 10 homes in England it's none, by national policy. Any other council: the user types it in.
- **A council's own study** (Central Lancashire, Uttlesford and Charnwood so far, and the levy in South Worcestershire) beats everything else: building cost, contributions, levy, fees, profit and what an owner needs. Only with that last one is there a viability verdict.
- **Percentages elsewhere** are the government's own, from its model of land values across England (March 2026).
- **Council contributions elsewhere are a national average,** £9,000 a home, and real ones run from £4,000 to £20,000. The land value range allows for it.
- Home sizes are the same everywhere, measured from Pembrokeshire's certificates. No open figures give size by type for a council.

### The money
- **Two depths, one set of sums.** The Costs tab (`CostsPanel.tsx`) shows about ten titles, the range and four key figures. The full appraisal (`Appraisal.tsx`) is the same titles with every line under them: quantity, rate, total, and **every rate can be changed**. `costs.ts` holds which lines sit under which title.
- **No explaining sentences on the Costs tab.** If a title needs one, change the title. Why each figure could be out is in the report.
- **Every total is its quantity times its rate** (`CostLine`), so anybody can check it with a calculator. A sale price is the average over every m² sold; bungalows and small homes are still dearer within it.
- **Sale prices.** In Pembrokeshire: the council's price per m² for the area the site is in, picked from its community (`priceAreas.ts`), moved from 2024 to today by new-home prices in Wales. In the rest of England and Wales: the middle price of a new detached, semi and terraced house in that council (`salePrices.ts`, 318 councils, from `scripts/sale-prices.py`), turned into £ per m² in `soldPrices.ts`. Against councils' own evidence for all houses that comes out level in Newcastle-under-Lyme, 3% under in Pembrokeshire and 4% under in York. Scotland asks for a price.
- **Never use the latest year alone.** New homes reach the Land Registry months late: Pembrokeshire's last year held 12 detached sales and a £98,000 jump.
- **Costs** are the council's 2024 figures moved to today by the official index of building costs (`today.ts`): up 7.5% for homes, 6.7% for roads. Since 2024 sales are up only 3.1%, so leaving both alone made land look worth more than it is.
- To refresh: download the two Office for National Statistics files named in `sale-prices.py`, run it, then update `today.ts`.

- **Bigger homes sell for less per m²** (`homeSize.ts`): twice the size, about 14% less, from 71 groups of new homes in Pembrokeshire.
- **Where in the council matters too** (`wherePrices.ts`): up or down with what homes sell for in that postcode sector. The national park coast was badly under-priced without it. Tests: `test-sites/SALE-PRICE-TEST.md`.
- **The land value is a range** (`landRange.ts`). Each figure is moved alone to its low and high end, and the ends are added by squares, because they won't all go wrong the same way. Widths come from the sale price test where we have one. Costs says which figure moves it most: usually sale prices, then build cost, then the share of affordable homes.
- Where homes need nitrogen or phosphorus credits, £4,750 a home is allowed (£2,500 to £7,000 in the range). Those are English prices: Wales has none yet.
- BCIS figures can't go in the app on an ordinary subscription.

### Planning
`src/workspace/PlanningPanel.tsx`. Three blocks:
- **Could stop it:** only there when something was found that could. Above both of the others, whichever kind it is, because one of these ends the scheme.
- **Every council checks:** what the layout itself has to meet, each with its number. What goes in with every application is folded away under it, with the council's exact fee (England's from 8 December 2026, Wales's from 1 December 2025 and due to rise on 1 April 2027).
- **What people charge is rough:** published price guides, not quotes. Callum's own jobs would beat them. It comes out of the fees already in Costs, so never add it on.
- **Land Registry** (`siteChecks/titles.ts`): how many registered titles the land is in. Names of owners aren't open: £7 a title. Never in the council's pack.
- **Planning history isn't open anywhere.** Planning Data's set is empty. PlanIt has about 20 million applications but doesn't say if we can use them, so ask. PlanningLens sells it at 30p a look-up.
- **Depends on the site:** what was found here, in three lists with a figure for each at the top of the tab. **To do** is by person, not by problem (`src/lib/pack/jobs.ts`): six problems are usually four calls. Whoever has a survey season to catch comes first, because missing it costs a year. **In the costs** is the appraisal's own lines. **Sorted** is what the design keeps off and what the maps rule out. Then the bin lorry. **The land decides what's on this list, not the council's reputation:** bats come from hedges, trees and old roofs, so central Birmingham mostly drops them by itself.
- The council's own checklist is linked at the bottom. England's 292 are in `councilChecklists.ts` (`scripts/council-checklists.py`, from Planning Data). Wales has one for the country.
- **Trees** (same place): how much of the site Ordnance Survey's map shows under trees, clearings taken off. Said from 5% of the site, and it could stop the scheme from 25% (both our judgement). Wales only lets trees go for a clear public benefit, three planted for every one lost (Planning Policy Wales 6.4.42). England wants them kept where possible (NPPF N2). Found 30 Dec: a tap on a wood in Johnston gave 112 homes and a word about bats.
- **Bats and newts** (`src/lib/nature`, from Ordnance Survey through `/api/nature`): hedges and trees within 10 m of the red line, farm buildings and ones from before 1919 on it, ponds within 500 m. That's Natural England's advice to councils. In the middle of a town only a pond within 100 m counts, and only with something green round the site. It never says there are none. There's an open map of licences to move bats and newts, but it isn't licensed for us to use.

### What could stop it
`src/lib/siteChecks/`. Twenty-four kinds of thing looked up the moment there's a red line, in Wales and England (Scotland has radon, coal and buildings only): `server/look.ts` asks, `what.ts` says it in plain words with what you'll need and what it's likely to cost.
- **Found, clear and couldn't check are three different answers.** A map that doesn't reply is never shown as clear, and the line beside the headline figures says so too. Before 29 Dec 2026 it could say every rule was met on land in flood zone 3, because the flood map was down.
- **Flood zones** are drawn and kept clear in both countries (`src/lib/siteLayers`). Wales bars homes on open land in zone 3 from rivers or the sea; England only allows them when nowhere safer will do, so both start with no homes there. England's come from the Environment Agency, not Planning Data's copy, which is older. The rest of England's checks come from our own copy (see above).
- Land to keep off (ancient woodland and 15m round it, monuments, common land) goes straight into the design. Only where it reaches the site: what's beside it isn't hatched or said to be kept off.
- **Old coal workings** (30 Dec) come from the Mining Remediation Authority's map of high risk areas, asked live. Its own notes on GOV.UK say the data is under the Open Government Licence; the live copy's page doesn't mention one. Five of Pembrokeshire's 55 sites are in it: four round Kilgetty and Begelly, and the edge of the one at Llangwm.
- **Hazard zones** (gas pipelines, fuel depots) aren't open data. HSE's own web app is linked under what we can't check. It matters round Milford Haven.
- **Pipes can't be looked up:** no water company publishes them. The user draws them and homes stay 3.5m from a sewer and 4.5m from a main, Welsh Water's own figures at Sageston.
- **Buildings already on the land** come with the roads (`/api/roads`, same Ordnance Survey service). The app counts them, says the layout is drawn over them and that knocking them down isn't costed. It doesn't design round them. On Fern Rise the map shows 9 homes, exactly what was approved. **Gibbas Way's outline is wrong:** it takes in four real houses along the road.
- Garages are 3.6m wide inside in Pembrokeshire, because its highways officer asked for that in July 2026.
- Wales gives names in two languages in either order. `inEnglish` picks.
- **Does it work?** `test-sites/OBJECTIONS-TEST.md` counts it against every officer's letter we hold. On two schemes nobody had opened: 10 of 14 points said, 3 partly, 1 missed. Neither was a hard case. **Next is `test-sites/REFUSALS-TEST.md`:** thirty refused schemes and ten that got through, picked by a rule and with the pass mark written down first. Council planning sites turn automated visitors away, so Callum fetches the papers. Read the location plans first and commit what the app says before opening any decision.

### Real ground
`src/engine/levels.ts`, heights through `/api/ground` (`src/lib/ground/`).
- Government heights measured from a plane. **Checked against a surveyor's 163 levels at Nant y Dderwen: 1cm out typically, 9 in 10 within 4cm** (`test-sites/GROUND-HEIGHT-TEST.md`). Worse under trees and hedges. A level for every road, floor and garden, then the retaining walls and earth that takes. Where open land is beside, a 1 in 3 grass bank, unless it would be more than 14m wide: then a wall is cheaper. It moves nothing on the plan, but the search weighs what the ground will cost, so a cheaper layout wins.
- New roads never steeper than 8% (1 in 12). Councils differ, and none is in a council pack yet.
- Rates are published averages (`groundRates.ts`). Callum's own job costs would beat them.
- **England's heights come from a copy** (`england()` in `ground/server.ts`). The Environment Agency's own service refuses even one slow request (429). Rebalance Earth republishes the same survey on Source Cooperative under the same open licence, in files we can read a patch from. Checked against Wales's separate survey at nine places on the border: 5cm out typically, 9 in 10 within 19cm. No key and no cost, but no promises either: **before launch keep our own copy**, about 120 GB in the smaller version. RAF Fylingdales isn't covered. Never go back to hammering the government service.
- **Heights are the day the plane flew over.** On Beaconing Fields it caught heaps of soil 3.5m high from the building work, so some walls there are too tall. The app can't tell a heap from a hill.
- Only level floors: no split-level homes, which steep sites like Meads really used.

### The planning pack and CAD
`src/report/PlanningPack.tsx`, `src/lib/pack/`. True-scale sheets on the paper size each needs: location plan, layout, the bin lorry's path, levels, sections, homes and parking, each rule with what the layout really measures, what's on the land, what's still to get.
- **No prices in it:** it goes to a council.
- It says what it can't do. Surveys, drainage sums and engineers' drawings need people.
- The CAD file (`dxf.ts`) is DXF in National Grid metres, written by hand.
- **The council needs a location plan on a licensed Ordnance Survey copy.** Ours only shows what goes on it. Check OS's terms on printing before launch.
- Servers run in London (`vercel.json`), next to the maps they read.

**The independent checker (`scripts/invariants*.ts`) defines "correct"** and must stay at 0 failures. It works only from finished shapes and must not share road, plot or open space code with the engine.

## Scorecard
Council mix run 2 Jan 2027, once road ideas were checked on the grid they're saved on: level overall, each site a few up or down. Likely scheme and same mix are from 29 Dec 2026. 0 checker failures in either. "Council mix" is the council's mix of homes, which fits the most. "Same mix" is the real scheme's own mix on its own land, the only fair test of the layout (`npm run report:own-mix`). `npm run test:scorecard`, or `npx tsx scripts/draw-layouts.ts` to see the layouts.

| Scheme | Site | Real | Council mix | Likely scheme | Same mix | Reading |
|---|---|---|---|---|---|---|
| Pond Bridge | 4.55 ha | 123 | 157 | 131 | not known | |
| Slade Lane | 4.23 ha | 105 | 133 | 125 | 127 | 10 flats also stand on the real site |
| Sageston | 0.65 ha | 12 | 19 | 17 | not known | |
| Fern Rise | 0.51 ha | 9 | 19 | 16 | 8 | All bungalows, as approved |
| Gibbas Way | 2.70 ha | 50 | 91 | 80 | not known | Audit before believing it |
| **Beaconing Fields (blind)** | 4.08 ha | 81 | 146 | 130 | 83 | **Failed the blind test** (112, 38% over). Same mix is with garages |
| **Nant y Dderwen (blind)** | 2.04 ha | 39 | 69 | 60 | 55 | **Failed the blind test** (58, 49% over). 8 flats and trees also take land on the real site |
| Meads | 2.93 ha | 59 | 89 | not run | not known | Not comparable: the real scheme includes 30 flats |

- **Going over the real count isn't a fail in itself (Callum, 23 Dec).** More homes on the same usable land, with the same mix and every rule kept, is a win. More homes from a different mix or from land that can't be built on is not. Check which before calling it either.
- **By that measure we are close to a real architect on two and over on two:** Fern Rise -11%, Beaconing Fields +2%, Slade Lane +21%, Nant y Dderwen +41%. Slade Lane and Nant y Dderwen also carry flats, and Nant y Dderwen trees, that we don't model, so don't read them as wins. These sites are still taken to have a road along the entrance side; with none, the same four come out within 7 homes. On the land really used, Nant y Dderwen is +18% (46 against 39, 2 Jan 2027; 35 on 23 Dec, when homes were drawn too big).
- **The default mix failed both blind tests.** Rules, runs and diagnosis: `test-sites/BLIND-TEST-beaconing-fields.md` and `BLIND-TEST-nant-y-dderwen.md`. The other sites were in front of us while the engine was built. No sealed site is left.
- Never tune a setting to hit one of these numbers.

## Known gaps
- **Land that belongs to nobody (found 2 Jan 2027).** Every plot is a fixed rectangle, so what's behind and beside it is left over: on 80 fields councils set aside, none leaves under 10%. It's why homes bunch along one road where few are wanted, and why only 14 of 44 reach the council's number, or come within 5%, where 30 to 45 a hectare are. Measured by `npm run report:architect`. Four jobs to fix it, in order, in `docs/prompts/`. **Do this next.**
- **Nothing finds unbuildable land for the user.** Trees, a pumping station and unused corners have to be marked by hand, and only where a site has them. We now know where the hedges and trees are, and the app says so when they cover much of the site, but the design doesn't keep them yet: on a field at Uzmaston it puts homes straight through a hedge. **Do this after the four jobs above:** a garden mustn't run into a hedge. Ecologists in England commonly ask for 5 to 10 m kept clear.
- The app doesn't notice a railway or a canal across the land. Nobody buys one by accident, but it says every rule is met. Drainage needs no extra land: in the approved schemes it takes about the 5% the green already covers.
- **The likely scheme still isn't claimed anywhere** (`scheme: "likely"`, evidence in `builtNearby.ts`). Since 24 Dec its mix of homes is the app's starting mix, because it misses by less than the council's mix did. The count is only ever called "Homes", with the range really approved here beside it (`approvedDensity.ts`: four schemes, and only ones whose decision notice we have read). With real sizes and mix it misses by 46% on average, against 65% for the council's mix and 18% for a flat density guess (38% on 24 Dec, 34% on 23 Dec: laying land out better takes it further from what gets approved, which is the whole problem). Within 19% on the two dense estates, 42 to 78% over on the other five, because approvals there are far below what fits. **Knowing how dense approvals are near the site won't fix it:** across 76 real estates, neighbours predict neither density nor mix, while the mix of homes itself predicts density well (`test-sites/ESTATE-DENSITY.md`). Next step: show what estates with the same mix run at, instead of the flat range. Don't call it the likely scheme until it beats the guess. See `test-sites/LIKELY-SCHEME-TEST.md`. Until then don't present the default as what a user would get.
- The search weighs homes in the mix against road cost. It doesn't know that some homes make more than others, or look at the viability test.
- **Road cost is one council's rate:** Devon's for new estate roads, about £1,450 a metre at today's prices with pavements and lights (`roadRates.ts`). Birmingham publishes about £1,970. The user can put in their own. The council's £18,000 a home for everything outside the house is split into roads, measured, and the rest.
- Between kinds of home there's little in price per m²: across England and Wales new detached homes sell for about 6% more than semis, so Pembrokeshire keeps one price (bungalows +20%). Every type costs the same to build per m². Don't rank mixes on land value.
- **The levy on new homes (CIL) is only known for six councils.** Anywhere else there's a line to put it in, and "Not included" says so.
- **Where homes are dear, the land may come out too high.** On the government's own assumptions we agree with its land values in the middle council, but in the dearest quarter (over about £4,700 a m²) we're 12% of sales over. New homes are bigger there and we use one set of sizes. Councils' own studies don't show it, so nothing was changed. Settle it with floor areas from the national energy certificate file: see `test-sites/LAND-VALUE-TEST.md`.
- **Preston coming out at a loss is real.** Its own council's study finds the same, and ours is within £6,000 a home of it.
- **We can't tell which part of a council a site is in.** Cornwall and Durham go by parish, and we know the parish, so that could be automatic.
- The same site moves by about 5% from one search to the next. Don't read anything into smaller differences. One long look beats several short ones for the same work.
- Garages are off unless asked for (one beside each detached house and bungalow). The evidence splits: Beaconing Fields kept 43, Slade Lane had all of its taken out in October 2023. Only single garages beside the house: no pairs, doubles or integral ones.
- **Where Beaconing Fields came up short** (tested one at a time, 23 Dec, at the old oversized homes): shorter gardens and spacing +1 to 6, 90m² bungalows +2 to 4, no play area, pump or pipeline 0 to +4, no green +1 to 3, less parking 0. Not tried: roads that join up, and parking beside the house instead of in front.
- **Slade Lane's entrance is 39m from any road** in our tracing, so the site or its entrance is in the wrong place. Its counts stand (they don't depend on where it sits), but don't use it to test roads.
- The app says when buildings stand on the land, but not yet when there's already a road on it.
- When a drag cuts off the roads altogether, that frame falls back to a rough design and the count dips until you let go.
- On very steep land the best value can be a handful of homes where far more fit. The Design tab says so ("70 would fit, but the extra ones cost more than they'd make"). A slow phone gets fewer looks in, so it can miss the better design.
- **Bungalows don't yet go beside the neighbours' houses on purpose,** which is where architects put them. The building shapes come with `/api/roads`, so the engine could be told.
- The front page pictures (`src/front/plan.json`) were made before bungalows were kept together. Make them again once the logo is settled.
- A semi can end up standing alone when its other half doesn't fit.
- Two ways in at most. How far a driver can see is only checked at the first one, and nobody can add a second by hand where we can't see the roads.
- Councils differ on when they want a second way in (often by number of homes). None of that is in a council pack.
- The green isn't placed at the low point, where drainage needs it.
- The lorry's path doesn't allow for how long the steering takes to turn, so the pack says an engineer's own drawing is still needed. Side roads short enough to back out of aren't driven.
- **Kerbs at junctions are drawn with a 4m corner** and the lorry drives round exactly that. Many councils ask for 6m, which would cut into the corner plots: the engine doesn't shape a plot round a corner yet.
- The size of the green (5%, from 10 homes) is our choice, not a sourced standard.
- **House sizes are county-wide middle values** from energy certificates (`scripts/energy-certificates.py`), never under the smallest the space standard allows. Bedrooms are inferred from size, and sizes vary a lot by estate. Every council uses them: see "Local figures". Addresses and postcodes in that data can't be used in the product: licensed for energy purposes only.
- **The app isn't UK-wide yet.** Parking, gardens and road rules are the usual national ones outside Pembrokeshire. Scotland has no sale prices and no count of what's built. Ground heights cover Wales and England, not Scotland. The map is Great Britain only: Northern Ireland has its own grid.

## Users
Two audiences, one tool, priced accessibly for both:
- First-time / solo UK property developers doing their own feasibility.
- Architects, land promoters/consultants, and housebuilders running feasibility at volume.

## Stack
- **Frontend**: Next.js + TypeScript, deployed to Vercel.
- **Backend**: Supabase (Postgres + Auth), see "Accounts and saved sites". No Stripe yet, no PostGIS, no storage buckets: add only when a real need earns it.
- **`@supabase/supabase-js`**: keeps people signed in across tabs and days, which is easy to get wrong by hand. Loaded only when someone signs in.
- **Browser test**: `playwright-core` (dev only), because a blank screen passes every type check.
- **Layout generation runs client-side** — must be fast enough to regenerate live as inputs change, not a server round-trip per edit.
- Coordinates: **British National Grid (EPSG:27700) metres**, not lat/lng — a UK site boundary should never need equirectangular reprojection or suffer latitude distortion; BNG is already a flat metric plane.

## Skills kept here
In `.claude/skills/`, so Claude Code has them too. None of it is in the app: the build is the same with or without them, and lint skips them.
- **`uk-housing-layout`** is ours: how an architect lays homes out, from the government's design code, the Essex Design Guide and what we've measured. Every figure says whose it is.
- **`uk-planning`**: what objectors and officers go for, for Snags. Somebody else's, England only. Its part that fetches papers from council sites was left out on purpose.
- **`uk-building-regulations`**: a signpost to the right document. Somebody else's, and wrong in places, so never take a figure from it.
- **`anatomy`** (Callum's pick): draws a figure that explains an idea. Not for laying out homes.
- **`impeccable`**: screens.

## Operating rules
- First principles. Learn from TestFit, but strip each problem to physical, legal and economic truths and rebuild from there.
- Simplest tool that works. A new dependency needs a one-line justification, every time.
- Best part is no part, best step is no step. Challenge every screen and every click before building it.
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
