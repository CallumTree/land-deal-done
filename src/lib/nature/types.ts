// The hedges, trees and ponds round a site, as /api/nature returns them.
// All National Grid metres.

import type { BNGPoint, BNGPolygon } from "@/engine/types";

/** How far a pond can be and still matter to newts (Natural England's advice to councils). */
export const PONDS_WITHIN_M = 500;

export interface Nature {
  status: "ok";
  hedges: BNGPoint[][];
  /** Woods, scrub and orchards. */
  trees: BNGPolygon[];
  /** Only what the map calls trees, each with its clearings: [outline, ...clearings]. */
  woods: BNGPolygon[][];
  ponds: BNGPolygon[];
}
export type NatureResponse = Nature | { status: "unavailable" };
