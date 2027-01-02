// Where the red line has a real road against it, worked out from the road
// shapes Ordnance Survey holds. Three questions: which stretches can homes
// face, where can the way in go, and how far is the way in from a road.

import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";

/**
 * How far from the kerb the red line can be and still count as on the road:
 * a pavement and a verge, which usually belong to the highway. It was 5m, and
 * two fields at Blakeney with 5.0 and 5.6m of verge came out as having no road.
 * On 22 pieces of land councils have set aside (2 January 2027) the road runs
 * up to 8m from the line, and side gardens start past 9m. "Usually" isn't
 * always: who owns the verge is a question for the highways officer.
 */
export const BESIDE_M = 8;
/** A road that only ends against the site (a stub left for it, say) gives a way in, not a street to face. */
const STREET_M = 15;
/** Road this far inside the line isn't just a line drawn over the kerb. */
const INSIDE_M = 3;
/** Too narrow a gap to bring a road in through. */
const WAY_IN_M = 4;
const STEP_M = 1;

type Stretch = [BNGPoint, BNGPoint];

export interface RoadsBeside {
  /** Stretches of the red line homes can face the road from. */
  streets: Stretch[];
  /** Places a way in would meet a road, best spread first. Where none touches the site, the closest places. */
  waysIn: BNGPoint[];
  /** The road really comes up to the red line at those places. */
  touches: boolean;
  /** Where the red line is near a road without touching it, nearest first: where a way in could go if the land between could be had. */
  nearly: BNGPoint[];
}

/** Two ways in off the same road have to be this far apart: Worcestershire asks for 60m between neighbouring junctions, Birmingham 40m, others less. */
const APART_M = 60;
/** Enough to choose from. */
const MOST_OTHERS = 4;

/** Where a second road could come in: the places furthest from the first and from each other. */
export function waysInBesides(first: BNGPoint, { waysIn, touches }: RoadsBeside): BNGPoint[] {
  const out: BNGPoint[] = [];
  const awayM = (p: BNGPoint) => Math.min(...[first, ...out].map((q) => geo.length(geo.sub(p, q))));
  while (touches && out.length < MOST_OTHERS) {
    const next = waysIn.reduce<BNGPoint | null>((a, b) => (a === null || awayM(b) > awayM(a) ? b : a), null);
    if (next === null || geo.length(geo.sub(next, first)) < APART_M || awayM(next) < 10) break;
    out.push(next);
  }
  return out;
}

interface Shape {
  rings: BNGPolygon[];
  box: [number, number, number, number];
}

const boxOf = (ring: BNGPolygon): Shape["box"] => {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const shapesOf = (roads: BNGPolygon[][]): Shape[] => roads.filter((r) => r[0]?.length >= 3).map((rings) => ({ rings, box: boxOf(rings[0]) }));
const on = (p: BNGPoint, { rings, box }: Shape) =>
  p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3] && geo.pointInPolygon(p, rings[0]) && !rings.slice(1).some((hole) => geo.pointInPolygon(p, hole));

export function roadsBeside(boundary: BNGPolygon, roads: BNGPolygon[][]): RoadsBeside {
  const all = shapesOf(roads);
  const outward = geo.signedArea(boundary) > 0 ? 1 : -1;
  const streets: Stretch[] = [];
  const waysIn: BNGPoint[] = [];
  boundary.forEach((a, i) => {
    const b = boundary[(i + 1) % boundary.length];
    const sideM = geo.length(geo.sub(b, a));
    if (sideM < WAY_IN_M) return;
    const u = geo.normalize(geo.sub(b, a));
    const out: BNGPoint = [u[1] * outward, -u[0] * outward];
    const [l, d, r, t] = boxOf([a, b]);
    const near = all.filter(({ box }) => box[0] <= r + BESIDE_M && box[2] >= l - BESIDE_M && box[1] <= t + BESIDE_M && box[3] >= d - BESIDE_M);
    if (near.length === 0) return;
    const steps = Math.max(1, Math.round(sideM / STEP_M));
    const at = (along: number) => geo.add(a, geo.scale(u, along));
    const roadAt = (along: number, outM: number) => {
      const p = geo.add(at(along), geo.scale(out, outM));
      return near.some((s) => on(p, s));
    };
    const touches = (along: number) => {
      // From just inside the line, as people draw it along the kerb and a little over.
      for (let x = -0.5; x <= BESIDE_M; x += 0.5) if (roadAt(along, x)) return true;
      return false;
    };
    for (const [s, e] of stretches(sideM, steps, touches)) {
      if (e - s < WAY_IN_M) continue;
      const n = Math.max(1, Math.round((e - s) / 12));
      for (let k = 0; k < n; k++) waysIn.push(at(s + ((k + 0.5) / n) * (e - s)));
    }
    // Where the road carries on into the site it crosses the line. There's nothing there to face.
    for (const [s, e] of stretches(sideM, steps, (along) => touches(along) && !roadAt(along, -INSIDE_M))) {
      if (e - s >= STREET_M || e - s >= sideM * 0.8) streets.push([s === 0 ? a : at(s), e === sideM ? b : at(e)]);
    }
  });
  return { streets, waysIn: waysIn.length > 0 ? waysIn : closest(boundary, all), touches: waysIn.length > 0, nearly: nearly(boundary, all) };
}

/** The parts of a side, from and to in metres, where `holds` is true. Tried once a metre, each try standing for the metre round it. */
function stretches(sideM: number, steps: number, holds: (along: number) => boolean): [number, number][] {
  const found: [number, number][] = [];
  let from: number | null = null;
  let last = 0;
  const end = () => {
    if (from !== null) found.push([Math.max(0, from - STEP_M / 2), Math.min(sideM, last + STEP_M / 2)]);
    from = null;
  };
  for (let k = 0; k < steps; k++) {
    const along = ((k + 0.5) / steps) * sideM;
    if (holds(along)) {
      from ??= along;
      last = along;
    } else if (from !== null && along - last > 2.5) end(); // A gap this small is a drain or a joint between two shapes.
  }
  end();
  return found;
}

/** How far a point is from the nearest road, 0 on it. */
export function metresToRoad(p: BNGPoint, roads: BNGPolygon[][]): number {
  return toNearest(p, shapesOf(roads));
}

function toNearest(p: BNGPoint, shapes: Shape[]): number {
  let best = Infinity;
  for (const s of shapes) {
    const away = Math.hypot(Math.max(s.box[0] - p[0], 0, p[0] - s.box[2]), Math.max(s.box[1] - p[1], 0, p[1] - s.box[3]));
    if (away >= best) continue;
    if (on(p, s)) return 0;
    for (const ring of s.rings) ring.forEach((a, i) => (best = Math.min(best, geo.distancePointToSegment(p, a, ring[(i + 1) % ring.length]))));
  }
  return best;
}

/** Further from a road than this and it's not a strip to buy, it's a field. */
const NEARLY_M = 80;
function nearly(boundary: BNGPolygon, shapes: Shape[]): BNGPoint[] {
  const places = boundary.flatMap((a, i) => {
    const b = boundary[(i + 1) % boundary.length];
    const n = Math.max(1, Math.round(geo.length(geo.sub(b, a)) / 10));
    return Array.from({ length: n }, (_, k) => {
      const p = geo.add(a, geo.scale(geo.sub(b, a), (k + 0.5) / n));
      return { p, m: toNearest(p, shapes) };
    });
  });
  const out: BNGPoint[] = [];
  for (const { p } of places.filter((x) => x.m > BESIDE_M && x.m <= NEARLY_M).sort((x, y) => x.m - y.m)) {
    if (out.length < 10 && out.every((q) => geo.length(geo.sub(p, q)) > 20)) out.push(p);
  }
  return out;
}

/** No road touches the site: the three places along the red line nearest to one. */
function closest(boundary: BNGPolygon, shapes: Shape[]): BNGPoint[] {
  const places = boundary.flatMap((a, i) => {
    const b = boundary[(i + 1) % boundary.length];
    const n = Math.max(1, Math.round(geo.length(geo.sub(b, a)) / 4));
    return Array.from({ length: n }, (_, k) => {
      const p = geo.add(a, geo.scale(geo.sub(b, a), (k + 0.5) / n));
      return { p, m: toNearest(p, shapes) };
    });
  });
  const nearest = Math.min(...places.map((x) => x.m));
  return nearest > 60 ? [] : places.filter((x) => x.m <= nearest + 3).sort((x, y) => x.m - y.m).slice(0, 3).map((x) => x.p);
}
