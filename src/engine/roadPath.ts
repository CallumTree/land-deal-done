// The shape of roads placed by hand: a main road from the entrance, each
// road straight or with one smooth bend, and side roads starting anywhere
// along another road. Shared by the engine and the map, so the road under
// the user's finger is exactly the road the engine builds on.

import * as geo from "./geometry";
import type { BNGPoint, BNGPolygon, SideRoad } from "./types";

/** Longest straight piece used to draw a bend, m. */
const BEND_STEP_M = 2.5;

/** A road's centreline. `bend` is the point the middle of the road passes through; without one the road is straight. */
export function roadPath(start: BNGPoint, end: BNGPoint, bend?: BNGPoint | null): BNGPoint[] {
  if (!bend) return [start, end];
  // The quadratic curve through start, bend (halfway) and end.
  const control: BNGPoint = [2 * bend[0] - (start[0] + end[0]) / 2, 2 * bend[1] - (start[1] + end[1]) / 2];
  const roughLength = geo.length(geo.sub(bend, start)) + geo.length(geo.sub(end, bend));
  const steps = Math.min(80, Math.max(8, Math.ceil(roughLength / BEND_STEP_M)));
  return Array.from({ length: steps + 1 }, (_, i): BNGPoint => {
    if (i === 0) return start;
    if (i === steps) return end;
    const t = i / steps;
    const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
    return [a * start[0] + b * control[0] + c * end[0], a * start[1] + b * control[1] + c * end[1]];
  });
}

export function pathLength(path: BNGPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += geo.length(geo.sub(path[i], path[i - 1]));
  return total;
}

/** The point `distanceM` along a path and the direction of travel there. */
export function pathAt(path: BNGPoint[], distanceM: number): { point: BNGPoint; dir: BNGPoint } {
  let left = Math.max(0, distanceM);
  for (let i = 1; i < path.length; i++) {
    const step = geo.sub(path[i], path[i - 1]);
    const len = geo.length(step);
    if (len === 0) continue;
    if (left <= len || i === path.length - 1) {
      const dir = geo.scale(step, 1 / len);
      return { point: geo.add(path[i - 1], geo.scale(dir, Math.min(left, len))), dir };
    }
    left -= len;
  }
  return { point: path[0], dir: [0, 1] };
}

/** How far along a path (0 to 1) its nearest point to `p` is, and how far away. */
export function nearestOnPath(path: BNGPoint[], p: BNGPoint): { at: number; distanceM: number } {
  const total = pathLength(path) || 1;
  let along = 0;
  let best = { at: 0, distanceM: Infinity };
  for (let i = 1; i < path.length; i++) {
    const step = geo.sub(path[i], path[i - 1]);
    const len = geo.length(step);
    if (len === 0) continue;
    const t = Math.max(0, Math.min(1, geo.dot(geo.sub(p, path[i - 1]), step) / (len * len)));
    const distanceM = geo.length(geo.sub(p, geo.add(path[i - 1], geo.scale(step, t))));
    if (distanceM < best.distanceM) best = { at: (along + t * len) / total, distanceM };
    along += len;
  }
  return best;
}

export function distanceToPath(path: BNGPoint[], p: BNGPoint): number {
  // Written out long: the search asks this about every metre of every road.
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const ax = path[i - 1][0];
    const ay = path[i - 1][1];
    const ex = path[i][0] - ax;
    const ey = path[i][1] - ay;
    const px = p[0] - ax;
    const py = p[1] - ay;
    const lenSq = ex * ex + ey * ey;
    let t = lenSq === 0 ? 0 : (px * ex + py * ey) / lenSq;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - ex * t;
    const dy = py - ey * t;
    const sq = dx * dx + dy * dy;
    if (sq < best) best = sq;
  }
  return Math.sqrt(best);
}

/** The path shifted sideways: positive is left of travel, negative is right. */
export function offsetPath(path: BNGPoint[], offsetM: number): BNGPoint[] {
  const dirs = path.slice(1).map((p, i) => geo.normalize(geo.sub(p, path[i])));
  return path.map((p, i) => {
    const before = dirs[Math.max(0, i - 1)];
    const after = dirs[Math.min(dirs.length - 1, i)];
    const mid = geo.normalize(geo.add(before, after));
    const stretch = Math.max(0.2, geo.dot(mid, after)); // keeps the gap even through a joint
    return [p[0] - (mid[1] * offsetM) / stretch, p[1] + (mid[0] * offsetM) / stretch];
  });
}

/** The strip of land `widthM` wide centred on a path, or null for a road with no length. */
export function roadOutline(path: BNGPoint[], widthM: number): BNGPolygon | null {
  if (path.length < 2 || pathLength(path) < 1e-6) return null;
  return [...offsetPath(path, widthM / 2), ...offsetPath(path, -widthM / 2).reverse()];
}

/** Radius of the tightest part of a path, m; Infinity when straight. */
export function tightestRadius(path: BNGPoint[]): number {
  let tightest = Infinity;
  for (let i = 1; i < path.length - 1; i++) {
    const a = geo.sub(path[i], path[i - 1]);
    const b = geo.sub(path[i + 1], path[i]);
    const turn = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], geo.dot(a, b)));
    if (turn > 1e-6) tightest = Math.min(tightest, (geo.length(a) + geo.length(b)) / 2 / turn);
  }
  return tightest;
}

/** `SideRoad.from` for the road that starts at the second entrance rather than off another road. */
export const SECOND_ENTRANCE = -1;

/** Whether road `road` depends on road `on` for where it is: leaves it or runs into it, directly or by way of others. */
export function dependsOn(sideRoads: SideRoad[], road: number, on: number, seen = new Set<number>()): boolean {
  const s = sideRoads[road - 1];
  if (!s || seen.has(road)) return false;
  seen.add(road);
  return [s.from, ...(s.joins ? [s.joins.road] : [])].some((r) => r === on || (r > 0 && dependsOn(sideRoads, r, on, seen)));
}

/** Centrelines of the main road (first) and every side road, in order. */
export function layRoads(entrance: BNGPoint, end: BNGPoint, bend: BNGPoint | null | undefined, sideRoads: SideRoad[] = [], secondEntrance?: BNGPoint): BNGPoint[][] {
  const paths: BNGPoint[][] = [roadPath(entrance, end, bend)];
  const on = (road: number, at: number) => pathAt(lay(road), at * pathLength(lay(road))).point;
  // A road that runs into a later one has to wait for it, so each is laid when it's first needed.
  const lay = (road: number): BNGPoint[] => {
    const side = sideRoads[road - 1];
    if (paths[road] || !side) return paths[road] ?? paths[0];
    const start = side.from === SECOND_ENTRANCE && secondEntrance ? secondEntrance : on(Math.max(0, side.from), side.at);
    const far = side.joins && side.joins.road !== road && !dependsOn(sideRoads, side.joins.road, road) ? on(side.joins.road, side.joins.at) : side.end;
    return (paths[road] = roadPath(start, far, side.bend));
  };
  for (let i = 1; i <= sideRoads.length; i++) lay(i);
  return paths;
}
