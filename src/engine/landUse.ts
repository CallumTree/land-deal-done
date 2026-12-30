import { clipToSite } from "./clip";
import * as geo from "./geometry";
import { roadOutline } from "./roadPath";
import { bayWithPavement } from "./turningBay";
import type { BNGPolygon, LayoutResult } from "./types";

/**
 * Share of the site (0 to 100) with no plot, road, pavement or turning
 * bay on it. Includes land kept clear and the strip held back round the
 * edge for open space. Null if it can't be worked out.
 */
export function unusedLandPercent(layout: LayoutResult, boundary: BNGPolygon): number | null {
  const siteM2 = geo.area(boundary);
  const roads = layout.roads.map((r) => roadOutline(r.centerlineBng, r.widthM + 2 * r.pavementWidthM)).filter((p) => p !== null);
  const paved = clipToSite([...roads, ...(layout.turningHeadsBng ?? []).map(bayWithPavement)], boundary);
  if (siteM2 <= 0 || !paved) return null;
  const pavedM2 = paved.reduce((sum, [outer, ...holes]) => sum + geo.area(outer) - holes.reduce((s, h) => s + geo.area(h), 0), 0);
  // Plots never overlap each other or a road, so their areas simply add up.
  const plotsM2 = layout.plots.reduce((s, p) => s + geo.area(p.plotBng), 0);
  return Math.max(0, Math.min(100, (1 - (pavedM2 + plotsM2) / siteM2) * 100));
}
