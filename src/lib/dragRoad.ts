// What the roads do while one is being dragged. They never break: a road goes
// where the finger goes until something stops it, then slides along that as
// near to the finger as it can. Pure, so scripts/hand-roads-test.ts drags
// roads in exactly the way the map does.

import { clearanceMap, type Clearance } from "@/engine/clearance";
import * as geo from "@/engine/geometry";
import { nearestOnPath, pathAt, pathLength } from "@/engine/roadPath";
import { checkRoads, MIN_SIDE_ROAD_M } from "@/engine/userRoads";
import type { BNGPoint, BNGPolygon, SideRoad } from "@/engine/types";
import { addSideRoad, handRoadPaths, moveHandle, type HandRoads, type RoadHandle } from "./handRoads";

export interface Land {
  boundary: BNGPolygon;
  /** Land roads can't cross. */
  nothingHere: BNGPolygon[];
}

/** A handle, or a new side road being pulled out of road `from`. */
export type Grip = RoadHandle | { from: number; at: number };

/** This near to square, it goes square: 4 degrees, and never a shift of more than 2.5m. */
const SQUARE = Math.tan((4 * Math.PI) / 180);
const SQUARE_M = 2.5;
/** Checks made in one go when the road can't follow. Enough to round a corner, few enough for every frame. */
const MOST_CHECKS = 80;
const COMPASS = Array.from({ length: 8 }, (_, i): BNGPoint => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

export const breaksARule = (r: HandRoads, land: Land, clearance?: Clearance, still?: (road: number) => boolean) =>
  checkRoads(handRoadPaths(r), r.sideRoads, land.boundary, land.nothingHere, clearance, still).fault;

export interface Dragged {
  roads: HandRoads;
  /** What stops the road short of the finger, and how far short. null = it's there. */
  stop: { reason: string; shortM: number } | null;
}

/** Take hold of a road. Call what comes back with each new position; it answers with the roads as they should be. */
export function holdRoad(base: HandRoads, grip: Grip, land: Land): (p: BNGPoint) => Dragged {
  const isNew = !("part" in grip);
  const road = isNew ? base.sideRoads.length + 1 : grip.road;
  const part = isNew ? "end" : grip.part;
  const paths = handRoadPaths(base);
  const parent = isNew ? paths[grip.from] : road > 0 ? paths[base.sideRoads[road - 1].from] : null;
  const put = (p: BNGPoint) => (isNew ? addSideRoad(base, grip.from, grip.at, p) : moveHandle(base, grip, p));
  const clearance = clearanceMap(land.boundary);
  let checks = 0;
  const check = (r: HandRoads) => {
    checks++;
    return breaksARule(r, land, clearance, still);
  };
  const settle = (p: BNGPoint) => makeRoom(put(p), road, check);
  // Everything but the held road and those that leave it stays put, so it only has to be checked against them.
  const wasFine = !breaksARule(base, land, clearance);
  const still = (i: number) => wasFine && i !== road && !leaves(base.sideRoads, i, road);

  /** The last place it worked: the hand can go anywhere, the road only from there. */
  let last: { at: BNGPoint; roads: HandRoads } | null = null;
  if (!isNew && wasFine) {
    const path = paths[road];
    const at = part === "start" ? path[0] : part === "end" ? path[path.length - 1] : pathAt(path, pathLength(path) / 2).point;
    last = { at, roads: base };
  }

  return (finger) => {
    const p = onTrack(finger);
    const squared = square(p);
    for (const at of [squared, p]) {
      const roads = at && settle(at);
      if (roads) {
        last = { at, roads };
        return { roads, stop: null };
      }
    }
    const wanted = put(p);
    const reason = breaksARule(wanted, land, clearance)?.reason ?? "";
    last ??= isNew ? shortest(finger) : null;
    if (!last) {
      // No room for a new road at all: leave things as they were.
      if (isNew) return { roads: base, stop: { reason, shortM: Infinity } };
      // Broken before it was touched, and still broken here: show it where the finger is, with the reason.
      return { roads: wanted, stop: null };
    }
    last = nearest(last, squared ?? p);
    const tidy = square(last.at);
    const tidied = tidy && settle(tidy);
    if (tidied) last = { at: tidy, roads: tidied };
    return { roads: last.roads, stop: { reason, shortM: geo.length(geo.sub(p, last.at)) } };
  };

  /** A start only moves along what it starts from. */
  function onTrack(p: BNGPoint): BNGPoint {
    if (part !== "start") return p;
    if (parent) return pathAt(parent, nearestOnPath(parent, p).at * pathLength(parent)).point;
    const ring = [...land.boundary, land.boundary[0]];
    return pathAt(ring, nearestOnPath(ring, p).at * pathLength(ring)).point;
  }

  /** The same place moved so the road leaves square, when it nearly does already. */
  function square(p: BNGPoint): BNGPoint | null {
    if (part === "middle" || (road === 0 ? base.bend : base.sideRoads[road - 1]?.bend)) return null;
    const path = isNew ? null : paths[road];
    const start = part === "start" ? p : isNew ? pathAt(parent!, grip.at * pathLength(parent!)).point : path![0];
    const end = part === "end" ? p : path![1];
    const side = parent ? null : geo.nearestEdgeIndex(land.boundary, start);
    const along = parent
      ? pathAt(parent, nearestOnPath(parent, start).at * pathLength(parent)).dir
      : geo.normalize(geo.sub(land.boundary[(side! + 1) % land.boundary.length], land.boundary[side!]));
    const out = geo.sub(end, start);
    const offM = geo.dot(out, along);
    if (Math.abs(offM) > Math.min(SQUARE_M, Math.abs(geo.length(out)) * SQUARE)) return null;
    return part === "end" ? geo.sub(p, geo.scale(along, offM)) : onTrack(geo.add(p, geo.scale(along, offM)));
  }

  /** A new side road starts as the shortest that fits, on the side it's being pulled to. */
  function shortest(finger: BNGPoint) {
    if (!isNew) return null;
    const { point, dir } = pathAt(parent!, grip.at * pathLength(parent!));
    const across: BNGPoint = [-dir[1], dir[0]];
    const way = geo.dot(geo.sub(finger, point), across) < 0 ? -1 : 1;
    for (const m of [MIN_SIDE_ROAD_M + 2, 16, 21, 30, 40]) {
      const at = geo.add(point, geo.scale(across, m * way));
      const roads = settle(at);
      if (roads) return { at, roads };
    }
    return null;
  }

  /** As near to `p` as it can get from where it was: straight there until something stops it, then feeling its way along that. */
  function nearest(from: { at: BNGPoint; roads: HandRoads }, p: BNGPoint) {
    let best = from;
    checks = 0;
    const attempt = (at: BNGPoint) => {
      const roads = settle(at);
      if (roads) best = { at, roads };
      return roads !== null;
    };
    const awayM = (at: BNGPoint) => geo.length(geo.sub(p, at));
    const goM = awayM(from.at);
    if (goM < 0.1) return best;
    for (let done = 0, step = 0.5; step * goM > 0.3 && checks < MOST_CHECKS; step /= 2) {
      if (attempt(geo.add(from.at, geo.scale(geo.sub(p, from.at), done + step)))) done += step;
    }
    for (let step = Math.min(12, goM); step > 0.15 && checks < MOST_CHECKS; ) {
      const here = best.at;
      const nearer = COMPASS.map((d) => onTrack(geo.add(here, geo.scale(d, step))))
        .filter((at) => awayM(at) < awayM(here) - 0.05)
        .sort((a, b) => awayM(a) - awayM(b));
      if (!nearer.some((at) => checks < MOST_CHECKS && attempt(at))) step /= 2;
    }
    return best;
  }
}

/** Whether `road` leaves `from`, directly or by way of others. */
const leaves = (sideRoads: SideRoad[], road: number, from: number): boolean => road > 0 && road <= sideRoads.length && (sideRoads[road - 1].from === from || leaves(sideRoads, sideRoads[road - 1].from, from));

/** The roads with any that leave the held one shortened to fit, or null when that isn't enough. */
function makeRoom(roads: HandRoads, held: number, check: (r: HandRoads) => ReturnType<typeof breaksARule>): HandRoads | null {
  let fault = check(roads);
  while (fault) {
    const { road } = fault;
    if (road === held || !leaves(roads.sideRoads, road, held)) return null;
    let shorter: HandRoads | null = null;
    for (const k of [0.9, 0.7, 0.5, 0.35]) {
      const [start] = handRoadPaths(roads)[road];
      const pull = (p: BNGPoint): BNGPoint => geo.add(start, geo.scale(geo.sub(p, start), k)).map((v) => Math.round(v * 10) / 10) as BNGPoint;
      const s = roads.sideRoads[road - 1];
      const tried: HandRoads = { ...roads, sideRoads: roads.sideRoads.map((x, i) => (i === road - 1 ? { ...s, end: pull(s.end), ...(s.bend && { bend: pull(s.bend) }) } : x)) };
      fault = check(tried);
      if (fault?.road === road) continue;
      shorter = tried;
      break;
    }
    if (!shorter) return null;
    roads = shorter;
  }
  return roads;
}
