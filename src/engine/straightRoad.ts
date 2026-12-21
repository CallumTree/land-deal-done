// A starting point for dragging the road when the engine's own choice
// isn't one straight road: the longest road straight in from the entrance
// that breaks no rule and fits homes.

import { generateLayout } from "./generateLayout";
import * as geo from "./geometry";
import type { BNGPoint, BNGPolygon, EngineInputs } from "./types";

const STEP_M = 2;

export function straightRoadEnd(boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs): BNGPoint {
  const { normal } = geo.entranceEdgeFrame(boundary, entrance);
  const endAt = (lengthM: number) => geo.add(entrance, geo.scale(normal, lengthM));
  const reach = Math.max(...boundary.map((p) => geo.dot(geo.sub(p, entrance), normal)));
  let longestValid: BNGPoint | null = null;
  for (let lengthM = reach; lengthM > 0; lengthM -= STEP_M) {
    const { metrics } = generateLayout(boundary, entrance, { ...inputs, roadEnd: endAt(lengthM), quality: "full" });
    if (metrics.totalUnits > 0) return endAt(lengthM);
    if (metrics.zeroHomesCause !== "road-breaks-rule") longestValid ??= endAt(lengthM);
  }
  // Nothing works straight in: hand over a road anyway, shown in red with
  // its reason, so there is something to drag.
  return longestValid ?? endAt(reach / 2);
}
