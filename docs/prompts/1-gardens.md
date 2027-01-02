# 1. Gardens run back to the fence

Read `docs/prompts/README.md` first. It applies here.

## Why
Every home sits on a fixed rectangle: house, drive, and the least garden the rules allow. Whatever is behind or beside it belongs to nobody. On the middle field that's 38% to 62% of the land, and it's why our layouts look unfinished. A real architect runs the garden back to the fence.

## What to build
A last step, once a design is settled, that gives land belonging to nobody to the home next to it.

- **Keep `plotBng` as it is.** It's the rectangle the rules, the ground levels and the drawing all measure from, and about twenty places take it to have four corners. Add a second shape to `PlacedPlot`: the land that comes with the home, out to its fence.
- Backwards first, a bit at a time for every home at once, so homes back to back share the gap evenly. Then sideways, to close the strips between.
- Each garden is one piece with straight fences. Nothing narrower than 2 m, no spikes.
- Stop at about 32 m from the front of the plot. Past that it's a field, and job 3 deals with it.
- Never take a road, a pavement, a turning bay, a green, land kept clear, a pipe's strip, or the view out of the way in.
- It changes nothing else: same homes, same houses, same roads, same land value. So it runs after the search and never inside it.
- While something is being dragged, leave it out if it costs time.

## Then use it
- The drawing, in every style: fence and lawn to the new line. 3D too.
- Leftover land (`src/engine/landUse.ts`).
- The planning pack's layout sheet, the plot sizes in its schedule, and the CAD file.
- Ground levels still go by the rectangle. If that makes a wall or a bank cut across a garden, say so. Don't hide it.

## The checker
Work from the finished shapes only. Each home's land holds its own plot, stays inside the red line, overlaps nobody else's and nothing on the list above, and is one piece.

## Pass marks
- Many homes wanted: the middle field leaves under 20% to nobody. A rough try got 17%.
- Few homes wanted: better on every field. Report the figure. Job 3 finishes those.
- The number of homes is the same on every field as before.
- Land value is the same on every field as before.

## Show it
Before and after pictures of three fields, same scale: one where few homes are wanted, one where many are, and Nant y Dderwen.

Stop here.
