# Prompts for Claude Code: laying homes out like an architect

Four jobs, in this order, one at a time. Look at the private link after each one before starting the next.

Paste this, changing the number:

> Read docs/prompts/1-gardens.md and do it. Stop when it says stop.

| | Job | What you should see |
|---|---|---|
| 1 | `1-gardens.md` | Gardens run back to the fence. No strips belonging to nobody |
| 2 | `2-homes-suit-the-number.md` | "Allocated 30" gets roomy homes, "Allocated 90" gets terraces |
| 3 | `3-spread-and-green.md` | Few homes on a big field: spread out, with one proper green |
| 4 | `4-corners-and-drives.md` | Corners filled by private drives, end homes facing both streets |

## The same for all four

- Work on `claude/zen-franklin-4ekwta`. Pull first. Push there and nowhere else: the live app changes only when Callum says.
- Use the `uk-housing-layout` skill. It has the reasons, the figures and whose they are.
- **Measure before and after** with `npm run report:architect` (10 minutes, or `-- 1/2` and `-- 2/2` side by side). It lays out 80 fields councils set aside, and gives the same answer every time.
- `scripts/invariants*.ts` says what's legal and stays at 0 failures. Add a check for anything new. Never loosen one.
- Never tune a setting to hit one field or one real scheme.
- Dragging stays as quick as it is now (`npm run report:speed`).
- Every test in `.github/workflows/ci.yml` passes.
- No new words on screen unless the job asks for them. `test:screens` holds the limits.
- Update CLAUDE.md where the job makes something in it untrue.
- If a pass mark can't be met, stop and say how close it got and what's in the way. Don't move the mark.

## Where it starts from (2 January 2027)

| | Few homes wanted (36 fields) | Many wanted (44 fields) |
|---|---|---|
| Under 10% belongs to nobody | 0 | 0 |
| The middle field leaves | 62% | 38% |
| Reaches the council's number, or within 5% | 32 | 14 |

On the land, homes and number a real architect had at Nant y Dderwen: 39 of 39, with 41% nobody's.

**Done, after all four:** under 10% on 72 of the 80, the number on 35 of the 44, and Nant y Dderwen still 39 with under 10%.

Keeping the hedges that are already there is its own job after these. Until then a garden can run up to a hedge.
