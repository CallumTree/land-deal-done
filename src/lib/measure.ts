// The tightest spots on a layout, measured off the finished shapes: how far
// apart, and exactly where. The rules on screen, the tape measure on the plan
// and the planning pack all read these.

import * as geo from "@/engine/geometry";
import * as rules from "@/engine/rules";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { frameOf } from "@/map/drawing/homes";

export const middle = (r: BNGPolygon): BNGPoint => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
const sides = (r: BNGPolygon) => r.map((a, i) => [a, r[(i + 1) % r.length]] as const);
/** Never rounded up: 20.98 is not 21. */
export const metres = (n: number, places = 1) => `${(Math.floor(n * 10 ** places + 1e-6) / 10 ** places).toFixed(places)} m`;

function onto(p: BNGPoint, a: BNGPoint, b: BNGPoint): BNGPoint {
  const ab = geo.sub(b, a);
  const k = Math.max(0, Math.min(1, geo.dot(geo.sub(p, a), ab) / (geo.dot(ab, ab) || 1)));
  return geo.add(a, geo.scale(ab, k));
}

export interface Gap {
  a: BNGPoint;
  b: BNGPoint;
  m: number;
}
/** The shortest line from one shape to another. Where they run side by side it's taken halfway along. */
function between(p: BNGPolygon, q: BNGPolygon): Gap {
  const all: Gap[] = [];
  const add = (a: BNGPoint, b: BNGPoint) => all.push({ a, b, m: geo.length(geo.sub(b, a)) });
  for (const [a, b] of sides(q)) for (const v of p) add(v, onto(v, a, b));
  for (const [a, b] of sides(p)) for (const v of q) add(onto(v, a, b), v);
  const m = Math.min(...all.map((g) => g.m));
  const near = all.filter((g) => g.m < m + 0.02);
  const half = (k: "a" | "b") => middle(near.map((g) => g[k]));
  const mid = { a: half("a"), b: half("b") };
  // Halfway between the ends of a level stretch is only on both shapes when it really is level.
  const long = geo.length(geo.sub(mid.b, mid.a));
  return Math.abs(long - m) < 0.03 ? { ...mid, m } : near[0];
}

/** The nearest two homes that back onto each other. Null when none do. */
export function nearestBacks(layout: LayoutResult): (Gap & { homes: [string, string] }) | null {
  const all = layout.plots.map((p) => ({ id: p.id, f: frameOf(p), house: p.footprintBng }));
  let best: (Gap & { homes: [string, string] }) | null = null;
  for (const { id, f, house } of all) {
    // Measured as the rule is: straight out from the back wall, to whatever part of the next house is in the way.
    const measuredFrom = (p: BNGPoint): BNGPoint => [geo.dot(geo.sub(p, f.at(0, 0)), f.u), geo.dot(geo.sub(p, f.at(0, 0)), f.v)];
    const across = house.map((p) => measuredFrom(p)[0]);
    const [from, to] = [Math.min(...across), Math.max(...across)];
    for (const other of all) {
      if (other.id === id || geo.dot(f.v, other.f.v) > -0.7) continue;
      const seen = within(other.house.map(measuredFrom), from, to);
      const nearest = Math.min(...seen.map((p) => p[1]));
      const m = nearest - f.houseBackM;
      // Further apart than 60m and they aren't neighbours over a back fence.
      if (seen.length === 0 || m <= 0 || m >= Math.min(60, best?.m ?? Infinity)) continue;
      // Where the two run level, halfway along.
      const level = seen.filter((p) => p[1] < nearest + 0.02).map((p) => p[0]);
      const x = (Math.min(...level) + Math.max(...level)) / 2;
      best = { a: f.at(x, f.houseBackM), b: f.at(x, nearest), m, homes: [id, other.id] };
    }
  }
  return best;
}

/** The part of a convex shape between two values of x. */
function within(shape: BNGPolygon, from: number, to: number): BNGPolygon {
  const cut = (ring: BNGPolygon, keep: (x: number) => boolean, at: number) =>
    ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const crossing: BNGPolygon = keep(p[0]) !== keep(q[0]) ? [[at, p[1] + ((q[1] - p[1]) * (at - p[0])) / (q[0] - p[0])]] : [];
      return keep(p[0]) ? [p, ...crossing] : crossing;
    });
  return cut(cut(shape, (x) => x >= from, from), (x) => x <= to, to);
}

/** The home nearest the red line, and the gap. */
export function nearestToEdge(layout: LayoutResult, site: BNGPolygon): Gap & { home: string } {
  let best: (Gap & { home: string }) | null = null;
  for (const p of layout.plots)
    for (const v of p.footprintBng)
      for (const [a, b] of sides(site)) {
        const q = onto(v, a, b);
        const m = geo.length(geo.sub(q, v));
        if (!best || m < best.m) best = { a: v, b: q, m, home: p.id };
      }
  return best!;
}

/** From the pavement to the back wall, for the home where that's furthest: how far a hose has to go. */
export function furthestBack(layout: LayoutResult): Gap & { home: string } {
  const far = layout.plots.map((p) => ({ p, f: frameOf(p) })).reduce((x, y) => (y.f.houseBackM > x.f.houseBackM ? y : x));
  const half = far.f.widthM / 2;
  return { a: far.f.at(half, -rules.PAVEMENT_WIDTH_M), b: far.f.at(half, far.f.houseBackM), m: far.f.houseBackM + rules.PAVEMENT_WIDTH_M, home: far.p.id };
}

export function shortestGarden(layout: LayoutResult): Gap & { home: string } {
  const deep = (f: ReturnType<typeof frameOf>) => f.depthM - f.houseBackM;
  const short = layout.plots.map((p) => ({ p, f: frameOf(p) })).reduce((x, y) => (deep(y.f) < deep(x.f) - 0.005 ? y : x));
  // To one side, clear of the plot number.
  const x = short.f.widthM * 0.22;
  return { a: short.f.at(x, short.f.houseBackM), b: short.f.at(x, short.f.depthM), m: deep(short.f), home: short.p.id };
}
