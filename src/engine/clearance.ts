// How far any point is inside (or, negative, outside) a polygon, looked up
// from a 1m grid worked out once. Only ever used to skip an exact test
// whose answer is already certain, so it changes speed, never results.

import * as geo from "./geometry";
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
  const grid = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const p: BNGPoint = [x0 + (i + 0.5) * CELL, y0 + (j + 0.5) * CELL];
      let sq = Infinity;
      for (let k = 0; k < polygon.length; k++) sq = Math.min(sq, geo.distanceSquaredPointToSegment(p, polygon[k], polygon[(k + 1) % polygon.length]));
      grid[j * w + i] = Math.sqrt(sq) * (geo.pointInPolygon(p, polygon) ? 1 : -1);
    }
  }
  const at = ([x, y]: BNGPoint): number | null => {
    const i = Math.floor((x - x0) / CELL);
    const j = Math.floor((y - y0) / CELL);
    return i < 0 || j < 0 || i >= w || j >= h ? null : grid[j * w + i];
  };
  return {
    atLeast: (p) => (at(p) ?? -Infinity) - SLACK,
    atMost: (p) => (at(p) ?? -1) + SLACK,
  };
}
