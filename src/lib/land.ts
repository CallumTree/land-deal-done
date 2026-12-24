import type { BNGPolygon } from "@/engine/types";

/** Is this the same piece of land with a corner or two moved, rather than somewhere else? */
export function sameLand(a: BNGPolygon, b: BNGPolygon): boolean {
  const corners = new Set(a.map(String));
  return b.filter((p) => corners.has(String(p))).length >= Math.min(a.length, b.length) / 2;
}
