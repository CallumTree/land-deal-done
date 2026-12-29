// What the roads do while one is being dragged. They never break: a road goes
// where the finger goes until something stops it, then slides along that as
// near to the finger as it can. Pure, so scripts/hand-roads-test.ts drags
// roads in exactly the way the map does.

import { clearanceMap, type Clearance } from "@/engine/clearance";
import * as geo from "@/engine/geometry";
import * as rules from "@/engine/rules";
import { dependsOn, nearestOnPath, pathAt, pathLength } from "@/engine/roadPath";
import { checkRoads, MIN_SIDE_ROAD_M } from "@/engine/userRoads";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { addSideRoad, handRoadPaths, JOIN_WITHIN_M, joinings, moveHandle, type HandRoads, type RoadHandle } from "./handRoads";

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
/** How far off square a road may leave another: what the rules allow, less a little so rounding can't undo it. */
const MOST_LEAN = ((90 - rules.MIN_JUNCTION_ANGLE_DEG - 2) * Math.PI) / 180;
/** And how much further round it may curve after that. Any more and it's better to start from further along. */
const MOST_CURVE = (50 * Math.PI) / 180;
/** Within reach, a road is only joined if the held one is heading for it, give or take this. Otherwise it has to be touched. */
const AHEAD = Math.cos((50 * Math.PI) / 180);
/** Checks made in one go when the road can't follow. Enough to round a corner, few enough for every frame. */
const MOST_CHECKS = 80;
const COMPASS = Array.from({ length: 8 }, (_, i): BNGPoint => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

/**
 * Checks roads exactly as the engine will, in its own frame: worked out any
 * other way, a road that only just fits here can only just fail there.
 */
function ruler(land: Land) {
  let frame: { entrance: BNGPoint; toLocal: (p: BNGPoint) => BNGPoint; site: BNGPolygon; nothingHere: BNGPolygon[]; clearance: Clearance } | null = null;
  return (r: HandRoads, still?: (road: number) => boolean) => {
    if (!frame || frame.entrance[0] !== r.entrance[0] || frame.entrance[1] !== r.entrance[1]) {
      const { toLocal } = geo.siteFrame(land.boundary, r.entrance);
      const site = land.boundary.map(toLocal);
      frame = { entrance: r.entrance, toLocal, site, nothingHere: land.nothingHere.map((z) => z.map(toLocal)), clearance: clearanceMap(site) };
    }
    const { toLocal, site, nothingHere, clearance } = frame;
    return checkRoads(handRoadPaths(r).map((path) => path.map(toLocal)), r.sideRoads, site, nothingHere, clearance, { still }).fault;
  };
}
export const breaksARule = (r: HandRoads, land: Land) => ruler(land)(r);

export interface Dragged {
  roads: HandRoads;
  /** What stops the road short of the finger, and how far short. null = it's there. */
  stop: { reason: string; shortM: number } | null;
}

/**
 * Take hold of a road. Call what comes back with each new position; it answers with the roads as they should be.
 * `joinWithinM`: how near another road an end has to come to run into it.
 */
export function holdRoad(base: HandRoads, grip: Grip, land: Land, joinWithinM = JOIN_WITHIN_M): (p: BNGPoint) => Dragged {
  const isNew = !("part" in grip);
  const road = isNew ? base.sideRoads.length + 1 : grip.road;
  const part = isNew ? "end" : grip.part;
  const paths = handRoadPaths(base);
  // A road that comes in from outside has none, whichever way in it uses.
  const parent = isNew ? paths[grip.from] : road > 0 ? (paths[base.sideRoads[road - 1].from] ?? null) : null;
  const put = (p: BNGPoint) => (isNew ? addSideRoad(base, grip.from, grip.at, p) : moveHandle(base, grip, p));
  const faultIn = ruler(land);
  let checks = 0;
  const check = (r: HandRoads) => {
    checks++;
    return faultIn(r, still);
  };
  const settle = (p: BNGPoint) => makeRoom(put(p), road, check);
  // Everything but the held road and those that leave it stays put, so it only has to be checked against them.
  const wasFine = !faultIn(base);
  const still = (i: number) => wasFine && i !== road && !dependsOn(base.sideRoads, i, road);

  /** Where the other roads just stop. */
  const loose = paths.flatMap((path, j) => (j === road || base.sideRoads[j - 1]?.joins || base.sideRoads.some((s) => (s.from === j && s.at > 0.999) || (s.joins?.road === j && s.joins.at > 0.999)) ? [] : [path[path.length - 1]]));

  /** The last place it worked: the hand can go anywhere, the road only from there. */
  let last: { at: BNGPoint; roads: HandRoads } | null = null;
  if (!isNew && wasFine) {
    const path = paths[road];
    const at = part === "start" ? path[0] : part === "end" ? path[path.length - 1] : pathAt(path, pathLength(path) / 2).point;
    last = { at, roads: base };
  }

  return (finger) => {
    const p = onTrack(finger);
    const to = (r: HandRoads | null, at = p): Dragged | null => {
      const roads = r && makeRoom(r, road, check);
      if (!roads) return null;
      last = { at, roads };
      return { roads, stop: null };
    };
    const firstOf = (list: HandRoads[]) => {
      for (const r of list) {
        const done = to(r);
        if (done) return done;
      }
      return null;
    };
    // A road right by the finger, or one the held road is heading for, is meant to be joined. One it's only passing isn't.
    const near = joinings(base, grip, p, joinWithinM).filter((r) => meant(r, p));
    const joined = firstOf([...near, ...near.slice(0, 2).flatMap(curved)]);
    if (joined) return joined;
    const squared = square(p);
    const there = (squared && to(put(squared), squared)) ?? to(put(p)) ?? firstOf(bending(p)) ?? firstOf(furtherAlong(p)) ?? firstOf(crossing(p));
    if (there) return there;
    const wanted = put(p);
    const reason = faultIn(wanted)?.reason ?? "";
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

  /** A straight road that would meet another too sharply may do it with a curve, the gentlest first. */
  function curved(r: HandRoads): HandRoads[] {
    if (road === 0 ? r.bend : r.sideRoads[road - 1].bend) return [];
    const [start, end] = handRoadPaths(r)[road];
    const middle = geo.scale(geo.add(start, end), 0.5);
    const across: BNGPoint = [start[1] - end[1], end[0] - start[0]];
    return [0.12, 0.2, 0.3, 0.42].flatMap((k) =>
      [k, -k].map((by) => {
        const bend = geo.add(middle, geo.scale(across, by)).map((v) => Math.round(v * 10) / 10) as BNGPoint;
        return road === 0 ? { ...r, bend } : { ...r, sideRoads: r.sideRoads.map((s, n) => (n === road - 1 ? { ...s, bend } : s)) };
      })
    );
  }

  /** Whether the road this one now runs into is where it was going. A dead end close by always is: two of them are asking to be joined. */
  function meant(r: HandRoads, p: BNGPoint): boolean {
    const path = handRoadPaths(r)[road];
    const end = path[path.length - 1];
    const off = geo.sub(end, p);
    const m = geo.length(off);
    if (m < JOIN_WITHIN_M) return true;
    if (m > joinWithinM) return false;
    return loose.some((q) => geo.length(geo.sub(q, end)) < 1) || geo.dot(geo.normalize(off), geo.normalize(geo.sub(p, path[0]))) > AHEAD;
  }

  /** Square to the road it leaves, on the side `p` is, and how far round from that `p` is. */
  function leaving(p: BNGPoint, at: number) {
    if (!parent || part !== "end") return null;
    const { point: start, dir } = pathAt(parent, at * pathLength(parent));
    const out = geo.sub(p, start);
    const side = geo.dot(out, [-dir[1], dir[0]]) < 0 ? -1 : 1;
    const square: BNGPoint = [-dir[1] * side, dir[0] * side];
    return { start, square, out, round: Math.atan2(square[0] * out[1] - square[1] * out[0], geo.dot(square, out)) };
  }

  /** To `p` by a curve that leaves as near to straight for it as the rules allow. */
  function bending(p: BNGPoint, at = isNew ? grip.at : (base.sideRoads[road - 1]?.at ?? 0)): HandRoads[] {
    const l = leaving(p, at);
    if (!l || Math.abs(l.round) > MOST_LEAN + MOST_CURVE) return [];
    const straight = isNew ? addSideRoad(base, grip.from, at, p) : put(p);
    const side = straight.sideRoads[road - 1];
    if (!side || side.joins) return [];
    return [MOST_LEAN, MOST_LEAN / 2, 0].flatMap((lean) => {
      if (Math.abs(l.round) <= lean) return [];
      const turned = lean * Math.sign(l.round);
      const way: BNGPoint = [l.square[0] * Math.cos(turned) - l.square[1] * Math.sin(turned), l.square[0] * Math.sin(turned) + l.square[1] * Math.cos(turned)];
      // As much of the turn after the middle as before it.
      const control = geo.add(l.start, geo.scale(way, geo.length(l.out) / (2 * Math.cos(Math.abs(l.round) - lean))));
      const bend = geo.add(geo.scale(control, 0.5), geo.scale(geo.add(l.start, p), 0.25)).map((v) => Math.round(v * 10) / 10) as BNGPoint;
      return [{ ...straight, sideRoads: straight.sideRoads.map((s, n) => (n === road - 1 ? { ...s, bend } : s)) }];
    });
  }

  /** A new road to `p` from the nearest place to where it was pulled from that it could leave: the end matters more than the start. */
  function furtherAlong(p: BNGPoint): HandRoads[] {
    if (!isNew) return [];
    const lengthM = pathLength(parent!);
    const { at, distanceM } = nearestOnPath(parent!, p);
    const back = Math.sign(grip.at - at) * distanceM * Math.tan(MOST_LEAN);
    const straight = [back, back / 2, 0].map((m) => addSideRoad(base, grip.from, Math.max(0, Math.min(1, at + m / lengthM)), p));
    // Something else leaves from there, or meets it. So from somewhere between the two, with a curve.
    return [...straight, ...[0.75, 0.5, 0.25, 0.1].flatMap((k) => bending(p, at + (grip.at - at) * k))];
  }

  /** Where another road is in the way, up to it. */
  function crossing(p: BNGPoint): HandRoads[] {
    if (part !== "end" || road === 0) return [];
    const [start] = isNew ? [pathAt(parent!, grip.at * pathLength(parent!)).point] : paths[road];
    let first: { point: BNGPoint; m: number } | null = null;
    paths.forEach((path, j) => {
      if (j === road || path === parent) return;
      for (let k = 1; k < path.length; k++) {
        const hit = geo.lineIntersection(start, p, path[k - 1], path[k]);
        if (!hit || geo.distancePointToSegment(hit, path[k - 1], path[k]) > 0.01 || geo.distancePointToSegment(hit, start, p) > 0.01) continue;
        const m = geo.length(geo.sub(hit, start));
        if (!first || m < first.m) first = { point: hit, m };
      }
    });
    if (!first) return [];
    const ways = joinings(base, grip, (first as { point: BNGPoint }).point, 1);
    return [...ways, ...ways.slice(0, 1).flatMap(curved)];
  }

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

/** The roads with any that leave the held one shortened to fit, or null when that isn't enough. One that joins two others can't be shortened, so it holds the road where it is. */
function makeRoom(roads: HandRoads, held: number, check: (r: HandRoads) => ReturnType<typeof breaksARule>): HandRoads | null {
  let fault = check(roads);
  while (fault) {
    const { road } = fault;
    if (road === held || !dependsOn(roads.sideRoads, road, held) || roads.sideRoads[road - 1].joins) return null;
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
