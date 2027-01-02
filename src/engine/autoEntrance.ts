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
/** Places this close are the same way in, a few steps along. */
const SAME_M = 25;
/**
 * Fewer homes a hectare than this, and a glance has probably missed the way
 * in: land that only meets a road at the end of a long strip takes more
 * finding. Found 2 January 2027 on a field in Blakeney that got 3 homes where
 * 80 fit.
 */
const TOO_FEW_PER_HA = 12;
const LOOK_HARD = { tries: 1200, timeBudgetMs: 900 };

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

/**
 * `places`: where a road meets the site (lib/roads/besideRoad.ts). None = look all round.
 * `nearly`: where one comes close, nearest first, for when next to nothing fits from any of those.
 */
export function suggestEntrance(boundary: BNGPolygon, inputs: EngineInputs, places: BNGPoint[] = [], nearly: BNGPoint[] = []): EntranceSuggestion {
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
  /** The best of each, no two of them the same way in. */
  const apart = all.reduce<EntranceSuggestion[]>((kept, s) => (kept.every((k) => geo.length(geo.sub(k.entrance, s.entrance)) > SAME_M) ? [...kept, s] : kept), []).slice(0, LOOK_AT);
  // Where a few metres either way is all there is to choose, look at the nearest ones to the best instead.
  const closer = [...apart, ...all.filter((s) => !apart.includes(s))].slice(0, LOOK_AT);
  let [best] = ranked([...closer.map((s) => design(s.entrance, LOOK)), ...closer]);
  const plenty = Math.min((geo.area(boundary) / 10_000) * TOO_FEW_PER_HA, inputs.aim?.homes ?? Infinity);
  if (best && best.output.metrics.totalUnits < plenty) [best] = ranked([...apart.map((s) => design(s.entrance, LOOK_HARD)), best]);
  // Next to nothing from anywhere a road reaches: there's a strip of somebody else's land to buy or cross. Design it as if they
  // had, and the app says how far short of a road the way in is.
  const homes = best?.output.metrics.totalUnits ?? 0;
  if (places.length > 0 && homes < plenty / 3) {
    const near = nearly.flatMap((p) => design(p, LOOK) ?? []);
    const most = Math.max(...near.map((s) => s.output.metrics.totalUnits), 0);
    // The shortest strip that gets most of what any of them would.
    const shortest = near.find((s) => s.output.metrics.totalUnits >= most * 0.7);
    const other = most > homes * 3 ? shortest! : suggestEntrance(boundary, inputs);
    if (other.output.metrics.totalUnits > homes * 3) return other;
  }
  if (best) return best;
  // A shape nothing works on: the middle of the first edge, so there is always something to drag.
  const ring = geo.stripClosingDuplicate(boundary);
  const entrance: BNGPoint = places[0] ?? [(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2];
  return { entrance, output: generateLayout(boundary, entrance, { ...inputs, quality: "draft", effort: GLANCE }) };
}
