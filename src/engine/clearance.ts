// How far any point is inside (or, negative, outside) a polygon, looked up
// from a 1m grid. Only ever used to skip an exact test
// whose answer is already certain, so it changes speed, never results.

import type { BNGPoint, BNGPolygon } from "./types";

export interface Clearance {
  /** Certainly at least this far inside. */
  atLeast(p: BNGPoint): number;
  /** Certainly no further inside than this. */
  atMost(p: BNGPoint): number;
}

const CELL = 1;
/** Furthest a point can be from the middle of its cell. */
const SLACK = CELL * Math.SQRT1_2 + 1e-6;

export function clearanceMap(polygon: BNGPolygon): Clearance {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const x0 = Math.min(...xs) - 1;
  const y0 = Math.min(...ys) - 1;
  const w = Math.ceil((Math.max(...xs) + 1 - x0) / CELL);
  const h = Math.ceil((Math.max(...ys) + 1 - y0) / CELL);
  /** Filled in as squares are asked about: a single layout only ever looks at a few hundred of them. */
  const grid = new Float32Array(w * h).fill(NaN);
  const n = polygon.length;
  const measure = (i: number, j: number): number => {
    const x = x0 + (i + 0.5) * CELL;
    const y = y0 + (j + 0.5) * CELL;
    let sq = Infinity;
    let inside = false;
    for (let k = 0, l = n - 1; k < n; l = k++) {
      const ax = polygon[l][0];
      const ay = polygon[l][1];
      const bx = polygon[k][0];
      const by = polygon[k][1];
      const ex = bx - ax;
      const ey = by - ay;
      const px = x - ax;
      const py = y - ay;
      const lenSq = ex * ex + ey * ey;
      let t = lenSq === 0 ? 0 : (px * ex + py * ey) / lenSq;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - ex * t;
      const dy = py - ey * t;
      const d = dx * dx + dy * dy;
      if (d < sq) sq = d;
      if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
    }
    return (grid[j * w + i] = inside ? Math.sqrt(sq) : -Math.sqrt(sq));
  };
  const at = (p: BNGPoint, off: number): number => {
    const i = Math.floor((p[0] - x0) / CELL);
    const j = Math.floor((p[1] - y0) / CELL);
    if (i < 0 || j < 0 || i >= w || j >= h) return off;
    const known = grid[j * w + i];
    return known === known ? known : measure(i, j);
  };
  return {
    atLeast: (p) => at(p, -Infinity) - SLACK,
    atMost: (p) => at(p, -1) + SLACK,
  };
}
