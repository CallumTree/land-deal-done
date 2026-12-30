// Where should the road come in, when nobody has said? Tries the places where
// a real road meets the red line, or all round the edge when we can't see the
// roads, then looks harder at the ones that give the best layouts.

import { generateLayout } from "./generateLayout";
import * as geo from "./geometry";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput } from "./types";

export interface EntranceSuggestion {
  entrance: BNGPoint;
  output: EngineOutput;
}

/** Target spacing between candidate entrance points along an edge — "every 5-10m" per the brief; 8m splits that range. */
const CANDIDATE_SPACING_M = 8;

const MOST_PLACES = 16;
/** Enough to compare places, not to finish a design. */
const GLANCE = { tries: 30, timeBudgetMs: 40 };
const LOOK = { tries: 200, timeBudgetMs: 180 };
const LOOK_AT = 3;

/** Midpoint-biased candidate points spread along every edge at ~CANDIDATE_SPACING_M, evenly subsampled down to `maxCandidates` if the boundary's edges would naturally produce more than that. */
function candidateEntrances(boundary: BNGPolygon, maxCandidates: number): BNGPoint[] {
  const ring = geo.stripClosingDuplicate(boundary);
  const raw: BNGPoint[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const edgeLen = Math.hypot(dx, dy);
    const n = Math.max(1, Math.round(edgeLen / CANDIDATE_SPACING_M));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      raw.push([a[0] + dx * t, a[1] + dy * t]);
    }
  }
  return spread(raw, maxCandidates);
}

const spread = (places: BNGPoint[], most: number): BNGPoint[] => (places.length <= most ? places : Array.from({ length: most }, (_, i) => places[Math.floor((i * places.length) / most)]));

/** `places`: where a road meets the site (lib/roads/besideRoad.ts). None = look all round. */
export function suggestEntrance(boundary: BNGPolygon, inputs: EngineInputs, places: BNGPoint[] = []): EntranceSuggestion {
  const design = (entrance: BNGPoint, effort: typeof GLANCE): EntranceSuggestion | null => {
    try {
      return { entrance, output: generateLayout(boundary, entrance, { ...inputs, quality: "draft", effort }) };
    } catch {
      return null; // Too close to a corner to say which edge it's on.
    }
  };
  const worth = ({ output }: EntranceSuggestion) => (output.metrics.totalUnits > 0 ? (output.score ?? 0) : -1);
  const ranked = (list: (EntranceSuggestion | null)[]) => list.filter((s) => s !== null).sort((a, b) => worth(b) - worth(a));
  const all = ranked((places.length > 0 ? spread(places, MOST_PLACES) : candidateEntrances(boundary, MOST_PLACES)).map((p) => design(p, GLANCE)));
  const best = ranked([...all.slice(0, LOOK_AT).map((s) => design(s.entrance, LOOK)), ...all.slice(0, LOOK_AT)])[0];
  if (best) return best;
  // A shape nothing works on: the middle of the first edge, so there is always something to drag.
  const ring = geo.stripClosingDuplicate(boundary);
  const entrance: BNGPoint = places[0] ?? [(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2];
  return { entrance, output: generateLayout(boundary, entrance, { ...inputs, quality: "draft", effort: GLANCE }) };
}
