import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { BNGPoint, BNGPolygon, LayoutResult } from "./types";

const closed = (ring: BNGPolygon): BNGPolygon => [...ring, ring[0]];

function strip([a, b]: BNGPoint[], halfWidthM: number): Polygon | null {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-6) return null;
  const nx = (-(b[1] - a[1]) / len) * halfWidthM;
  const ny = ((b[0] - a[0]) / len) * halfWidthM;
  return [closed([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]])];
}

/**
 * The pavements to draw: a strip along both sides of every road, cut to the
 * site, and stopping at the carriageway, the turning circle, any plot and
 * any "Nothing here" land. Polygons with holes, first ring outermost.
 */
export function pavementPolygons(layout: LayoutResult, boundary: BNGPolygon, nothingHere: BNGPolygon[] = []): BNGPolygon[][] {
  const wide: Polygon[] = [];
  const cut: Polygon[] = [];
  for (const r of layout.roads) {
    const outer = strip(r.centerlineBng, r.widthM / 2 + r.pavementWidthM);
    const road = strip(r.centerlineBng, r.widthM / 2);
    if (outer && road) {
      wide.push(outer);
      cut.push(road);
    }
  }
  if (wide.length === 0 || boundary.length < 3) return [];
  if (layout.turningHeadBng) cut.push([closed(layout.turningHeadBng)]);
  for (const zone of [...nothingHere, ...layout.plots.map((p) => p.plotBng)]) if (zone.length >= 3) cut.push([closed(zone)]);
  try {
    const onSite: MultiPolygon = polygonClipping.intersection(polygonClipping.union(wide[0], ...wide.slice(1)), [closed(boundary)]);
    return onSite.length ? (polygonClipping.difference(onSite, ...cut) as BNGPolygon[][]) : [];
  } catch {
    return []; // a boundary that crosses itself mid-drag
  }
}
