import { clipToSite } from "./clip";
import { roadOutline } from "./roadPath";
import { bayWithPavement } from "./turningBay";
import type { BNGPolygon, LayoutResult } from "./types";

/**
 * The pavements to draw: a strip along both sides of every road, cut to the
 * site, and stopping at the carriageway, the turning bay, any plot and
 * any "Nothing here" land. Polygons with holes, first ring outermost.
 */
export function pavementPolygons(layout: LayoutResult, boundary: BNGPolygon, nothingHere: BNGPolygon[] = []): BNGPolygon[][] {
  const wide = [...layout.roads.map((r) => roadOutline(r.centerlineBng, r.widthM + 2 * r.pavementWidthM)).filter((p) => p !== null), ...(layout.turningHeadsBng ?? []).map(bayWithPavement)];
  const roads = layout.roads.map((r) => roadOutline(r.centerlineBng, r.widthM)).filter((p) => p !== null);
  const cut = [...roads, ...(layout.turningHeadsBng ?? []), ...nothingHere.filter((z) => z.length >= 3), ...layout.plots.map((p) => p.plotBng)];
  return clipToSite(wide, boundary, cut) ?? [];
}
