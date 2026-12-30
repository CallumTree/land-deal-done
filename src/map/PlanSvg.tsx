// The site as a picture: the report's plan, the front page and the small
// pictures of each design. The same drawing as the map.

import { useMemo, type ReactNode } from "react";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { labelsAt, svgParts } from "./drawing/paint";
import { drawSite } from "./drawing/siteDrawing";
import { styleFor, type Look } from "./drawing/styles";
import { mapPalette, type MapPalette } from "./palette";
import { CAPS } from "./planLayer";
import type { MapZone } from "./SiteCanvas";

const NO_ZONES: MapZone[] = [];

interface PlanProps {
  boundary: BNGPolygon;
  /** null shows the red line and the map under it, nothing else. */
  layout: LayoutResult | null;
  zones?: MapZone[];
  look?: Look;
  /** How big it will be shown, metres for each pixel. Smaller means more detail. */
  mPerPx: number;
  /** Thickness of the red line, m. */
  lineM?: number;
  /** Land shown round the site, m. */
  marginM?: number;
  /** Show exactly this much land, centred on the site, m. For plans drawn to scale. */
  frameM?: { width: number; height: number };
  /** Base map underneath: an image and the square of land it covers. */
  ground?: { src: string; sizeM: number } | null;
  /** Leave out the plot numbers and the green's name. */
  unlabelled?: boolean;
  /** Anything to draw on top. `xy` puts a place on the site onto the drawing, which is in metres. */
  children?: (xy: (p: BNGPoint) => [number, number]) => ReactNode;
  className?: string;
  label: string;
}

export function extentOf(points: BNGPolygon) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY, centre: [(minX + maxX) / 2, (minY + maxY) / 2] as BNGPoint };
}

export function PlanSvg({ boundary, layout, zones = NO_ZONES, look = "colour", mPerPx, lineM = 2.2 * mPerPx, marginM = 6, frameM, ground, unlabelled, children, className, label }: PlanProps) {
  const e = extentOf(boundary);
  const c = mapPalette("light");
  const style = styleFor(look, "light");
  const { drawing, parts } = useMemo(() => {
    const drawing = drawSite({ boundary, layout, zones });
    return { drawing, parts: svgParts(drawing, style, mPerPx, [Math.min(...boundary.map((p) => p[0])), Math.max(...boundary.map((p) => p[1]))]) };
  }, [boundary, layout, zones, style, mPerPx]);
  // SVG counts down the page, the National Grid counts up.
  const at = ([x, y]: BNGPoint) => `${(x - e.minX).toFixed(2)} ${(e.maxY - y).toFixed(2)}`;
  const d = (ring: BNGPolygon) => `M${ring.map(at).join("L")}Z`;
  const { width, height } = frameM ?? { width: e.width + 2 * marginM, height: e.height + 2 * marginM };
  return (
    <svg viewBox={`${(e.width - width) / 2} ${(e.height - height) / 2} ${width} ${height}`} className={className} role="img" aria-label={label} strokeLinejoin="round" strokeLinecap="round">
      {ground && <image href={ground.src} x={e.width / 2 - ground.sizeM / 2} y={e.height / 2 - ground.sizeM / 2} width={ground.sizeM} height={ground.sizeM} />}
      {layout && parts.map((p) => (
        <path key={p.role} d={p.d} fill={p.fill} fillRule={p.evenOdd ? "evenodd" : undefined} stroke={p.stroke} strokeWidth={p.strokeWidth} />
      ))}
      {zones.map((z, i) => (
        <path key={i} d={d(z.polygon)} fill={c.keepClear} fillOpacity={z.bars === "everything" ? 0.35 : 0.18} stroke={c.keepClear} strokeWidth={0.4} strokeDasharray="2 1.5" />
      ))}
      <path d={d(boundary)} fill="none" stroke={c.siteLine} strokeWidth={lineM} />
      {!unlabelled && labelsAt(drawing, mPerPx).map((l, i) => {
        const s = style.label[l.kind];
        return (
          <text key={i} x={(l.at[0] - e.minX).toFixed(2)} y={(e.maxY - l.at[1]).toFixed(2)} fontSize={(l.sizeM / CAPS).toFixed(2)} fontWeight={s.weight} textAnchor="middle" dominantBaseline="central" fill={s.ink} stroke={s.halo} strokeWidth={(l.sizeM * 0.3).toFixed(2)} paintOrder="stroke">
            {l.text}
          </text>
        );
      })}
      {children?.(([x, y]) => [x - e.minX, e.maxY - y])}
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
