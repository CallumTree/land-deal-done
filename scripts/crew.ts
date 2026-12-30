// Runs the page's own search on one thread, for tests. Time is counted in
// looks, so the answer is the same on any machine. `slow` allows that much
// less looking in the same time: 6 is about an old phone.

import { toTheEnd } from "../src/engine/designer";
import { finishLayout, generateLayout, scoutLayouts, type LayoutScout } from "../src/engine/generateLayout";
import type { BNGPoint, BNGPolygon, EngineInputs } from "../src/engine/types";
import { onThese, orders, type Crew } from "../src/lib/search";

export function oneThread(boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs, { scouts = 3, slow = 1, seed = 0 } = {}): Crew {
  const out: LayoutScout[] = [];
  const fewer = ({ looks, ms }: { looks: number; ms: number }) => ({ looks: Math.min(looks, ms / slow), ms });
  return {
    scouts,
    look: async (nth, round, most, start) => {
      const told = orders(inputs, nth, round, scouts, seed);
      out[nth] = scoutLayouts(boundary, entrance, { ...told, effort: { ...told.effort!, counted: true } });
      return toTheEnd(out[nth].look(fewer(most), start));
    },
    polish: async (nth, most, best) => toTheEnd(out[nth].polish(fewer(most), best)),
    fill: async (plan) => generateLayout(boundary, entrance, { ...onThese(inputs, plan), quality: "draft" }),
    finish: async (plan) => finishLayout(boundary, entrance, inputs, plan ? [plan] : []),
  };
}
