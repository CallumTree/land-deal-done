// Contour lines across a site, from the ground's own squares: each square's
// edges are asked where they cross each height (marching squares).

import { heightAt, type Ground } from "@/engine/ground";
import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";

export interface Contour {
  z: number;
  lines: [BNGPoint, BNGPoint][];
}

/** Metres between lines: as close as they can be without running together. */
export function contourStep(fallM: number): number {
  return [0.5, 1, 2, 5, 10].find((s) => fallM / s <= 24) ?? 20;
}

export function contoursIn(g: Ground, site: BNGPolygon, stepM: number): Contour[] {
  const cell = Math.max(g.stepM, 4);
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [w, s] = [Math.min(...xs), Math.min(...ys)];
  const cols = Math.ceil((Math.max(...xs) - w) / cell);
  const rows = Math.ceil((Math.max(...ys) - s) / cell);
  const at = (i: number, j: number): BNGPoint => [w + i * cell, s + j * cell];
  const z = Array.from({ length: (cols + 1) * (rows + 1) }, (_, k) => heightAt(g, at(k % (cols + 1), Math.floor(k / (cols + 1)))));
  const found = new Map<number, [BNGPoint, BNGPoint][]>();
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const corners: [BNGPoint, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [at(a, b), z[b * (cols + 1) + a]]);
      const heights = corners.map((c) => c[1]);
      for (let level = Math.ceil(Math.min(...heights) / stepM) * stepM; level < Math.max(...heights); level += stepM) {
        const cuts: BNGPoint[] = [];
        corners.forEach(([p, a], k) => {
          const [q, b] = corners[(k + 1) % 4];
          if (a < level !== b < level) cuts.push(geo.add(p, geo.scale(geo.sub(q, p), (level - a) / (b - a))));
        });
        for (let k = 0; k + 1 < cuts.length; k += 2) {
          if (!geo.pointInPolygon(geo.scale(geo.add(cuts[k], cuts[k + 1]), 0.5), site)) continue;
          const key = Math.round(level * 10) / 10;
          (found.get(key) ?? found.set(key, []).get(key)!).push([cuts[k], cuts[k + 1]]);
        }
      }
    }
  }
  return [...found].sort((a, b) => a[0] - b[0]).map(([level, lines]) => ({ z: level, lines }));
}

/** Where to write a contour's height: the piece of it nearest a line up the middle of the site. */
export function labelAt({ lines }: Contour, from: BNGPoint, to: BNGPoint): BNGPoint {
  let best = lines[0];
  let least = Infinity;
  for (const l of lines) {
    const d = geo.distancePointToSegment(geo.scale(geo.add(l[0], l[1]), 0.5), from, to);
    if (d < least) [best, least] = [l, d];
  }
  return geo.scale(geo.add(best[0], best[1]), 0.5);
}
