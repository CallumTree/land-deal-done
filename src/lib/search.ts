// How a design is found: several searches side by side, comparing notes.
//
// Looking at a road pattern takes about a millisecond. Working one out in
// full, home by home, takes a second or more, and longer on a phone. So the
// searches only look, and only what will be offered is worked out in full.
//
// Each look starts again from nothing and is longer than the last. That
// sounds wasteful, but carrying on from the best so far gets stuck on it:
// tried look for look on three sites, starting afresh found designs worth up
// to a fifth more. What they've all found is only polished at the end.
//
// Who does the work is up to the caller: workers on the page, or one thread
// in scripts/search-test.ts, so what's tested is what people get.

import type { Enough } from "@/engine/designer";
import type { Scouted } from "@/engine/generateLayout";
import { offered } from "@/engine/options";
import type { DesignOption, EngineInputs, EngineOutput, RoadPlan } from "@/engine/types";

export interface Crew {
  /** How many can look at once. */
  scouts: number;
  /** Send scout `nth` out for its `round`th look, starting from nothing. `start`: a design to weigh up alongside. */
  look: (nth: number, round: number, most: Enough, start: RoadPlan | null) => Promise<Scouted>;
  /** Have it improve on these. */
  polish: (nth: number, most: Enough, best: RoadPlan[]) => Promise<Scouted>;
  /** Put homes on this one quickly, to show while the scouts are out: as good as a frame of a drag, a home or two short. */
  fill: (plan: RoadPlan) => Promise<EngineOutput>;
  /** Work this one out in full. While the scouts are out it has to be the spare worker; after that, whoever is free. With no plan: what the land does without a new road. */
  finish: (plan: RoadPlan | null, by: "spare" | "anyone") => Promise<EngineOutput>;
}

export interface Effort {
  looks: Enough[];
  polish: Enough;
}
/** Each scout's looks. The first is only for something decent to show, and the scouts share out the patterns between them. */
export const FULL_LOOK: Effort = { looks: [{ looks: 1500, ms: 2500 }, { looks: 3000, ms: 4500 }, { looks: 7000, ms: 9000 }], polish: { looks: 1500, ms: 2000 } };
/** Adding to roads somebody has set: there's far less to try, and they're waiting for it. */
export const ADDING: Effort = { looks: [{ looks: 2000, ms: 2500 }], polish: { looks: 600, ms: 800 } };
/** How many of the best to polish. */
const POLISHED = 10;
/** Shown before the end only if it's this much better than what's on screen. Any less and the drawing never sits still. */
const MUCH_BETTER = 0.06;

export async function findDesign(crew: Crew, start: RoadPlan | null, onBetter: (o: EngineOutput) => void, { looks, polish } = FULL_LOOK): Promise<EngineOutput> {
  const known = new Map<string, { plan: RoadPlan; value: number }>();
  const valueOf = (plan: RoadPlan | null) => (plan && known.get(JSON.stringify(plan))?.value) ?? -Infinity;
  const best = () => [...known.values()].sort((a, b) => b.value - a.value);
  const everyone = async (send: (nth: number) => Promise<Scouted>) => {
    for (const found of await Promise.all(Array.from({ length: crew.scouts }, (_, nth) => send(nth)))) for (const l of found) known.set(JSON.stringify(l.plan), l);
  };
  /** The roads on screen, or on their way there. */
  let onScreen = start;
  let busy: Promise<void> | null = null;
  const show = (working: Promise<EngineOutput>) => {
    busy = working.then((o) => {
      busy = null;
      if (o.metrics.totalUnits > 0) onBetter(o);
    });
    // If it fails, whoever is waiting for the search hears about it below.
    busy.catch(() => {});
  };
  // These are already there, but only as filled in when the land changed.
  if (start) show(crew.finish(start, "spare"));

  for (const [round, most] of looks.entries()) {
    await everyone((nth) => crew.look(nth, round, most, round === 0 ? start : null));
    const [first] = best();
    if (!first) break;
    if (busy) await busy;
    const now = valueOf(onScreen);
    if (now === -Infinity || first.value - now > MUCH_BETTER * Math.abs(now)) {
      onScreen = first.plan;
      show(crew.fill(first.plan));
    }
  }
  // The other number of ways in is offered too, so it gets polished as well, however far behind it is.
  const ranked = best().map((l) => l.plan);
  const found = [...new Set([...ranked.slice(0, POLISHED), ...ranked.filter((plan) => !plan.secondEntrance !== !ranked[0].secondEntrance).slice(0, 2)])];
  if (found.length > 0) await everyone((nth) => crew.polish(nth, polish, found));
  if (busy) await busy;

  // Worth offering: the best two, the best two with the other number of ways in, and what's on screen, which stays unless one is clearly better.
  const [first, ...rest] = best();
  const others = rest.filter((l) => !l.plan.secondEntrance !== !first.plan.secondEntrance);
  const plans = new Map([first?.plan, rest[0]?.plan, others[0]?.plan, others[1]?.plan, onScreen].flatMap((plan) => (plan ? [[JSON.stringify(plan), plan]] : [])));
  const worked = await Promise.all((plans.size > 0 ? [...plans.values()] : [null]).map((plan) => crew.finish(plan, "anyone")));
  const stays = onScreen && worked[[...plans.keys()].indexOf(JSON.stringify(onScreen))];
  return together(worked, stays ?? undefined);
}

/** What a scout is told besides the land: which look this is, so no two are the same, and on the first, which share of the patterns is its own. */
export const orders = (inputs: EngineInputs, nth: number, round: number, scouts: number, seed = 0): EngineInputs => ({
  ...inputs,
  effort: { tries: 1e6, timeBudgetMs: Infinity, seed: seed + round * scouts + nth, ...(round === 0 && scouts > 1 && { part: { nth, of: scouts } }) },
});

/** What to ask for to get homes on exactly these roads. */
export const onThese = (inputs: EngineInputs, plan: RoadPlan): EngineInputs => ({ ...inputs, ...FREE, ...plan });
/** Settings with nobody's roads in them. */
export const FREE = { roadEnd: undefined, roadBend: undefined, sideRoads: undefined, secondEntrance: undefined, otherWaysIn: undefined, keep: undefined } satisfies EngineInputs;

/** The best of several designs worked out in full, with the others that are really different beside it. */
export function together(outputs: EngineOutput[], stay?: EngineOutput): EngineOutput {
  const best = outputs.reduce((a, b) => ((b.score ?? -Infinity) > (a.score ?? -Infinity) ? b : a));
  if (!best.plan) {
    // Best with no new road: say only how many homes one would bring.
    const more = outputs.flatMap((o) => o.options?.slice(1) ?? []).sort((a, b) => b.homes - a.homes);
    return best.options ? { ...best, options: [best.options[0], ...more.slice(0, 1)] } : best;
  }
  const each = new Map<string, DesignOption & { output: EngineOutput }>();
  for (const output of outputs) if (output.plan && output.options) each.set(JSON.stringify(output.plan), { ...output.options[0], output });
  const options = offered([...each.values()], stay?.plan ? each.get(JSON.stringify(stay.plan)) : undefined, (d) => !!d.plan?.secondEntrance);
  return { ...options[0].output, options: options.map(({ label, homes, offMix, score, roadM, openPercent, plan }) => ({ label, homes, offMix, score, roadM, openPercent, plan })) };
}
