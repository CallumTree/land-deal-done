// Editing roads placed by hand. Pure, so the page and scripts/road-test.ts
// move roads in exactly the same way.

import * as geo from "@/engine/geometry";
import { layRoads, nearestOnPath, pathAt, pathLength, SECOND_ENTRANCE } from "@/engine/roadPath";
import { PAST_JUNCTION_M } from "@/engine/rules";
import type { BNGPoint, RoadPlan, SideRoad } from "@/engine/types";

export interface HandRoads {
  entrance: BNGPoint;
  end: BNGPoint;
  bend: BNGPoint | null;
  sideRoads: SideRoad[];
  /** Where the road from a second way in starts, when there is one. */
  second?: BNGPoint | null;
}

/** A point on a road the user can hold. Road 0 is the main road, n the nth side road. */
export interface RoadHandle {
  road: number;
  part: "start" | "middle" | "end";
}

export { MAX_SIDE_ROADS } from "@/engine/designer";

/** Snap to the 0.1m grid the share link stores. */
const snap = (p: BNGPoint): BNGPoint => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
/** `at` in whole thousandths, as the share link stores it. */
const snapAt = (at: number) => Math.round(at * 1000) / 1000;

export function handRoadPaths(r: HandRoads): BNGPoint[][] {
  return layRoads(r.entrance, r.end, r.bend, r.sideRoads, r.second ?? undefined);
}

/** Let go this near another road, a road's end joins it. */
export const JOIN_WITHIN_M = 7;

/** Whether road `road` depends on road `on`: leaves it or runs into it, directly or by way of others. */
export const dependsOn = (sideRoads: SideRoad[], road: number, on: number): boolean => {
  const s = sideRoads[road - 1];
  return s !== undefined && [s.from, s.joins?.road ?? 0].some((r) => r === on || (r > 0 && dependsOn(sideRoads, r, on)));
};

/** The road the end of side road `road` would join if it was let go at `p`, or null. Not the one it leaves, nor any that depend on it. */
function joinAt(sideRoads: SideRoad[], paths: BNGPoint[][], road: number, from: number, p: BNGPoint): SideRoad["joins"] | null {
  let best: { road: number; at: number; m: number } | null = null;
  paths.forEach((path, j) => {
    if (j === road || j === from || dependsOn(sideRoads, j, road)) return;
    const { at, distanceM } = nearestOnPath(path, p);
    if (distanceM < JOIN_WITHIN_M && (!best || distanceM < best.m)) best = { road: j, at, m: distanceM };
  });
  if (!best) return null;
  const { road: j, at } = best as { road: number; at: number };
  // Near the end of a road, right at the end of it: a stub sticking out past the junction is no use to anybody.
  return { road: j, at: (1 - at) * pathLength(paths[j]) < PAST_JUNCTION_M ? 1 : snapAt(at) };
}

/** `end` of every road that joins another, where that road puts it. */
function withEnds(r: HandRoads): HandRoads {
  if (!r.sideRoads.some((s) => s.joins)) return r;
  const paths = handRoadPaths(r);
  return { ...r, sideRoads: r.sideRoads.map((s, i) => (s.joins ? { ...s, end: snap(paths[i + 1][paths[i + 1].length - 1]) } : s)) };
}

/** A bend keeps its shape when either end of its road moves. */
function carryBend(bend: BNGPoint, from: [BNGPoint, BNGPoint], to: [BNGPoint, BNGPoint]): BNGPoint {
  const a = geo.sub(from[1], from[0]);
  const b = geo.sub(to[1], to[0]);
  const lenSq = geo.dot(a, a);
  if (lenSq < 1e-6) return bend;
  const cos = geo.dot(a, b) / lenSq;
  const sin = (a[0] * b[1] - a[1] * b[0]) / lenSq;
  const p = geo.sub(bend, from[0]);
  return snap(geo.add(to[0], [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos]));
}

/** Where a dragged middle puts the bend, or null when it is as good as straight. */
function bendAt(p: BNGPoint, start: BNGPoint, end: BNGPoint): BNGPoint | null {
  const straightM = Math.max(1.5, geo.length(geo.sub(end, start)) * 0.02);
  const middle = geo.scale(geo.add(start, end), 0.5);
  return geo.length(geo.sub(p, middle)) < straightM ? null : snap(p);
}

/** `base` with one handle moved to `p`. Always give the roads as they were when the drag began, so rounding never builds up. */
export function moveHandle(base: HandRoads, { road, part }: RoadHandle, p: BNGPoint): HandRoads {
  const before = handRoadPaths(base);
  const start = before[road][0];
  const end = before[road][before[road].length - 1];
  let next: HandRoads;
  if (road === 0) {
    if (part === "middle") next = { ...base, bend: bendAt(p, start, end) };
    else next = part === "start" ? { ...base, entrance: snap(p) } : { ...base, end: snap(p) };
    if (part !== "middle" && base.bend) next.bend = carryBend(base.bend, [start, end], [next.entrance, next.end]);
  } else {
    const side = base.sideRoads[road - 1];
    if (part === "start" && side.from === SECOND_ENTRANCE) {
      const second = snap(p);
      return withEnds({ ...base, second, sideRoads: base.sideRoads.map((s, i) => (i === road - 1 && s.bend ? { ...s, bend: carryBend(s.bend, [start, end], [second, end]) } : s)) });
    }
    const { joins: _, ...free } = side;
    const joins = part === "end" ? joinAt(base.sideRoads, before, road, side.from, p) : null;
    const moved: SideRoad =
      part === "end"
        ? { ...free, end: joins ? pathAt(before[joins.road], joins.at * pathLength(before[joins.road])).point : snap(p), ...(joins && { joins }) }
        : part === "start"
          ? { ...side, at: snapAt(nearestOnPath(before[side.from], p).at) }
          : withBend(side, bendAt(p, start, end));
    next = { ...base, sideRoads: base.sideRoads.map((s, i) => (i === road - 1 ? moved : s)) };
  }
  // Pulling a road longer or shorter doesn't slide the roads that leave it: they keep their distance from the end that stays put.
  const sideRoads = [...next.sideRoads];
  if (part !== "middle") {
    const longer = pathLength(before[road]) / Math.max(1, pathLength(handRoadPaths(next)[road]));
    const kept = (at: number) => (at >= 0.999 ? at : snapAt(Math.max(0, Math.min(1, part === "end" ? at * longer : 1 - (1 - at) * longer))));
    sideRoads.forEach((s, i) => {
      if (s.from === road) sideRoads[i] = { ...s, at: kept(s.at) };
      if (s.joins?.road === road) sideRoads[i] = { ...sideRoads[i], joins: { road, at: kept(s.joins.at) } };
    });
  }
  // Their own bends keep their shape.
  for (let i = 0; i < sideRoads.length; i++) {
    const bend = sideRoads[i].bend;
    if (!bend || (i === road - 1 && part === "middle")) continue;
    const was = before[i + 1];
    const now = handRoadPaths({ ...next, sideRoads })[i + 1];
    sideRoads[i] = { ...sideRoads[i], bend: carryBend(bend, [was[0], was[was.length - 1]], [now[0], now[now.length - 1]]) };
  }
  return withEnds({ ...next, sideRoads });
}

function withBend(side: SideRoad, bend: BNGPoint | null): SideRoad {
  return { from: side.from, at: side.at, end: side.end, ...(bend && { bend }), ...(side.joins && { joins: side.joins }) };
}

/** Add a side road leaving `from` at `at` and ending at `end`, or joining whatever road is there. */
export function addSideRoad(r: HandRoads, from: number, at: number, end: BNGPoint): HandRoads {
  const joins = joinAt(r.sideRoads, handRoadPaths(r), r.sideRoads.length + 1, from, end);
  return withEnds({ ...r, sideRoads: [...r.sideRoads, { from, at: snapAt(at), end: snap(end), ...(joins && { joins }) }] });
}

/** Remove a side road, and any that leave it. One that ran into it stops where it was. */
export function removeSideRoad(r: HandRoads, road: number): HandRoads {
  const newIndex = new Map([[0, 0], [SECOND_ENTRANCE, SECOND_ENTRANCE]]);
  const sideRoads: SideRoad[] = [];
  r.sideRoads.forEach((s, i) => {
    const from = newIndex.get(s.from);
    if (i + 1 === road || from === undefined) return;
    sideRoads.push({ ...s, from });
    newIndex.set(i + 1, sideRoads.length);
  });
  return {
    ...r,
    ...(r.second && { second: sideRoads.some((s) => s.from === SECOND_ENTRANCE) ? r.second : null }),
    sideRoads: sideRoads.map(({ joins, ...s }) => (joins && newIndex.has(joins.road) ? { ...s, joins: { ...joins, road: newIndex.get(joins.road)! } } : s)),
  };
}

/** Ends to try, longest first, for a side road the user tapped but didn't drag: square to its road, either way. */
export function squareEnds(r: HandRoads, from: number, at: number): BNGPoint[] {
  const parent = handRoadPaths(r)[from];
  const { point, dir } = pathAt(parent, at * pathLength(parent));
  return [80, 65, 50, 40, 30, 20].flatMap((m) => [m, -m].map((d) => snap(geo.add(point, geo.scale([-dir[1], dir[0]], d)))));
}

/** A design of the engine's own, ready to be dragged. */
export function fromPlan(entrance: BNGPoint, plan: RoadPlan): HandRoads {
  return { entrance, end: plan.roadEnd, bend: plan.roadBend ?? null, sideRoads: plan.sideRoads ?? [], second: plan.secondEntrance ?? null };
}
