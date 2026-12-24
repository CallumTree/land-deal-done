import type { BNGPoint, BNGPolygon } from "@/engine/types";

/** The roof ridge of a four-cornered home: along its longer side, down the middle. */
export function ridge(footprint: BNGPolygon): BNGPoint[] | null {
  if (footprint.length < 4) return null;
  const [a, b, c, d] = footprint;
  const mid = (p: BNGPoint, q: BNGPoint): BNGPoint => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) >= Math.hypot(c[0] - b[0], c[1] - b[1]);
  return long ? [mid(d, a), mid(b, c)] : [mid(a, b), mid(c, d)];
}
