# Are the ground heights right?

26 December 2026. Checked against a surveyor, not against another map.

**The surveyor's drawing:** R548 S-01, topographical survey of Nant y Dderwen, Saundersfoot
(January 2022, in the public planning file for NP/25/0614/FUL). Drawn on the National Grid
with its levels as text, so each can be put back where it was taken.

**What was compared:** all 163 levels that could be tied to their mark on the drawing, inside
the red line and more than 5m from it. Hedges, banks, roofs and gutters are left out.

| | Middle | Typical miss | 9 in 10 within | Worst |
|---|---|---|---|---|
| The government's survey, nearest metre square | 0 cm | 3 cm | 7 cm | 14 cm |
| What the app used until now | 5 cm high | 6 cm | 10 cm | 19 cm |
| **What the app uses now** | **0 cm** | **1 cm** | **4 cm** | **13 cm** |

Fall across the field: the surveyor 11.9 m, the app 11.8 m.

**The fault it found:** each height was averaged half a metre to one side, which on a slope
reads as a few centimetres. `npm run test:levels` now checks it on a plane.

**England** comes from a different survey, checked along the border against Wales's
(typically 5 cm apart, 9 in 10 within 19 cm). No surveyor's drawing there yet.

**What it doesn't show:** one open field. Under trees, along hedges and wherever the ground has
been moved since the plane flew it will be worse. The levels aren't in this repository, because
the drawing isn't ours: only the result is.
