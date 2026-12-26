import * as geo from "@/engine/geometry";
import type { BNGPolygon, LayoutResult } from "@/engine/types";

/** Slivers bigger than this are really separate pieces of green. */
const SLIVER_M2 = 60;

/**
 * The green as it would be laid. The engine makes it from a rectangle and
 * whole plots left empty beside it, which leaves thin gaps between them:
 * open land too, but drawn as gaps they look like the teeth of a comb.
 */
export function greenShapes(layout: LayoutResult): BNGPolygon[] {
  // All wound the same way, so one drawn over another adds to it and never cuts a hole.
  const greens = (layout.greensBng ?? []).map(geo.ensureCCW);
  const joins: BNGPolygon[] = [];
  greens.forEach((a, i) =>
    greens.slice(i + 1).forEach((b) => {
      const round = hull([...a, ...b]);
      if (geo.area(round) - geo.area(a) - geo.area(b) < SLIVER_M2 && geo.minDistanceBetweenPolygons(a, b) < 4) joins.push(round);
    })
  );
  return [...greens, ...joins];
}

export function hull(points: BNGPolygon): BNGPolygon {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (ps: BNGPolygon) => {
    const out: BNGPolygon = [];
    for (const p of ps) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
