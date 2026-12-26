// Slices through the site: the ground as it is, the ground as it would be,
// and the homes and roads the slice goes through. One runs down the slope
// and one across it, each where it meets the most homes.

import * as geo from "@/engine/geometry";
import type { Levels } from "@/engine/levels";
import { STOREYS } from "@/engine/rules";
import { distanceToPath } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { plotNumbers } from "@/map/drawing/siteDrawing";

const STEP_M = 0.5;
/** Shown past the red line at each end. */
const PAST_M = 8;
/** Floor to ceiling and the floor above, and a usual roof's rise. The engine knows storeys, not heights, so homes are shown as an outline. */
export const STOREY_M = 2.7;
export const ROOF_M = 2.6;

export interface Section {
  name: string;
  from: BNGPoint;
  to: BNGPoint;
  /** Metres along it, and the height of the ground there before and after. */
  points: { at: number; was: number; now: number }[];
  /** Where it crosses the red line. */
  edges: number[];
  homes: { no: number; from: number; to: number; pad: number; floor: number; storeys: number }[];
  roads: { from: number; to: number }[];
  low: number;
  high: number;
}

/** Which way the land falls: the slope of the flat sheet that fits it best. */
export function fallOf(site: BNGPolygon, ground: (p: BNGPoint) => number): BNGPoint | null {
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const step = Math.max(2, Math.hypot(x1 - x0, y1 - y0) / 40);
  const at: { x: number; y: number; z: number }[] = [];
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (geo.pointInPolygon([x, y], site)) at.push({ x, y, z: ground([x, y]) });
  if (at.length < 4) return null;
  const mean = (k: "x" | "y" | "z") => at.reduce((s, p) => s + p[k], 0) / at.length;
  const [mx, my, mz] = [mean("x"), mean("y"), mean("z")];
  let [xx, xy, yy, xz, yz] = [0, 0, 0, 0, 0];
  for (const p of at) {
    const [x, y, z] = [p.x - mx, p.y - my, p.z - mz];
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xz += x * z;
    yz += y * z;
  }
  const d = xx * yy - xy * xy;
  if (Math.abs(d) < 1e-6) return null;
  const g: BNGPoint = [(xz * yy - yz * xy) / d, (yz * xx - xz * xy) / d];
  // Under 1 in 200 there's no way it falls worth following.
  return geo.length(g) < 0.005 ? null : geo.normalize(g);
}

/** How far along a line it crosses a shape's edges. */
function crossings(from: BNGPoint, to: BNGPoint, ring: BNGPolygon): number[] {
  const long = geo.length(geo.sub(to, from));
  const u = geo.scale(geo.sub(to, from), 1 / long);
  const n: BNGPoint = [-u[1], u[0]];
  const out: number[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const [da, db] = [geo.dot(geo.sub(a, from), n), geo.dot(geo.sub(b, from), n)];
    if (da >= 0 === db >= 0) return;
    const p = geo.add(a, geo.scale(geo.sub(b, a), da / (da - db)));
    const at = geo.dot(geo.sub(p, from), u);
    if (at >= 0 && at <= long) out.push(at);
  });
  return out.sort((a, b) => a - b);
}

function longestSide(site: BNGPolygon): BNGPoint {
  let best: BNGPoint = [1, 0];
  site.forEach((a, i) => {
    const v = geo.sub(site[(i + 1) % site.length], a);
    if (geo.length(v) > geo.length(best)) best = v;
  });
  return geo.normalize(best);
}

export function sectionsOf(site: BNGPolygon, layout: LayoutResult, ground: (p: BNGPoint) => number, levels: Levels): Section[] {
  const down = fallOf(site, ground) ?? longestSide(site);
  const numbers = plotNumbers(layout);
  return [down, [-down[1], down[0]] as BNGPoint].map((dir, i) => {
    // Left to right on the page is the way a map is read: west to east, or north to south.
    const u: BNGPoint = dir[0] < -0.01 || (Math.abs(dir[0]) <= 0.01 && dir[1] > 0) ? geo.scale(dir, -1) : dir;
    const n: BNGPoint = [-u[1], u[0]];
    const offs = site.map((p) => geo.dot(p, n));
    const alongs = site.map((p) => geo.dot(p, u));
    const [lo, hi, s0, s1] = [Math.min(...offs), Math.max(...offs), Math.min(...alongs), Math.max(...alongs)];
    const at = (s: number, o: number): BNGPoint => geo.add(geo.scale(u, s), geo.scale(n, o));
    let best = { o: (lo + hi) / 2, score: -1 };
    for (let k = 1; k < 24; k++) {
      const o = lo + ((hi - lo) * k) / 24;
      const cuts = crossings(at(s0 - 1, o), at(s1 + 1, o), site);
      if (cuts.length < 2) continue;
      const homes = layout.plots.filter((p) => crossings(at(s0 - 1, o), at(s1 + 1, o), p.footprintBng).length > 1).length;
      const score = homes + (cuts[cuts.length - 1] - cuts[0]) / 40;
      if (score > best.score) best = { o, score };
    }
    const cuts = crossings(at(s0 - 1, best.o), at(s1 + 1, best.o), site);
    const [a, b] = cuts.length > 1 ? [cuts[0], cuts[cuts.length - 1]] : [0, s1 - s0];
    return slice("AB"[i], at(s0 - 1 + a - PAST_M, best.o), at(s0 - 1 + b + PAST_M, best.o), site, layout, ground, levels, numbers);
  });
}

function slice(name: string, from: BNGPoint, to: BNGPoint, site: BNGPolygon, layout: LayoutResult, ground: (p: BNGPoint) => number, levels: Levels, numbers: Map<string, number>): Section {
  const long = geo.length(geo.sub(to, from));
  const u = geo.scale(geo.sub(to, from), 1 / long);
  const count = Math.ceil(long / STEP_M);
  const points = Array.from({ length: count + 1 }, (_, k) => {
    const at = (k / count) * long;
    const p = geo.add(from, geo.scale(u, at));
    return { at, was: ground(p), now: geo.pointInPolygon(p, site) ? levels.surface(p) : ground(p) };
  });
  const levelOf = new Map(levels.homes.map((h) => [h.id, h]));
  const homes = layout.plots
    .flatMap((p) => {
      const c = crossings(from, to, p.footprintBng);
      const l = levelOf.get(p.id);
      return c.length > 1 && l && c[c.length - 1] - c[0] > 0.5 ? [{ no: numbers.get(p.id)!, from: c[0], to: c[c.length - 1], pad: l.pad, floor: l.floor, storeys: STOREYS[p.houseType] }] : [];
    })
    .sort((a, b) => a.from - b.from);
  const roads: Section["roads"] = [];
  const onRoad = (at: number) => layout.roads.some((r) => distanceToPath(r.centerlineBng, geo.add(from, geo.scale(u, at))) <= r.widthM / 2);
  /** The kerb between a place on the road and one off it. */
  const kerb = (on: number, off: number) => {
    for (let k = 0; k < 8; k++) {
      const mid = (on + off) / 2;
      if (onRoad(mid)) on = mid;
      else off = mid;
    }
    return on;
  };
  let was = false;
  points.forEach(({ at }, k) => {
    const is = onRoad(at);
    if (is && !was) roads.push({ from: k > 0 ? kerb(at, points[k - 1].at) : at, to: at });
    if (is) roads[roads.length - 1].to = at;
    if (!is && was) roads[roads.length - 1].to = kerb(points[k - 1].at, at);
    was = is;
  });
  const tops = homes.map((h) => h.floor + h.storeys * STOREY_M + ROOF_M);
  return { name, from, to, points, edges: crossings(from, to, site), homes, roads, low: Math.min(...points.map((p) => Math.min(p.was, p.now))), high: Math.max(...points.map((p) => Math.max(p.was, p.now)), ...tops) };
}

/** A length of road at one slope, for writing on a drawing. */
export interface Grade {
  road: number;
  from: number;
  to: number;
  /** Rise over its length: minus is downhill, away from the entrance. */
  rise: number;
}
/** The road's slopes in lengths of about `everyM`. */
export function gradesOf(levels: Levels, everyM = 20): Grade[] {
  return levels.roads.flatMap(({ stations }, road) => {
    const total = stations[stations.length - 1].at;
    const n = Math.max(1, Math.round(total / everyM));
    const zAt = (at: number) => {
      const k = Math.max(1, stations.findIndex((s) => s.at >= at - 1e-6));
      const [a, b] = [stations[k - 1], stations[k]];
      return a.z + ((b.z - a.z) * (at - a.at)) / Math.max(1e-6, b.at - a.at);
    };
    return Array.from({ length: n }, (_, i) => {
      const [from, to] = [(i / n) * total, ((i + 1) / n) * total];
      return { road, from, to, rise: (zAt(to) - zAt(from)) / Math.max(1e-6, to - from) };
    });
  });
}
