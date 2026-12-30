# Would the app have seen the refusal coming?

**Written 27 December 2026, before any of these decisions was read.** Nothing below this
line may change once the first decision notice is opened, except to add results.

## Why
Our earlier count (`OBJECTIONS-TEST.md`) was on schemes nobody seriously fought over. This
one is on schemes that were refused. It decides whether we build the check that marks the
likely reasons for refusal on the drawing.

## The forty
Picked by `scripts/pick-refusals.py` from the Planning Inspectorate's own list of every
appeal it decided (November 2026 release, open licence). England outside London, decided
since January 2025, 5 to 150 homes on 0.2 to 8 hectares at 8 to 45 homes a hectare, so
houses and not flats. A fixed shuffle, no council twice.
- **Thirty were refused by the council and refused again on appeal.** Those reasons stood up.
- **Ten were refused by the council and allowed on appeal.** They're the control: a check
  that raises the alarm on everything is no use to anyone.
- If one turns out to be flats, or its papers can't be had, take the next in the same
  shuffle and say so here.
- The number of homes is the government's and can be out by a few.
- Wales isn't in that list. Five Welsh refusals are to be added, the newest found, not chosen.

## How it's run
1. From the location plan only: trace the red line and mark the entrance. Give the app the
   number of homes applied for where it takes one.
2. Save everything the app says, and commit it.
3. Only then open the council's decision notice and the inspector's letter.

## How it's marked
- A **deciding reason** is one the inspector gave for dismissing the appeal.
- Each is **said** (the app names that problem on that land), **partly** (it names the
  subject, not the problem) or **missed**. Asks the app makes of every scheme count as partly.
- A refusal is **seen coming** if at least one deciding reason is said.
- On the ten that got through, count how many the app would have warned off just as strongly.

## What we'll do with it
- **Build the check** if more than half of the thirty are seen coming, and it warns off fewer
  of the ten than that.
- If not, the reasons it missed are the list to work from. Then it needs thirty new schemes.

## The list, in working order
Every fourth is one that got through, so any run of twelve is a fair sample.

| No. | Council | Reference | Homes | Hectares | Appeal |
|---|---|---|---|---|---|
| 1 | Staffordshire Moorlands | SMD/2023/0337 | 8 | 0.27 | 3362683, dismissed |
| 2 | East Lindsey | S/114/01809/22 | 27 | 1.01 | 3351284, dismissed |
| 3 | Chelmsford | 23/01105/FUL | 55 | 1.67 | 3365611, dismissed |
| 4 | Rother | RR/2023/1706/P | 5 | 0.45 | 3347789, allowed |
| 5 | North Lincolnshire | PA/2023/1651 | 6 | 0.26 | 3352581, dismissed |
| 6 | East Riding of Yorkshire | 22/03203/PLF | 21 | 0.71 | 3368783, dismissed |
| 7 | South Gloucestershire | P23/03195/O | 75 | 4.77 | 3360622, dismissed |
| 8 | West Lancashire | 2022/0958/FUL | 38 | 1.35 | 3374202, allowed |
| 9 | Surrey Heath | 24/0305/FFU | 8 | 0.49 | 3350699, dismissed |
| 10 | Windsor and Maidenhead | 24/00511 | 32 | 0.95 | 3360693, dismissed |
| 11 | Wiltshire | PL/2023/00386 | 50 | 4.7 | 3348191, dismissed |
| 12 | Middlesbrough | 20/0658/FUL | 69 | 5.84 | 3351886, allowed |
| 13 | Durham | DM/23/03779/OUT | 7 | 0.72 | 3364302, dismissed |
| 14 | West Oxfordshire | 23/02399/FUL | 28 | 1.6 | 3351969, dismissed |
| 15 | Rugby | R24/0111 | 134 | 5.1 | 3373251, dismissed |
| 16 | Hart | 24/01838/FUL | 9 | 0.46 | 3367726, allowed |
| 17 | Uttlesford | UTT/23/2964/OP | 14 | 1.26 | 3351366, dismissed |
| 18 | Westmorland and Furness | B07/2023/0765 | 38 | 1.3 | 3356961, dismissed |
| 19 | Buckinghamshire | 22/03695/AOP | 79 | 3.88 | 3351388, dismissed |
| 20 | Forest of Dean | P0015/24/OUT | 17 | 1.4 | 3353011, allowed |
| 21 | Dartford | DA/23/00828/OUT | 9 | 0.24 | 3367042, dismissed |
| 22 | Wigan | A/23/95864/OUTMAJ | 31 | 1.96 | 3365202, dismissed |
| 23 | North East Derbyshire | 23/00932/FL | 135 | 7.74 | 3361536, dismissed |
| 24 | Tewkesbury | 22/01137/OUT | 50 | 2.29 | 3357444, allowed |
| 25 | Folkestone and Hythe | 23/1735/FH | 5 | 0.3 | 3345712, dismissed |
| 26 | Central Bedfordshire | CB/23/00595/OUT | 26 | 0.99 | 3350507, dismissed |
| 27 | Dorset | P/OUT/2023/01678 | 52 | 3.69 | 3350320, dismissed |
| 28 | Canterbury | CA/23/00521 | 6 | 0.49 | 3335774, allowed |
| 29 | Cornwall | PA24/03586 | 6 | 0.35 | 3353729, dismissed |
| 30 | East Cambridgeshire | 24/00455/OUM | 49 | 2.68 | 3360559, dismissed |
| 31 | Mole Valley | MO/2023/1539/PLA | 60 | 1.85 | 3351839, dismissed |
| 32 | Rutland | 2022/1193/MAO | 27 | 1.91 | 3351947, allowed |
| 33 | North Yorkshire | ZG2025/0338/FUL | 8 | 0.46 | 3377009, dismissed |
| 34 | Coventry | PL/2023/0002286/OUTM | 27 | 0.92 | 3358774, dismissed |
| 35 | Ipswich | 23/00702/OUT | 80 | 3.71 | 3361655, dismissed |
| 36 | Peterborough | 24/01150/OUT | 95 | 7.33 | 3361419, allowed |
| 37 | Southampton | 23/01475/FUL | 8 | 0.25 | 3341066, dismissed |
| 38 | South Holland | H09-0554-24 | 21 | 0.57 | 3362446, dismissed |
| 39 | North Northamptonshire | NK/2024/0338 | 58 | 3.88 | 3368839, dismissed |
| 40 | North Somerset | 24/P/0865/FUL | 39 | 0.99 | 3365348, allowed |
