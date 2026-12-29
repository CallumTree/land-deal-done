# How close is our count to what the council's own plan expects?

Councils that set land aside for homes usually say how many they expect on it. Nobody here has looked at those numbers while building the engine, so they make a blind test, and there are hundreds.

## The rules, written before it was run (29 Dec 2026)

- **Which land:** every piece in `public/land` that is in one piece, 0.3 to 5 ha, and has a number of homes. A range counts as its middle.
- **Houses only:** left out if the council expects more than 45 homes a hectare, because that means flats and we don't do flats.
- **Mixed uses left out,** because we don't know how much of the land the other use takes.
- **How many:** 150, picked at random with a fixed seed (2912).
- **What's compared:** the count on the app's own starting settings, with nothing marked on the land and no ground levels, against the council's number.
- **What it has to beat:** a flat guess of 30 homes a hectare on all the land. If it doesn't, our count adds nothing over a sum on the back of an envelope.
- No setting gets changed to improve the result.

A council's number is an estimate made years before anybody designs anything, often a density times an area. So this measures agreement with planners, not with what gets approved or built.
