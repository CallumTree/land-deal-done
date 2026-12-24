// The site as a picture: the report's plan, the front page and the small
// pictures of each design. Same data and colours as the map.

import { pavementPolygons } from "@/engine/pavements";
import { roadOutline } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { greenShapes } from "./greens";
import { homeColour, type MapPalette } from "./palette";
import { ridge } from "./ridge";
import type { MapZone } from "./SiteCanvas";

interface PlanProps {
  boundary: BNGPolygon;
  layout: LayoutResult;
  zones?: MapZone[];
  palette: MapPalette;
  /** Land shown round the site, m. */
  marginM?: number;
  /** Show exactly this much land, centred on the site, m. For plans drawn to scale. */
  frameM?: { width: number; height: number };
  /** Base map underneath: an image and the square of land it covers. */
  ground?: { src: string; sizeM: number } | null;
  className?: string;
  label: string;
}

export function extentOf(points: BNGPolygon) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY, centre: [(minX + maxX) / 2, (minY + maxY) / 2] as BNGPoint };
}

export function PlanSvg({ boundary, layout, zones = [], palette: c, marginM = 6, frameM, ground, className, label }: PlanProps) {
  const e = extentOf(boundary);
  // SVG counts down the page, the National Grid counts up.
  const at = ([x, y]: BNGPoint) => `${(x - e.minX).toFixed(2)} ${(e.maxY - y).toFixed(2)}`;
  const d = (ring: BNGPolygon) => `M${ring.map(at).join("L")}Z`;
  const all = (rings: BNGPolygon[]) => rings.map(d).join("");
  const { width, height } = frameM ?? { width: e.width + 2 * marginM, height: e.height + 2 * marginM };
  const byColour = new Map<string, BNGPolygon[]>();
  for (const p of layout.plots) {
    const colour = homeColour(c, p.houseType);
    byColour.set(colour, [...(byColour.get(colour) ?? []), p.footprintBng]);
  }
  const roads = layout.roads.map((r) => roadOutline(r.centerlineBng, r.widthM)).filter((r) => r !== null);
  const ridges = layout.plots.map((p) => ridge(p.footprintBng)).filter((r) => r !== null);
  return (
    <svg viewBox={`${(e.width - width) / 2} ${(e.height - height) / 2} ${width} ${height}`} className={className} role="img" aria-label={label}>
      {ground && <image href={ground.src} x={e.width / 2 - ground.sizeM / 2} y={e.height / 2 - ground.sizeM / 2} width={ground.sizeM} height={ground.sizeM} />}
      <path d={d(boundary)} fill={c.siteWash} />
      <path d={all(greenShapes(layout))} fill={c.green} />
      <path d={pavementPolygons(layout, boundary, zones.map((z) => z.polygon)).map(all).join("")} fill={c.pavement} fillRule="evenodd" />
      <path d={all([...roads, ...(layout.turningHeadsBng ?? [])])} fill={c.road} />
      <path d={all(layout.plots.map((p) => p.plotBng))} fill={c.drive} stroke={c.plotLine} strokeWidth={0.25} />
      <path d={all(layout.plots.map((p) => p.gardenBng).filter((g) => g !== null))} fill={c.garden} />
      {[...byColour].map(([colour, rings]) => (
        <path key={colour} d={all(rings)} fill={colour} stroke={c.wall} strokeWidth={0.25} />
      ))}
      <path d={all(layout.plots.map((p) => p.garageBng).filter((g) => g !== undefined))} fill={c.garage} stroke={c.wall} strokeWidth={0.2} />
      <path d={ridges.map(([a, b]) => `M${at(a)}L${at(b)}`).join("")} stroke={c.wall} strokeWidth={0.2} />
      {zones.map((z, i) => (
        <path key={i} d={d(z.polygon)} fill={c.keepClear} fillOpacity={z.bars === "everything" ? 0.35 : 0.18} stroke={c.keepClear} strokeWidth={0.4} strokeDasharray="2 1.5" />
      ))}
      <path d={d(boundary)} fill="none" stroke={c.siteLine} strokeWidth={Math.max(0.8, e.width / 260)} strokeLinejoin="round" />
    </svg>
  );
}

/** A design at a glance: the site and its roads. */
export function RoadsSvg({ boundary, roads, palette: c, className }: { boundary: BNGPolygon; roads: BNGPoint[][]; palette: MapPalette; className?: string }) {
  const e = extentOf(boundary);
  const at = ([x, y]: BNGPoint) => `${(x - e.minX).toFixed(1)} ${(e.maxY - y).toFixed(1)}`;
  const span = Math.max(e.width, e.height);
  const pad = span * 0.05;
  return (
    <svg viewBox={`${-pad} ${-pad} ${e.width + 2 * pad} ${e.height + 2 * pad}`} className={className} aria-hidden>
      <path d={`M${boundary.map(at).join("L")}Z`} fill={c.garden} stroke={c.siteLine} strokeWidth={span * 0.022} strokeLinejoin="round" />
      <path d={roads.map((r) => `M${r.map(at).join("L")}`).join("")} fill="none" stroke={c.road} strokeWidth={span * 0.06} strokeLinecap="round" strokeLinejoin="round" />
      <path d={roads.map((r) => `M${r.map(at).join("L")}`).join("")} fill="none" stroke={c.handleRim} strokeWidth={span * 0.035} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
