// Keeps a design's roads when the land changes under them. While someone
// drags a corner of the site, the roads stay the shape they were and grow or
// shrink with the edge, so the layout moves with their hand instead of being
// redesigned from nothing on every frame.
//
// Any frame of reference works, as long as everything given is in the same one.

import * as geo from "./geometry";
import { layRoads, pathAt, pathLength, SECOND_ENTRANCE } from "./roadPath";
import { checkRoads, MIN_SIDE_ROAD_M } from "./userRoads";
import type { BNGPoint, BNGPolygon, SideRoad } from "./types";

interface Roads {
  end: BNGPoint;
  bend: BNGPoint | null;
  sideRoads: SideRoad[];
  /** Where the road from a second way in starts. It moves with the edge it's on. */
  second?: BNGPoint;
}

/** A road ending further than this from the edge was stopped for some other reason, so the edge moving doesn't stretch it. */
const REACHES_EDGE_M = 30;
/** Tried in this order: swing round a little before giving up length. */
const ADJUST = [1, 0.97, 0.93, 0.88, 0.82, 0.75, 0.66, 0.55, 0.43, 0.3].flatMap((k) => [0, 1.5, -1.5, 3, -3, 6, -6, 10, -10].map((deg) => ({ k, turn: (deg * Math.PI) / 180 })));

/** How far you can go from `from` along `dir` before crossing one of these outlines. 0 = never crosses. */
export function runTo(outlines: BNGPolygon[], from: BNGPoint, dir: BNGPoint): number {
  let hit = Infinity;
  const far = geo.add(from, dir);
  for (const ring of outlines) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const p = geo.lineIntersection(from, far, a, b);
      if (!p) continue;
      const d = geo.dot(geo.sub(p, from), dir);
      if (d > 1 && d < hit && geo.distancePointToSegment(p, a, b) < 1e-3) hit = d;
    }
  }
  return hit === Infinity ? 0 : hit;
}

/** Where an entrance goes when the edge it's on is moved: the same way along the same side. */
export function followEntrance(entrance: BNGPoint, was: BNGPolygon, now: BNGPolygon): BNGPoint {
  const on = (ring: BNGPolygon, i: number): { point: BNGPoint; t: number; offM: number } => {
    const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
    const side = geo.sub(b, a);
    const sq = geo.dot(side, side);
    const t = sq === 0 ? 0 : Math.max(0, Math.min(1, geo.dot(geo.sub(entrance, a), side) / sq));
    const point = geo.add(a, geo.scale(side, t));
    return { point, t, offM: geo.length(geo.sub(entrance, point)) };
  };
  const nearest = (ring: BNGPolygon) => ring.map((_, i) => ({ i, ...on(ring, i) })).reduce((x, y) => (y.offM < x.offM ? y : x));
  const { i, t } = nearest(was);
  // A corner added or taken away: the sides aren't the same ones any more.
  if (was.length !== now.length) return nearest(now).point;
  return geo.add(now[i], geo.scale(geo.sub(now[(i + 1) % now.length], now[i]), t));
}

/**
 * The same roads on changed land, or null when even the main road no longer
 * fits. Side roads that no longer fit are left out, with any roads off them.
 */
export function followRoads(
  was: Roads & { entrance: BNGPoint; boundary: BNGPolygon },
  now: { entrance: BNGPoint; boundary: BNGPolygon; nothingHere: BNGPolygon[] }
): Roads | null {
  const second = was.second && followEntrance(was.second, was.boundary, now.boundary);
  const oldPaths = layRoads(was.entrance, was.end, was.bend, was.sideRoads, was.second);
  const oldEdges = [was.boundary, ...now.nothingHere];
  const newEdges = [now.boundary, ...now.nothingHere];

  /** The old road, started from `start` and as long as the new land lets it be, times `k`. */
  const carry = (path: BNGPoint[], bend: BNGPoint | null, start: BNGPoint, moved: boolean, { k, turn }: (typeof ADJUST)[number]): { end: BNGPoint; bend: BNGPoint | null } => {
    const [from, end] = [path[0], path[path.length - 1]];
    const across = geo.sub(end, from);
    const lengthM = geo.length(across);
    // The entrance can be dragged about while the far end stays put. A side road moves as a whole.
    const to = moved ? geo.sub(end, start) : across;
    const dir = geo.rotateAround(geo.normalize(to), [0, 0], turn);
    const gapM = runTo(oldEdges, from, geo.normalize(across)) - lengthM;
    const roomM = runTo(newEdges, start, dir);
    const wantedM = moved ? geo.length(to) : lengthM;
    const reachM = gapM < REACHES_EDGE_M ? roomM - (gapM > 0 ? gapM : 0.5) : Math.min(wantedM, roomM - 0.5);
    const newM = (moved && geo.length(geo.sub(start, from)) > 0.05 ? Math.min(reachM, Math.max(wantedM, lengthM)) : reachM) * k;
    const size = newM / lengthM;
    if (!bend) return { end: geo.add(start, geo.scale(dir, newM)), bend: null };
    // Turn and stretch the bend with the line from start to end.
    const [c, s] = [geo.dot(across, dir) / lengthM, (across[0] * dir[1] - across[1] * dir[0]) / lengthM];
    const b = geo.sub(bend, from);
    return { end: geo.add(start, geo.scale(dir, newM)), bend: geo.add(start, geo.scale([b[0] * c - b[1] * s, b[0] * s + b[1] * c], size)) };
  };
  const fits = (r: Roads, turningLater = false) =>
    checkRoads(layRoads(now.entrance, r.end, r.bend, r.sideRoads, second), r.sideRoads, now.boundary, now.nothingHere, undefined, { turningLater }).fault === null;

  // A lorry may turn in a side road, so a road may only pass once its side roads are back on it.
  // Leave that check to the end, and start again without them to lean on if it fails.
  const all = rebuild(true);
  return all && fits(all) ? all : rebuild(false);

  function rebuild(turningLater: boolean): Roads | null {
    let roads: Roads | null = null;
    for (const how of ADJUST) {
      const tried: Roads = { ...carry(oldPaths[0], was.bend, now.entrance, true, how), sideRoads: [], ...(second && { second }) };
      if (fits(tried, turningLater)) {
        roads = tried;
        break;
      }
    }
    if (!roads) return null;

    const main = roads;
    /** The side roads kept so far, by where they were in the list. They call each other by their old numbers until they're all in. */
    const kept = new Map<number, SideRoad>();
    const isThere = (road: number) => road <= 0 || kept.has(road);
    /** The same roads in their old order, numbered as they now are. */
    const together = (): Roads => {
      const order = [...kept.keys()].sort((a, b) => a - b);
      const number = (road: number) => (road <= 0 ? road : order.indexOf(road) + 1);
      return {
        ...main,
        sideRoads: order.map((i) => {
          const { joins, ...road } = kept.get(i)!;
          return { ...road, from: number(road.from), ...(joins && { joins: { ...joins, road: number(joins.road) } }) };
        }),
      };
    };
    const add = (i: number, road: SideRoad): boolean => {
      kept.set(i, road);
      if (fits(together(), turningLater)) return true;
      kept.delete(i);
      return false;
    };
    const place = (i: number) => {
      const old = was.sideRoads[i - 1];
      const { from } = old;
      if (!isThere(from) || (from === SECOND_ENTRANCE && !second)) return;
      const sofar = together();
      const laid = layRoads(now.entrance, sofar.end, sofar.bend, sofar.sideRoads, second);
      const order = [...kept.keys()].sort((a, b) => a - b);
      const pathOf = (road: number) => laid[road <= 0 ? 0 : order.indexOf(road) + 1];
      /** Keep a junction's place on the ground, not its fraction, when the road it's on grows or shrinks. */
      const stays = (road: number, at: number, path: BNGPoint[]) => (at >= 0.999 ? 1 : Math.min(1, (at * pathLength(oldPaths[Math.max(0, road)])) / pathLength(path)));
      const parent = pathOf(from);
      const at = stays(from, old.at, parent);
      const start = from === SECOND_ENTRANCE ? second! : pathAt(parent, at * pathLength(parent)).point;
      const path = oldPaths[i];
      // Still running into the same road, if that's still there and it can.
      if (old.joins && isThere(old.joins.road)) {
        const into = pathOf(old.joins.road);
        const joins = { road: old.joins.road, at: stays(old.joins.road, old.joins.at, into) };
        const end = pathAt(into, joins.at * pathLength(into)).point;
        const moved = geo.scale(geo.add(geo.sub(start, path[0]), geo.sub(end, path[path.length - 1])), 0.5);
        if (add(i, { from, at, end, joins, ...(old.bend && { bend: geo.add(old.bend, moved) }) })) return;
      }
      for (const how of ADJUST) {
        const next: SideRoad = { from, at, ...bare(carry(path, old.bend ?? null, start, false, how)) };
        if (geo.length(geo.sub(next.end, start)) >= MIN_SIDE_ROAD_M && add(i, next)) return;
      }
    };
    // Each once the road it leaves and the one it runs into have had their turn: one that isn't there yet can't be run into, and
    // its end would only be in the way of it.
    const waiting = new Set(was.sideRoads.map((_, i) => i + 1));
    while (waiting.size > 0) {
      const ready = [...waiting].find((i) => !waiting.has(was.sideRoads[i - 1].from) && !waiting.has(was.sideRoads[i - 1].joins?.road ?? 0)) ?? [...waiting][0];
      waiting.delete(ready);
      place(ready);
    }
    roads = together();
    if (roads.second && !roads.sideRoads.some((s) => s.from === SECOND_ENTRANCE)) delete roads.second;
    return roads;
  }
}

const bare = ({ end, bend }: { end: BNGPoint; bend: BNGPoint | null }) => (bend ? { end, bend } : { end });
