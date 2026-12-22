// Editing roads placed by hand. Pure, so the page and scripts/road-test.ts
// move roads in exactly the same way.

import * as geo from "@/engine/geometry";
import { layRoads, nearestOnPath, pathAt, pathLength } from "@/engine/roadPath";
import { checkRoads } from "@/engine/userRoads";
import type { BNGPoint, BNGPolygon, LayoutResult, SideRoad } from "@/engine/types";

export interface HandRoads {
  entrance: BNGPoint;
  end: BNGPoint;
  bend: BNGPoint | null;
  sideRoads: SideRoad[];
}

/** A point on a road the user can hold. Road 0 is the main road, n the nth side road. */
export interface RoadHandle {
  road: number;
  part: "start" | "middle" | "end";
}

/** Most side roads one site can have. */
export const MAX_SIDE_ROADS = 6;

/** Snap to the 0.1m grid the share link stores. */
const snap = (p: BNGPoint): BNGPoint => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
/** `at` in whole thousandths, as the share link stores it. */
const snapAt = (at: number) => Math.round(at * 1000) / 1000;

export function handRoadPaths(r: HandRoads): BNGPoint[][] {
  return layRoads(r.entrance, r.end, r.bend, r.sideRoads);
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
    const moved: SideRoad =
      part === "end"
        ? { ...side, end: snap(p) }
        : part === "start"
          ? { ...side, at: snapAt(nearestOnPath(before[side.from], p).at) }
          : withBend(side, bendAt(p, start, end));
    next = { ...base, sideRoads: base.sideRoads.map((s, i) => (i === road - 1 ? moved : s)) };
  }
  // Side roads slide with the road they leave; their own bends keep their shape.
  const sideRoads = [...next.sideRoads];
  for (let i = 0; i < sideRoads.length; i++) {
    const bend = sideRoads[i].bend;
    if (!bend || (i === road - 1 && part === "middle")) continue;
    const was = before[i + 1];
    const start = layRoads(next.entrance, next.end, next.bend, sideRoads.slice(0, i + 1))[i + 1][0];
    sideRoads[i] = { ...sideRoads[i], bend: carryBend(bend, [was[0], was[was.length - 1]], [start, sideRoads[i].end]) };
  }
  return { ...next, sideRoads };
}

function withBend(side: SideRoad, bend: BNGPoint | null): SideRoad {
  return { from: side.from, at: side.at, end: side.end, ...(bend && { bend }) };
}

/** Add a side road leaving `from` at `at` and ending at `end`. */
export function addSideRoad(r: HandRoads, from: number, at: number, end: BNGPoint): HandRoads {
  return { ...r, sideRoads: [...r.sideRoads, { from, at: snapAt(at), end: snap(end) }] };
}

/** Remove a side road, and any that leave it. */
export function removeSideRoad(r: HandRoads, road: number): HandRoads {
  const newIndex = new Map([[0, 0]]);
  const sideRoads: SideRoad[] = [];
  r.sideRoads.forEach((s, i) => {
    const from = newIndex.get(s.from);
    if (i + 1 === road || from === undefined) return;
    sideRoads.push({ ...s, from });
    newIndex.set(i + 1, sideRoads.length);
  });
  return { ...r, sideRoads };
}

/** Ends to try, longest first, for a side road the user tapped but didn't drag: square to its road, either way. */
export function squareEnds(r: HandRoads, from: number, at: number): BNGPoint[] {
  const parent = handRoadPaths(r)[from];
  const { point, dir } = pathAt(parent, at * pathLength(parent));
  return [80, 65, 50, 40, 30, 20].flatMap((m) => [m, -m].map((d) => snap(geo.add(point, geo.scale([-dir[1], dir[0]], d)))));
}

/**
 * The engine's own straight road, ready to be taken over by hand, or null
 * if the layout isn't one straight road. It ends at the far side of its
 * turning circle; where that meets a slanted edge the end is pulled back
 * until the whole road is on site, so picking a road up never breaks it.
 */
export function takeOverRoad(layout: LayoutResult, entrance: BNGPoint, boundary: BNGPolygon, nothingHere: BNGPolygon[]): HandRoads | null {
  const line = layout.roads.length === 1 ? layout.roads[0].centerlineBng : null;
  const head = layout.turningHeadsBng?.[0];
  if (!line || !head) return null;
  const dir = geo.normalize(geo.sub(line[1], line[0]));
  // 0.1m in, so snapping to the grid can't push the circle off the site.
  const farM = Math.max(...head.map((p) => geo.dot(geo.sub(p, entrance), dir))) - 0.1;
  const upTo = (m: number): HandRoads => ({ entrance, end: snap(geo.add(entrance, geo.scale(dir, m))), bend: null, sideRoads: [] });
  for (let m = farM; m >= farM - 16; m -= 0.5) {
    if (!checkRoads(handRoadPaths(upTo(m)), [], boundary, nothingHere).fault) return upTo(m);
  }
  return upTo(farM);
}
