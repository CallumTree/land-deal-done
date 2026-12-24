// The front page's plan, drawing itself once in the order a layout is made:
// the red line, the roads, the green, then the homes along each road.

import { pavementPolygons } from "@/engine/pavements";
import { roadOutline } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { greenShapes } from "@/map/greens";
import { extentOf } from "@/map/PlanSvg";
import { homeColour, LIGHT_MAP as c } from "@/map/palette";
import { ridge } from "@/map/ridge";

export function HeroPlan({ boundary, pond, layout, label, className }: { boundary: BNGPolygon; pond: BNGPolygon; layout: LayoutResult; label: string; className?: string }) {
  const e = extentOf(boundary);
  const at = ([x, y]: BNGPoint) => `${(x - e.minX).toFixed(1)} ${(e.maxY - y).toFixed(1)}`;
  const d = (ring: BNGPolygon) => `M${ring.map(at).join("L")}Z`;
  const roads = layout.roads.map((r) => roadOutline(r.centerlineBng, r.widthM)).filter((r) => r !== null);
  // Homes appear outwards from the entrance.
  const start = layout.roads[0].centerlineBng[0];
  const far = Math.hypot(e.width, e.height);
  const delay = (ring: BNGPolygon) => `${(1.5 + (Math.hypot(ring[0][0] - start[0], ring[0][1] - start[1]) / far) * 1.8).toFixed(2)}s`;
  return (
    <svg viewBox={`-5 -5 ${e.width + 10} ${e.height + 10}`} className={className} role="img" aria-label={label}>
      <path d={d(boundary)} fill={c.siteWash} />
      <g className="draw-in" style={{ animationDelay: "0.9s" }}>
        <path d={pavementPolygons(layout, boundary, [pond]).map((rings) => rings.map(d).join("")).join("")} fill={c.pavement} fillRule="evenodd" />
        <path d={[...roads, ...(layout.turningHeadsBng ?? [])].map(d).join("")} fill={c.road} />
      </g>
      <g className="draw-in" style={{ animationDelay: "1.3s" }}>
        <path d={greenShapes(layout).map(d).join("")} fill={c.green} />
        <path d={d(pond)} fill={c.keepClear} fillOpacity={0.25} stroke={c.keepClear} strokeWidth={0.5} strokeDasharray="2 1.5" />
      </g>
      {layout.plots.map((p) => {
        const r = ridge(p.footprintBng);
        return (
          <g key={p.id} className="draw-in" style={{ animationDelay: delay(p.plotBng) }}>
            <path d={d(p.plotBng)} fill={c.drive} stroke={c.plotLine} strokeWidth={0.2} />
            {p.gardenBng && <path d={d(p.gardenBng)} fill={c.garden} />}
            <path d={d(p.footprintBng)} fill={homeColour(c, p.houseType)} stroke={c.wall} strokeWidth={0.25} />
            {r && <path d={`M${at(r[0])}L${at(r[1])}`} stroke={c.wall} strokeWidth={0.2} />}
          </g>
        );
      })}
      <path d={d(boundary)} pathLength={1} className="red-line" fill="none" stroke={c.siteLine} strokeWidth={1.3} strokeLinejoin="round" />
    </svg>
  );
}
