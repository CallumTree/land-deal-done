import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { BNGPoint, BNGPolygon } from "./types";

/**
 * The part of `shapes`, merged together, that is on site and outside every
 * `cut` shape. Polygons with holes, first ring outermost. Null if it can't
 * be worked out (a boundary that crosses itself mid-drag).
 *
 * polygon-clipping can fail on nearly-touching edges at the size of
 * national grid coordinates, so this works from a nearby origin on a
 * rounded grid, and tries a coarser one before giving up.
 */
export function clipToSite(shapes: BNGPolygon[], boundary: BNGPolygon, cut: BNGPolygon[] = []): BNGPolygon[][] | null {
  if (shapes.length === 0 || boundary.length < 3) return [];
  const [e, n] = boundary[0];
  for (const grid of [1000, 317, 100]) {
    const near = (ring: BNGPolygon): Polygon => {
      const pts = ring.map((p): BNGPoint => [Math.round((p[0] - e) * grid) / grid, Math.round((p[1] - n) * grid) / grid]);
      return [[...pts, pts[0]]];
    };
    try {
      let out: MultiPolygon = polygonClipping.intersection(polygonClipping.union(near(shapes[0]), ...shapes.slice(1).map(near)), near(boundary));
      if (cut.length > 0 && out.length > 0) out = polygonClipping.difference(out, ...cut.map(near));
      return out.map((poly) => poly.map((ring) => ring.map((p): BNGPoint => [p[0] + e, p[1] + n])));
    } catch {
      // try the next grid
    }
  }
  return null;
}
