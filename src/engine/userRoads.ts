// Homes along any set of roads, designed by the engine or placed by hand:
// a main road and side roads, straight or bent. Works from the road shapes alone,
// so every home is tested against every road, turning bay, keep-clear
// zone and other home, whatever angle they meet at.
//
// Everything here is in the engine's local frame.

import * as geo from "./geometry";
import * as rules from "./rules";
import { distanceToPath, nearestOnPath, offsetPath, pathAt, pathLength, roadOutline, SECOND_ENTRANCE, tightestRadius } from "./roadPath";
import type { Clearance } from "./clearance";
import type { MixShare } from "./mixPlan";
import { leaveOpenSpace, regroup, type OpenSpaceRule } from "./openSpace";
import { BAY, BAY_WITH_PAVEMENT_M2, bayLine, baysOn, bayWithPavement, LEAST_DEAD_END_M } from "./turningBay";
import type { BNGPoint, BNGPolygon, HouseTypeId, SideRoad } from "./types";

const HALF_ROAD = rules.ROAD_WIDTH_M / 2;
/** Road centreline to the front of a plot. */
const PLOT_FRONT = HALF_ROAD + rules.PAVEMENT_WIDTH_M;
/** Places tried for each turning bay: either side of the road, near its end, then a little further back. */
const HEAD_CHOICES = 4;
/** A straight terrace on a bend leaves its ends set back; no home may be set back more than this behind the pavement. */
export const MAX_SET_BACK_M = 1;
/** Shortest side road worth building: clear of the road it leaves, with room for one narrow home. */
export const MIN_SIDE_ROAD_M = 10;

// ---------------------------------------------------------------- rules

export interface RoadFault {
  road: number;
  reason: string;
}

export interface CheckedRoads {
  fault: RoadFault | null;
  /** Every place each road's turning bay could go; null = the road is short enough not to need one. */
  headChoices: (BNGPolygon[] | null)[];
}

/**
 * The stretches of each road that are part of a way round: a loop, or a way
 * through from one entrance to the other. A lorry there never has to turn
 * round. It just keeps going.
 */
function waysRound(sideRoads: SideRoad[]): [number, number][][] {
  const round: [number, number][][] = [[], ...sideRoads.map((): [number, number][] => [])];
  /** From a spot on a road back to the way in: each road on the way, and how far along it. */
  const back = (road: number, at: number): [number, number][] => {
    const out: [number, number][] = [];
    while (road !== SECOND_ENTRANCE) {
      out.push([road, at]);
      if (road === 0) break;
      ({ from: road, at } = sideRoads[road - 1]);
    }
    return out;
  };
  sideRoads.forEach(({ from, at, joins }, i) => {
    if (!joins) return;
    const [a, b] = [back(from, at), back(joins.road, joins.at)];
    round[i + 1].push([0, 1]);
    // Up to the first road the two ways back have in common. With none, they come in at different entrances.
    const met = a.findIndex(([r]) => b.some(([q]) => q === r));
    const met2 = met < 0 ? -1 : b.findIndex(([q]) => q === a[met][0]);
    for (const [r, m] of [...(met < 0 ? a : a.slice(0, met)), ...(met < 0 ? b : b.slice(0, met2))]) round[r].push([0, m]);
    if (met >= 0) round[a[met][0]].push([Math.min(a[met][1], b[met2][1]), Math.max(a[met][1], b[met2][1])]);
  });
  return round;
}

/**
 * Which roads need a turning bay at the end. Vehicles may reverse up to
 * 20m (Manual for Streets 6.7.2), measured from the kerb of the last place
 * they can turn: a way round, a side road, or for a side road the road it
 * leaves.
 */
export function deadEnds(sideRoads: SideRoad[], paths: BNGPoint[][]): boolean[] {
  const round = sideRoads.some((s) => s.joins) ? waysRound(sideRoads) : null;
  const lengths = paths.map(pathLength);
  /** Where along road `i` a lorry can turn in a side road: one at least as long as a turning bay. */
  const turnsOn = (i: number): number[] => [
    ...sideRoads.flatMap((s, k) => (s.from === i && lengths[k + 1] >= BAY - 1e-6 ? [s.at] : [])),
    ...(round?.[i].map(([, to]) => to) ?? []),
  ];
  const known: (boolean | undefined)[] = [];
  const isDeadEnd = (i: number): boolean => (known[i] ??= work(i));
  const work = (i: number): boolean => {
    const side = sideRoads[i - 1];
    if (side?.joins) return false;
    const lastJunction = Math.max(side && side.from !== SECOND_ENTRANCE && turnsWhereItLeaves(i - 1) ? 0 : -1, ...turnsOn(i));
    return lastJunction < 0 || lengths[i] * (1 - lastJunction) - HALF_ROAD > rules.MAX_REVERSE_M;
  };
  /**
   * Can a lorry that has gone up side road `k` back out and turn where it
   * leaves? Only with room to pull past the junction. Where the road before it
   * just ends there, it's a bend, and there's nowhere to turn, unless another
   * road goes off the other way.
   */
  const turnsWhereItLeaves = (k: number): boolean => {
    const { from, at } = sideRoads[k];
    const parent = paths[from];
    if (!parent) return false;
    if ((1 - at) * lengths[from] >= rules.PAST_JUNCTION_M - 1e-6) return true;
    if (round?.[from].some(([a, b]) => at >= a - 1e-6 && at <= b + 1e-6)) return true;
    // The end of the road before it is close by: a turning bay there will do.
    if (isDeadEnd(from)) return true;
    const { dir } = pathAt(parent, at * lengths[from]);
    const side = (path: BNGPoint[]) => {
      const off = pathAt(path, 0).dir;
      return dir[0] * off[1] - dir[1] * off[0] > 0;
    };
    return sideRoads.some((s, o) => o !== k && s.from === from && Math.abs(s.at - at) * lengths[from] < 1 && side(paths[o + 1]) !== side(paths[k + 1]));
  };
  return paths.map((_, i) => isDeadEnd(i));
}

/**
 * How many streets just stop: more than 20m past the last real junction,
 * however the lorry turns. A stub off the side doesn't make a street any less
 * of a dead end, and nor does a corner in it.
 */
export function streetsThatStop(sideRoads: SideRoad[], paths: BNGPoint[][]): number {
  const round = waysRound(sideRoads);
  const lengths = paths.map(pathLength);
  const isStreet = (k: number) => lengths[k + 1] > rules.MAX_REVERSE_M;
  const atEnd = (road: number, at: number) => (1 - at) * lengths[road] < 1;
  /** From the end of road `i` back to the last junction. */
  const back = (i: number): number => {
    const met = [...round[i].map(([, to]) => to), ...sideRoads.flatMap((s, k) => (s.from === i && isStreet(k) && !atEnd(i, s.at) ? [s.at] : []))];
    if (met.length > 0) return lengths[i] * (1 - Math.max(...met));
    const side = sideRoads[i - 1];
    if (!side || side.from === SECOND_ENTRANCE || !atEnd(side.from, side.at) || sideRoads.some((s, k) => k !== i - 1 && s.from === side.from && atEnd(s.from, s.at) && isStreet(k))) return lengths[i];
    return lengths[i] + back(side.from);
  };
  return paths.filter((_, i) => !sideRoads[i - 1]?.joins && !sideRoads.some((s, k) => s.from === i && atEnd(i, s.at) && isStreet(k)) && back(i) - HALF_ROAD > rules.MAX_REVERSE_M).length;
}

/** Whether you can drive in one way and out the other. */
export function runsThrough(sideRoads: SideRoad[]): boolean {
  const group = [0, ...sideRoads.map((_, i) => i + 1)];
  const link = (a: number, b: number) => {
    const [from, to] = [group[a], group[b]];
    for (let i = 0; i < group.length; i++) if (group[i] === from) group[i] = to;
  };
  for (const [i, s] of sideRoads.entries()) {
    if (s.from !== SECOND_ENTRANCE) link(i + 1, s.from);
    if (s.joins) link(i + 1, s.joins.road);
  }
  return sideRoads.some((s, i) => s.from === SECOND_ENTRANCE && group[i + 1] === group[0]);
}

/**
 * The dead ends a layout pays for. The first is free: a small site is often one short street. A second way in that doesn't
 * run through counts as one more, because it's another junction on the road outside for nothing.
 */
export function deadEndsPaidFor(sideRoads: SideRoad[], paths: BNGPoint[][]): number {
  const secondForNothing = sideRoads.some((s) => s.from === SECOND_ENTRANCE) && !runsThrough(sideRoads);
  return Math.max(0, streetsThatStop(sideRoads, paths) - 1) + (secondForNothing ? 1 : 0);
}

/** The first rule any hand-placed road breaks, in plain English, or where its turning bays can go. */
export function checkRoads(
  paths: BNGPoint[][],
  sideRoads: SideRoad[],
  boundary: BNGPolygon,
  nothingHere: BNGPolygon[],
  clearance?: Clearance,
  /** Quicker or looser checks. Only `fault` means anything with either. */
  {
    still = () => false,
    turningLater = false,
    homeWidthM = 0,
  }: {
    /** Roads that haven't moved since these roads last passed: what can't have changed is skipped. */
    still?: (road: number) => boolean;
    /** More side roads are to come, and lorries may turn in those. */
    turningLater?: boolean;
    /** The average plot's width: a turning bay goes where one fits beyond it, if it can. */
    homeWidthM?: number;
  } = {}
): CheckedRoads {
  const headChoices: (BNGPolygon[] | null)[] = [];
  let turning: boolean[] | null = null;
  for (let i = 0; i < paths.length; i++) {
    const reason = still(i) ? newlyInTheWay(i) : roadFault(i);
    if (reason) return { fault: { road: i, reason }, headChoices: [] };
  }
  return { fault: null, headChoices };

  /** A road that hasn't moved can only be spoiled by one that has. */
  function newlyInTheWay(i: number): string | null {
    const end = paths[i][paths[i].length - 1];
    // Its own side roads count wherever they are, and so does the road it leaves: a lorry may have been turning there.
    // One way round can make another road's turning bay unnecessary from right across the site.
    const near = paths.some((other, j) => !still(j) && (related(i, j) || meetsSame(i, j) || sideRoads.some((s) => s.joins) || (j < i && roadsCollide(i, j)) || distanceToPath(other, end) < 3 * BAY));
    return near ? roadFault(i) : null;
  }

  function roadFault(i: number): string | null {
    const path = paths[i];
    const second = i > 0 && sideRoads[i - 1].from === SECOND_ENTRANCE;
    // The road from the second entrance is held to the same rules as the main road.
    const side = i > 0 && !second ? sideRoads[i - 1] : null;
    const The = side ? "This side road" : second ? "The road from the second entrance" : "The road";
    if (second && sideRoads.findIndex((s) => s.from === SECOND_ENTRANCE) !== i - 1) return "Only one road can start at the second entrance.";
    const lengthM = pathLength(path);
    const end = path[path.length - 1];

    if (!side) {
      const onEdge = Math.min(...boundary.map((a, k) => geo.distancePointToSegment(path[0], a, boundary[(k + 1) % boundary.length])));
      if (onEdge > 0.5) return "The road no longer starts on the boundary. Drag its start back to the edge, or reset the road.";
    }
    if (side && lengthM < MIN_SIDE_ROAD_M) return "This side road is too short. Drag it out further.";
    if (!side && !sideRoads[i - 1]?.joins && lengthM < LEAST_DEAD_END_M) return `This road is too short. It needs at least ${Math.ceil(LEAST_DEAD_END_M)}m to fit a turning bay.`;

    const inside = staysOnSite(path, boundary, !side, clearance);
    if (!inside.ok) {
      return inside.hugsEdge && geo.pointInPolygon(end, boundary)
        ? `${The} runs along the edge of the site here. Turn it further in.`
        : `${The} runs outside the site here.`;
    }
    if (!roomToWalk(path, boundary, clearance)) return `${The} squeezes through a gap with no room for a pavement.`;
    if (tightestRadius(path) < rules.MIN_BEND_RADIUS_M) return `This bend is too tight for a bin lorry. Ease it out.`;
    for (let k = 1; k < path.length; k++) {
      const piece = roadOutline([path[k - 1], path[k]], rules.ROAD_WIDTH_M);
      if (piece && nothingHere.some((z) => geo.convexPolygonsOverlap(piece, z))) return `${The} crosses land marked “Nothing here”.`;
    }

    if (side) {
      const parent = paths[side.from] ?? paths[0];
      const across = geo.dot(pathAt(parent, side.at * pathLength(parent)).dir, pathAt(path, 0).dir);
      // From the very end of a road it carries on, so only doubling back is too sharp.
      const carriesOn = side.at * pathLength(parent) > pathLength(parent) - 0.05;
      if ((carriesOn ? -across : Math.abs(across)) > Math.cos((rules.MIN_JUNCTION_ANGLE_DEG * Math.PI) / 180) + 1e-6) {
        return "This side road leaves at too sharp an angle. Swing it round.";
      }
    }
    const joins = sideRoads[i - 1]?.joins;
    if (joins) {
      if (!paths[joins.road] || joins.road === i || geo.length(geo.sub(end, on(joins))) > 0.05) return `${The} can't join a road that leaves it.`;
      const across = geo.dot(pathAt(paths[joins.road], joins.at * pathLength(paths[joins.road])).dir, pathAt(path, lengthM).dir);
      // The same where two roads meet end to end.
      const carriesOn = joins.at * pathLength(paths[joins.road]) > pathLength(paths[joins.road]) - 0.05;
      if ((carriesOn ? across : Math.abs(across)) > Math.cos((rules.MIN_JUNCTION_ANGLE_DEG * Math.PI) / 180) + 1e-6) return `${The} joins at too sharp an angle. Swing it round.`;
    }
    for (let j = 0; j < i; j++) if (roadsCollide(i, j)) return `${The} runs into another road here.`;

    if (turningLater || !(turning ??= deadEnds(sideRoads, paths))[i]) headChoices.push(null);
    else {
      const choices: BNGPolygon[] = [];
      for (const bay of baysOn(path, homeWidthM)) {
        const centre = geo.scale(geo.add(bay[0], bay[2]), 0.5);
        if (!((clearance?.atLeast(centre) ?? 0) > BAY || geo.convexPolygonFullyInside(bay, boundary))) continue;
        if (nothingHere.some((z) => geo.convexPolygonsOverlap(bay, z))) continue;
        if (paths.some((other, j) => j !== i && distanceToPath(other, centre) < BAY + PLOT_FRONT && pathTouches(other, bay))) continue;
        if (choices.push(bay) === HEAD_CHOICES) break;
      }
      if (choices.length === 0) return `There's no room for a turning bay at this end of the road.`;
      headChoices.push(choices);
    }
    return null;
  }

  function on({ road, at }: { road: number; at: number }): BNGPoint {
    return pathAt(paths[road], at * pathLength(paths[road])).point;
  }

  /** Whether road `i` starts from road `j`, and whether it runs into it. */
  function meets(i: number, j: number): [boolean, boolean] {
    const side = sideRoads[i - 1];
    return side ? [side.from === j, side.joins?.road === j] : [false, false];
  }

  function related(i: number, j: number): boolean {
    return meets(i, j).includes(true) || meets(j, i).includes(true);
  }

  /** Which ends of road `i` meet a road that road `j` also meets: two may leave the same one opposite each other. */
  function sharedEnds(i: number, j: number): [boolean, boolean] {
    const [a, b] = [sideRoads[i - 1], sideRoads[j - 1]];
    if (!a || !b) return [false, false];
    const met = (road: number | undefined) => road !== undefined && road !== SECOND_ENTRANCE && (road === b.from || road === b.joins?.road);
    return [met(a.from), met(a.joins?.road)];
  }

  function meetsSame(i: number, j: number): boolean {
    return sharedEnds(i, j).includes(true);
  }

  /** Two roads need both their widths and both pavements between them, except where one meets the other. */
  function roadsCollide(i: number, j: number): boolean {
    const clear = 2 * PLOT_FRONT - 0.05;
    // At the sharpest junction allowed, this far out the two are clear of each other.
    const junctionM = clear / Math.sin((rules.MIN_JUNCTION_ANGLE_DEG * Math.PI) / 180) + 1;
    /** How much of each end of road `a` to leave out against road `b`. */
    const skip = (a: number, b: number): [number, number] => {
      const [meet, shared] = [meets(a, b), sharedEnds(a, b)];
      return [0, 1].map((e) => (meet[e] ? junctionM : shared[e] ? 5.5 : 0)) as [number, number];
    };
    const [a, b] = [skip(i, j), skip(j, i)];
    const other = b[0] + b[1] > 0 ? trimmed(paths[j], b[0], b[1]) : paths[j];
    const child = a[0] === junctionM;
    const lengthM = pathLength(paths[i]) - a[1];
    if (!other || a[0] > lengthM) return false;
    for (let d = a[0]; ; ) {
      const apartM = distanceToPath(other, pathAt(paths[i], Math.min(d, lengthM)).point);
      if (apartM < clear) return d <= lengthM || !child;
      if (d >= lengthM) return false;
      // The gap can't close faster than a metre a metre.
      d += Math.max(1, Math.floor(apartM - clear));
    }
  }
}

/** People have to be able to walk in: a pavement fits on one side or the other, all the way along. */
function roomToWalk(path: BNGPoint[], boundary: BNGPolygon, clearance?: Clearance): boolean {
  const lengthM = pathLength(path);
  // The first stretch crosses the edge it comes in over, at whatever angle.
  for (let d = rules.ROAD_WIDTH_M; d < lengthM; ) {
    const { point, dir } = pathAt(path, d);
    const clearM = clearance?.atLeast(point) ?? 0;
    if (clearM < PLOT_FRONT) {
      const side = (s: number) => geo.pointInPolygon([point[0] - dir[1] * s * PLOT_FRONT, point[1] + dir[0] * s * PLOT_FRONT], boundary);
      if (!side(1) && !side(-1)) return false;
    }
    d += Math.max(1, clearM - PLOT_FRONT);
  }
  return true;
}

/** A path without its first `startM` and last `endM`, or null when that's all of it. */
function trimmed(path: BNGPoint[], startM: number, endM: number): BNGPoint[] | null {
  const total = pathLength(path);
  if (total <= startM + endM) return null;
  const kept = [pathAt(path, startM).point];
  let along = 0;
  for (let i = 1; i < path.length; i++) {
    along += geo.length(geo.sub(path[i], path[i - 1]));
    if (along > startM && along < total - endM) kept.push(path[i]);
  }
  return [...kept, pathAt(path, total - endM).point];
}

function pathTouches(path: BNGPoint[], polygon: BNGPolygon): boolean {
  for (let k = 1; k < path.length; k++) {
    const piece = roadOutline([path[k - 1], path[k]], rules.ROAD_WIDTH_M + 2 * rules.PAVEMENT_WIDTH_M);
    if (piece && geo.convexPolygonsOverlap(piece, polygon)) return true;
  }
  return false;
}

/**
 * Both kerbs must be on site. Where a skewed road meets the edge it starts
 * from, one kerb may enter later than the other, within one road width —
 * but only across that edge, never round a corner onto the land next door.
 */
function staysOnSite(path: BNGPoint[], boundary: BNGPolygon, isAccess: boolean, clearance?: Clearance): { ok: boolean; hugsEdge: boolean } {
  // Only a road from an entrance may come in across the boundary.
  const edges = (isAccess ? boundary : [])
    .map((a, i) => [a, boundary[(i + 1) % boundary.length]] as const)
    .filter(([a, b]) => geo.distancePointToSegment(path[0], a, b) <= 0.5);
  // A start right on a corner may use either edge.
  let worst = { ok: false, hugsEdge: false };
  for (const edge of edges.length > 0 ? edges : [null]) {
    const result = staysOnSiteFrom(path, boundary, edge, clearance);
    if (result.ok) return result;
    if (result.hugsEdge) worst = result;
  }
  return worst;
}

function staysOnSiteFrom(path: BNGPoint[], boundary: BNGPolygon, edge: readonly [BNGPoint, BNGPoint] | null, clearance?: Clearance): { ok: boolean; hugsEdge: boolean } {
  const turn = boundary.reduce((sum, a, i) => {
    const b = boundary[(i + 1) % boundary.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0);
  /** How far `p` is on the outer side of the starting edge's line; the site is on the inner side. */
  const beyondEdgeM = (p: BNGPoint): number => {
    if (!edge) return -Infinity;
    const t = geo.normalize(geo.sub(edge[1], edge[0]));
    const r = geo.sub(p, edge[0]);
    return -Math.sign(turn) * (t[0] * r[1] - t[1] * r[0]);
  };
  const STEP = 0.25;
  for (const kerb of [offsetPath(path, HALF_ROAD), offsetPath(path, -HALF_ROAD), path]) {
    const lengthM = pathLength(kerb);
    let entered = false;
    for (let d = STEP; ; d += STEP) {
      const at = Math.min(d, lengthM);
      const p = pathAt(kerb, at).point;
      const clearM = clearance?.atLeast(p) ?? 0;
      const inside = clearM > 0 || geo.pointInPolygon(p, boundary);
      if (inside) entered = true;
      else if (entered) return { ok: false, hugsEdge: false };
      else if (at > rules.ROAD_WIDTH_M) return { ok: false, hugsEdge: true };
      // Off site round a corner is the land next door, however short the stretch. (A quarter of a metre sideways is within drawing accuracy.)
      else if (beyondEdgeM(p) < -0.25) return { ok: false, hugsEdge: false };
      if (d >= lengthM) break;
      // Nothing can leave the site sooner than its distance from the edge.
      if (clearM > 2 * STEP) d = Math.min(d + clearM - STEP, lengthM - STEP);
    }
    if (!entered) return { ok: false, hugsEdge: false };
  }
  // A corner of the site poking into the road between the kerbs.
  const poked = boundary.some((c) => {
    const near = nearestOnPath(path, c);
    const along = near.at * pathLength(path);
    return near.distanceM < HALF_ROAD - 0.25 && along > rules.ROAD_WIDTH_M && near.at < 1;
  });
  return { ok: !poked, hugsEdge: false };
}

// ------------------------------------------------------------ placement

export interface HomeShape {
  houseType: HouseTypeId;
  /** House, plus the garage beside it if it has one. */
  frontageWidthM: number;
  garageWidthM: number;
  drivewayDepthM: number;
  footprintDepthM: number;
  totalDepthM: number;
}

export interface PlacedHome {
  houseType: HouseTypeId;
  plot: BNGPolygon;
  footprint: BNGPolygon;
  garage?: BNGPolygon;
  garden: BNGPolygon;
  block: number;
  blockPosition: number;
  blockSize: number;
}

export interface PlacementRules {
  /** Where a house may stand: the site less a strip round the edge. Gardens and drives may run right up to the boundary. */
  buildable: BNGPolygon;
  boundary: BNGPolygon;
  /** Zones no part of a plot or its pavement may touch. */
  nothingHere: BNGPolygon[];
  /** Zones no house may stand in (includes the above). */
  noHomes: BNGPolygon[];
  sideGapM: number;
  backToBackM: number;
  probeStepM: number;
  shapeOf: (t: HouseTypeId) => HomeShape;
  mixCycle: HouseTypeId[];
  /** Types still due under the chosen mix, in the order to try them. */
  dueTypes: (preferred: HouseTypeId, homes: PlacedHome[], leftOut: MixShare[]) => HouseTypeId[];
  /** Parts of the mix with no home placed. */
  sharesWithNone: (homes: PlacedHome[]) => MixShare[];
  /** How many more of this type there may be out of `total` homes. */
  roomInMix: (t: HouseTypeId, homes: PlacedHome[], total: number, leftOut: MixShare[]) => number;
  /** Longest run of joined homes of this type: its block limit, or less when the mix only wants a few of them. */
  longestRun: (t: HouseTypeId) => number;
  /** Homes beyond their share of the mix. They count for nothing when layouts are compared. */
  offMix: (homes: PlacedHome[]) => number;
  /** Types the user left out — only tested, to say when they would have fitted. */
  unchosenTypes: HouseTypeId[];
  /** Quick preview: one arrangement instead of trying several. */
  draft: boolean;
  /** Only the number of homes matters, so bungalows needn't be brought together. It comes to the same number: over ten runs on five sites, one more on average. */
  countOnly?: boolean;
  openSpace: OpenSpaceRule;
  /** Roads already there, outside the site, that homes may face: homes on the near side only, and nothing to build. */
  frontRoads: BNGPoint[][];
  /** Stop once a layout can't beat this many homes in the mix. */
  mustBeat?: number;
  /** Aim for this many homes: any more that fit are left as open land. See EngineInputs.aim. */
  aim?: { homes: number; spare?: number };
  /** How far inside the buildable land, and the site, any point is. Only ever saves an exact test. */
  clearance: Clearance;
  onSite: Clearance;
}

export interface Placement {
  homes: PlacedHome[];
  heads: BNGPolygon[];
  /** Land kept as open space, including any plots given up for it. */
  greens: BNGPolygon[];
  roomForOtherTypes: boolean;
  /** A type in the mix would have fitted somewhere, but had already had its share. */
  heldBack: boolean;
  /** How many bungalows the mix came to here, before any gave way to a green. */
  bungalows?: number;
  /** Bungalows given up because the green left them on their own. */
  cutOff?: number;
  /** Homes that would have fitted, left out because nobody asked for them. */
  spare?: number;
  arrangement?: Arrangement;
}

/** Which of the ways of filling these roads was kept: filling order, where each turning bay goes, and which dead end the bungalows gather round. */
export interface Arrangement {
  sideRoadsFirst: boolean;
  heads: number[];
  bungalowsAt?: number;
}

/** A rectangle at any angle: centre, the direction of its width, and half its width and depth. */
interface Box {
  c: BNGPoint;
  u: BNGPoint;
  hw: number;
  hd: number;
  r: number;
}

const box = (c: BNGPoint, u: BNGPoint, hw: number, hd: number, r = Math.sqrt(hw * hw + hd * hd)): Box => ({ c, u, hw, hd, r });

/** Gap between two boxes along their own axes; negative = overlapping. Never more than the true distance. */
function gapBetween(a: Box, b: Box): number {
  const dx = b.c[0] - a.c[0];
  const dy = b.c[1] - a.c[1];
  const cos = Math.abs(a.u[0] * b.u[0] + a.u[1] * b.u[1]);
  const sin = Math.abs(a.u[0] * b.u[1] - a.u[1] * b.u[0]);
  return Math.max(
    Math.abs(dx * a.u[0] + dy * a.u[1]) - a.hw - b.hw * cos - b.hd * sin,
    Math.abs(dy * a.u[0] - dx * a.u[1]) - a.hd - b.hw * sin - b.hd * cos,
    Math.abs(dx * b.u[0] + dy * b.u[1]) - b.hw - a.hw * cos - a.hd * sin,
    Math.abs(dy * b.u[0] - dx * b.u[1]) - b.hd - a.hw * sin - a.hd * cos
  );
}

function closer(a: Box, b: Box, thanM: number): boolean {
  const reach = a.r + b.r + thanM;
  const dx = b.c[0] - a.c[0];
  const dy = b.c[1] - a.c[1];
  return dx * dx + dy * dy < reach * reach && gapBetween(a, b) < thanM;
}

interface Block {
  whole: Box;
  house: Box;
  /** Direction the back gardens face. */
  back: BNGPoint;
  /** The land behind the houses that no facing house may stand in. */
  view: Box;
}

interface Row {
  line: BNGPoint[];
  along: number[];
  /** Each piece's length and direction, worked out once. */
  lens: number[];
  dirs: BNGPoint[];
  lengthM: number;
  /** +1 = left of the road, -1 = right. */
  side: 1 | -1;
  /** Along the road outside, which has its own pavement already. */
  outside?: boolean;
}

function row(path: BNGPoint[], side: 1 | -1): Row {
  const line = offsetPath(path, side * PLOT_FRONT);
  return rowOf(line, side);
}

function rowOf(line: BNGPoint[], side: 1 | -1): Row {
  const along = [0];
  const lens: number[] = [];
  const dirs: BNGPoint[] = [];
  for (let i = 1; i < line.length; i++) {
    const step = geo.sub(line[i], line[i - 1]);
    const len = geo.length(step);
    lens.push(len);
    dirs.push(geo.scale(step, 1 / len));
    along.push(along[i - 1] + len);
  }
  return { line, along, lens, dirs, lengthM: along[along.length - 1], side };
}

/** pathAt for a row, without measuring it again each time. Same sums in the same order, so the same answer to the last digit. */
function rowAt(r: Row, distanceM: number): { point: BNGPoint; dir: BNGPoint } {
  let left = Math.max(0, distanceM);
  const last = r.lens.length - 1;
  for (let i = 0; i <= last; i++) {
    const len = r.lens[i];
    if (len === 0) continue;
    if (left <= len || i === last) {
      const dir = r.dirs[i];
      const by = Math.min(left, len);
      return { point: [r.line[i][0] + dir[0] * by, r.line[i][1] + dir[1] * by], dir };
    }
    left -= len;
  }
  return { point: r.line[0], dir: [0, 1] };
}

/** A road outside, placed so homes along it start at the boundary. The stretch runs anticlockwise round the site. */
export function outsideRoadPath([a, b]: [BNGPoint, BNGPoint]): BNGPoint[] {
  const dir = geo.normalize(geo.sub(b, a));
  const out = geo.scale([dir[1], -dir[0]], PLOT_FRONT);
  return [geo.add(a, out), geo.add(b, out)];
}

/** The whole side the entrance is on. Local frame: the entrance is at the origin. */
export function entranceSide(site: BNGPolygon): [BNGPoint, BNGPoint] {
  const ccw = geo.ensureCCW(site);
  const i = geo.nearestEdgeIndex(ccw, [0, 0]);
  return [ccw[i], ccw[(i + 1) % ccw.length]];
}

/** A straight row facing the line from `a` to `b`, on the side `out` points to. */
function rowFacing(a: BNGPoint, b: BNGPoint, out: BNGPoint): Row {
  const back = geo.scale(out, rules.PAVEMENT_WIDTH_M);
  const d = geo.sub(b, a);
  return rowOf([geo.add(a, back), geo.add(b, back)], d[0] * out[1] - d[1] * out[0] > 0 ? 1 : -1);
}

/** Homes can face a turning bay from its far end and from both sides, clear of the road's own pavement. */
function bayRows(bay: BNGPolygon): Row[] {
  const [from, to] = bayLine(bay);
  const out = geo.normalize(geo.sub(to, from));
  const along = geo.normalize(geo.sub(bay[1], bay[0]));
  const past = geo.scale(along, rules.PAVEMENT_WIDTH_M);
  const near = geo.scale(out, PLOT_FRONT);
  return [
    rowFacing(geo.sub(bay[3], past), geo.add(bay[2], past), out),
    rowFacing(geo.add(bay[1], near), bay[2], along),
    rowFacing(geo.add(bay[0], near), bay[3], geo.scale(along, -1)),
  ];
}

/** And look back down a road from its end. Where it runs into another there's no room, so none do. */
function endRow(path: BNGPoint[]): Row[] {
  const { point, dir } = pathAt(path, pathLength(path));
  const across: BNGPoint = [-dir[1] * PLOT_FRONT, dir[0] * PLOT_FRONT];
  return [rowFacing(geo.sub(point, across), geo.add(point, across), dir)];
}

/** Where a straight block `widthM` long sits with its first corner about `startM` along the row, or null if the bend would leave a home too far back. */
function seat(r: Row, startM: number, widthM: number): { front: BNGPoint; u: BNGPoint; back: BNGPoint } | null {
  if (startM + widthM > r.lengthM + 1e-6) return null;
  const { point, dir } = rowAt(r, startM + widthM / 2);
  const back: BNGPoint = [-dir[1] * r.side, dir[0] * r.side];
  if (r.line.length === 2) return { front: point, u: dir, back };
  let most = -Infinity;
  let least = Infinity;
  for (let i = 1; i < r.line.length; i++) {
    if (r.along[i] < startM - 5) continue;
    if (r.along[i - 1] > startM + widthM + 5) break;
    const a0 = r.line[i - 1][0] - point[0];
    const a1 = r.line[i - 1][1] - point[1];
    const b0 = r.line[i][0] - point[0];
    const b1 = r.line[i][1] - point[1];
    const ax = a0 * dir[0] + a1 * dir[1];
    const bx = b0 * dir[0] + b1 * dir[1];
    const lo = Math.max(-widthM / 2, Math.min(ax, bx));
    const hi = Math.min(widthM / 2, Math.max(ax, bx));
    if (Math.max(ax, bx) < -widthM / 2 || Math.min(ax, bx) > widthM / 2 || Math.abs(bx - ax) < 1e-9) continue;
    const ay = a0 * back[0] + a1 * back[1];
    const by = b0 * back[0] + b1 * back[1];
    const y0 = ay + ((by - ay) * (lo - ax)) / (bx - ax);
    const y1 = ay + ((by - ay) * (hi - ax)) / (bx - ax);
    most = Math.max(most, y0, y1);
    least = Math.min(least, y0, y1);
  }
  if (most - least > MAX_SET_BACK_M) return null;
  return { front: geo.add(point, geo.scale(back, Math.max(0, most))), u: dir, back };
}

const corners = (b: Box): BNGPolygon => {
  const v: BNGPoint = [-b.u[1], b.u[0]];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) =>
    geo.add(b.c, geo.add(geo.scale(b.u, x * b.hw), geo.scale(v, y * b.hd)))
  );
};

// ---------------------------------------------------- bungalows together

/** Two plots this close are neighbours: side by side, facing each other across a street, or back to back. */
export const NEIGHBOURS_M = 12;
/** Places tried for the bungalows once the rest of the layout is settled. */
const MOST_CORNERS = 4;
/** What it counts for, in homes, when a two-storey home stands next door to a bungalow, or looks down on its garden from behind. */
const NEXT_DOOR = 0.1;
const OVERLOOKED = 0.15;
/** And when a bungalow ends up with no other near it. */
const ALONE = 3;

/** This many homes over their share and it's worth filling the roads again. */
const SPARE_IN_MIX = 2;

const isLow = (t: HouseTypeId) => rules.STOREYS[t] === 1;
const middleOf = (p: BNGPolygon): BNGPoint => [(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2];

/** Plots' own rectangles, for asking how far apart they are. */
function plotBox(h: PlacedHome): Box {
  const [a, b, , d] = h.plot;
  const u = geo.sub(b, a);
  const w = geo.length(u);
  return box(middleOf(h.plot), geo.scale(u, 1 / w), w / 2, geo.length(geo.sub(d, a)) / 2);
}

/** How badly the bungalows are lost among taller homes, in homes. 0 when they have a corner to themselves. */
function overshadowed(homes: PlacedHome[], backToBackM: number): number {
  const low = homes.filter((h) => isLow(h.houseType)).map((h) => ({ h, b: plotBox(h) }));
  if (low.length === 0 || low.length === homes.length) return 0;
  const tall = homes.filter((h) => !isLow(h.houseType)).map((h) => ({ h, b: plotBox(h) }));
  const backOf = (h: PlacedHome) => geo.normalize(geo.sub(h.plot[3], h.plot[0]));
  let cost = 0;
  for (const { h, b } of low) {
    const back = backOf(h);
    const from = middleOf(h.footprint);
    for (const t of tall) {
      if (!closer(b, t.b, 2.5)) continue;
      const facing = geo.dot(back, backOf(t.h));
      const to = geo.sub(middleOf(t.h.footprint), from);
      if (facing > 0.5) cost += NEXT_DOOR;
      else if (geo.dot(to, back) > 0 && geo.length(to) < backToBackM + 20) cost += OVERLOOKED;
    }
  }
  return cost;
}

/** Bungalows with no other near them. A scheme's only one doesn't count. */
function alone(homes: PlacedHome[]): PlacedHome[] {
  const low = homes.filter((h) => isLow(h.houseType));
  if (low.length < 2 || low.length === homes.length) return [];
  return low.filter((h) => !low.some((o) => o !== h && geo.minDistanceBetweenPolygons(h.plot, o.plot) < NEIGHBOURS_M - 0.01));
}

/**
 * Only as many homes as were asked for. The rest go where they do most good:
 * the green grows, or with no green, the far end is left alone. Whole blocks
 * where that works, and whichever kinds there are too many of.
 */
function justEnough(placed: Placement, { homes: wanted, spare = Infinity }: { homes: number; spare?: number }, offMix: (homes: PlacedHome[]) => number): Placement {
  let homes = placed.homes;
  const most = Math.max(wanted, homes.length - spare);
  if (homes.length <= most) return { ...placed, spare: 0 };
  const greens = [...placed.greens];
  const heart = greens[0] ? middleOf(greens[0]) : homes.reduce((far, h) => (geo.length(middleOf(h.plot)) > geo.length(far) ? middleOf(h.plot) : far), [0, 0] as BNGPoint);
  const lonely = alone(homes).length;
  while (homes.length > most) {
    const tooMany = homes.length - most;
    let best: { rest: PlacedHome[]; gone: PlacedHome[]; cost: number } | null = null;
    for (const first of homes.filter((h) => h.blockPosition === 0)) {
      const block = homes.filter((h) => h.block === first.block);
      // All of it, or as many off either end as it takes.
      const cuts = block.length <= tooMany ? [block] : [block.slice(0, tooMany), block.slice(-tooMany)];
      for (const gone of cuts) {
        const rest = homes.filter((h) => !gone.includes(h));
        const left = block.length - gone.length;
        // To the nearest 10cm, so the same roads always give up the same homes.
        const awayM = Math.round((gone.reduce((s, h) => s + geo.length(geo.sub(middleOf(h.plot), heart)), 0) / gone.length) * 10) / 10;
        const cost = awayM + 40 * (offMix(rest) - offMix(homes)) + (left === 1 ? 60 : 0) + (alone(rest).length > lonely ? 1000 : 0);
        if (!best || cost < best.cost) best = { rest, gone, cost };
      }
    }
    homes = regroup(best!.rest);
    greens.push(...best!.gone.map((h) => h.plot));
  }
  return { ...placed, homes, greens, spare: placed.homes.length - homes.length };
}

/** Fill both sides of every road, trying a few arrangements and keeping the one with most homes in the mix. `only` fills them one given way. */
export function placeHomes(paths: BNGPoint[][], headChoices: (BNGPolygon[] | null)[], rule: PlacementRules, only?: Arrangement): Placement {
  const mainFirst = paths.map((_, i) => i);
  const sideFirst = [...mainFirst.slice(1), 0];
  const orders = only ? [only.sideRoadsFirst ? sideFirst : mainFirst] : paths.length > 1 && !rule.draft ? [mainFirst, sideFirst] : [mainFirst];
  const rows = paths.map((p) => [row(p, 1), row(p, -1)]);
  const frontRow = rule.frontRoads.map((r) => [{ ...row(r, 1), outside: true }]);
  const roadBoxes = paths.flatMap((p) =>
    p.slice(1).map((b, i) => {
      const step = geo.sub(b, p[i]);
      return box(geo.scale(geo.add(p[i], b), 0.5), geo.normalize(step), geo.length(step) / 2, PLOT_FRONT);
    })
  );

  const worth = (p: Placement) => p.homes.length - rule.offMix(p.homes);
  const bothKinds = !rule.countOnly && rule.mixCycle.some(isLow) && rule.mixCycle.some((t) => !isLow(t));
  // Where bungalows could gather: the dead ends, furthest from the way in
  // first, because they're the quietest. Then by the entrance, more dead
  // ends, and the ends of a row on the road outside.
  // Compared to the nearest 10cm: the same roads come through here in frames
  // that differ in the ninth decimal, and must always come out the same.
  const ends = paths.map((p) => p[p.length - 1]).filter((end, i) => bothKinds && !paths.some((o, j) => j !== i && distanceToPath(o, end) < 0.05)).sort((a, b) => Math.round(geo.length(b) * 10) - Math.round(geo.length(a) * 10));
  const quiet = [...ends.slice(0, 2), ...paths.slice(0, 1).map((p) => p[0]), ...ends.slice(2), ...frontRow.flatMap(([r]) => [r.line[0], r.line[r.line.length - 1]])];
  let corner = Math.min(only?.bungalowsAt ?? 0, Math.max(0, quiet.length - 1));
  let kept: { order: number[]; heads: (BNGPolygon | null)[] } | null = null;
  let best: Placement | null = null;
  for (const order of orders) {
    let picked = headChoices.map((c, i) => Math.min(only?.heads[i] ?? 0, (c?.length ?? 1) - 1));
    let heads = headChoices.map((c, i) => c?.[picked[i]] ?? null);
    let result = solve(order, heads, Math.max(rule.mustBeat ?? -1, best ? worth(best) : -1));
    // Each turning bay in turn: is it better on the other side?
    if (!rule.draft && !only) {
      headChoices.forEach((choices, i) => {
        for (let c = 1; c < (choices?.length ?? 0); c++) {
          const tryHeads = heads.map((h, k) => (k === i ? choices![c] : h));
          const other = solve(order, tryHeads, worth(result));
          if (worth(other) > worth(result)) [result, heads, picked] = [other, tryHeads, picked.map((p, k) => (k === i ? c : p))];
        }
      });
    }
    if (!best || worth(result) > worth(best)) {
      best = { ...result, arrangement: { sideRoadsFirst: order !== mainFirst, heads: picked, bungalowsAt: corner } };
      kept = { order, heads };
    }
  }
  // Then the bungalows at each of the other corners in turn: the one that keeps most homes, with fewest taller ones over them.
  if (bothKinds && !rule.draft && !only && kept && best!.bungalows) {
    const liked = (p: Placement) => worth(p) - overshadowed(p.homes, rule.backToBackM) - (p.cutOff ?? 0) * ALONE;
    for (let c = 1; c < Math.min(MOST_CORNERS, quiet.length); c++) {
      corner = c;
      const other = solve(kept.order, kept.heads, -1, best!.bungalows);
      if (liked(other) > liked(best!) + 1e-9) best = { ...other, arrangement: { ...best!.arrangement!, bungalowsAt: c } };
    }
  }
  // A row of six started when one more was due leaves too many of that type.
  // Filled once more, now it's known what it comes to, a row stops at its share.
  if (!rule.countOnly && !rule.draft && kept && rule.offMix(best!.homes) >= SPARE_IN_MIX) {
    corner = best!.arrangement!.bungalowsAt ?? 0;
    const held = solve(kept.order, kept.heads, -1, best!.bungalows || undefined, best!.homes.length);
    // Worth a home or two of the right kind to lose twice as many of the wrong one.
    if (rule.offMix(held.homes) < rule.offMix(best!.homes) && worth(held) >= worth(best!) - rule.offMix(best!.homes) / 2) best = { ...held, arrangement: best!.arrangement };
  }
  return rule.aim && !rule.countOnly ? justEnough(best!, rule.aim, rule.offMix) : best!;

  /**
   * Gives up early, with no homes, once it can't place more than `beat` homes.
   * `bungalows`: how many there are to be, when that's already known.
   * `total`: about how many homes it will come to, to hold every type to its share of them.
   */
  function solve(order: number[], headList: (BNGPolygon | null)[], beat: number, bungalows?: number, total = Infinity): Placement {
    const heads = headList.filter((h): h is BNGPolygon => h !== null);
    const headBoxes = heads.map((h) => box(geo.scale(geo.add(h[0], h[2]), 0.5), geo.normalize(geo.sub(h[1], h[0])), HALF_ROAD, BAY / 2));
    let homes: PlacedHome[] = [];
    let blocks: Block[] = [];
    let roomForOtherTypes = false;
    let heldBack = false;
    const inMix = [...new Set(rule.mixCycle)]; // the cycle repeats each type by its weight, up to thousands of times
    // The least room any home needs. Along a straight road every home that
    // could start at a spot covers this rectangle, so if this doesn't fit
    // there, nothing does.
    const everyShape = [...inMix, ...rule.unchosenTypes].map(rule.shapeOf);
    const leastW = Math.min(...everyShape.map((s) => s.frontageWidthM));
    const leastD = Math.min(...everyShape.map((s) => s.totalDepthM));
    const leastR = Math.hypot(leastW / 2, leastD / 2);
    /** Stretches of each straight row that already have homes: start, end, start, end... */
    let taken = new Map<Row, number[]>();
    const nothingFits = (r: Row, startM: number): boolean => {
      if (r.line.length !== 2) return false;
      if (startM + leastW > r.lengthM + 1e-6) return true;
      const used = taken.get(r);
      if (used) for (let i = 0; i < used.length; i += 2) if (startM < used[i + 1] + rule.sideGapM - 1e-5 && startM + leastW > used[i] - rule.sideGapM + 1e-5) return true;
      const { point, dir } = rowAt(r, startM + leastW / 2);
      const least = box([point[0] - (dir[1] * r.side * leastD) / 2, point[1] + (dir[0] * r.side * leastD) / 2], dir, leastW / 2, leastD / 2, leastR);
      if (rule.onSite.atMost(least.c) < Math.min(least.hw, least.hd) - 0.01) return true;
      for (const h of headBoxes) if (closer(least, h, rules.PAVEMENT_WIDTH_M - 1e-5)) return true;
      for (const b of roadBoxes) if (closer(least, b, -0.006)) return true;
      for (const b of blocks) if (closer(least, b.whole, rule.sideGapM - 1e-5)) return true;
      return false;
    };
    const pairs = [...order.map((i) => rows[i]), ...heads.map(bayRows), ...paths.map(endRow), ...frontRow];

    // Homes are only ever added while a site is being filled, so a spot that
    // fails once has failed for good. Later rounds ask about the same spots,
    // and this answers most of them without measuring anything.
    let failed = new Map<Row, Map<number, Set<number>>>();
    const fits = (r: Row, shape: HomeShape, count: number, startM: number): Block | null => {
      const widthM = shape.frontageWidthM * count;
      if (startM + widthM > r.lengthM + 1e-6) return null;
      const size = Math.round(widthM * 100) * 1e5 + Math.round(shape.totalDepthM * 100);
      const spot = Math.round(startM * 1e6);
      let bySize = failed.get(r);
      if (!bySize) failed.set(r, (bySize = new Map()));
      let spots = bySize.get(size);
      if (!spots) bySize.set(size, (spots = new Set()));
      if (spots.has(spot)) return null;
      const block = measure(r, shape, widthM, startM);
      if (!block) spots.add(spot);
      return block;
    };
    const measure = (r: Row, shape: HomeShape, widthM: number, startM: number): Block | null => {
      const s = seat(r, startM, widthM);
      if (!s) return null;
      const at = (depth: number) => geo.add(s.front, geo.scale(s.back, depth));
      const whole = box(at(shape.totalDepthM / 2), s.u, widthM / 2, shape.totalDepthM / 2);
      if (rule.onSite.atMost(whole.c) < Math.min(whole.hw, whole.hd) - 0.01) return null;
      for (const h of headBoxes) if (closer(whole, h, rules.PAVEMENT_WIDTH_M - 1e-6)) return null;
      for (const b of blocks) if (closer(whole, b.whole, rule.sideGapM - 1e-6)) return null;
      // 5mm: its own road touches it along the whole front.
      for (const b of roadBoxes) if (closer(whole, b, -0.005)) return null;
      const outline = corners(whole);
      if (rule.onSite.atLeast(whole.c) < whole.r) {
        for (const c of outline) if (rule.onSite.atMost(c) < -0.01) return null;
        if (!geo.convexPolygonFullyInside(outline, rule.boundary)) return null;
      }
      if (rule.nothingHere.some((z) => geo.convexPolygonsOverlap(outline, z))) return null;

      const house = box(at(shape.drivewayDepthM + shape.footprintDepthM / 2), s.u, widthM / 2, shape.footprintDepthM / 2);
      const nearEdge = rule.clearance.atLeast(house.c) < house.r;
      if (nearEdge || rule.noHomes.length > 0) {
        const walls = corners(house);
        if (nearEdge && !geo.convexPolygonFullyInside(walls, rule.buildable)) return null;
        if (rule.noHomes.some((z) => geo.convexPolygonsOverlap(walls, z))) return null;
      }
      const houseBack = shape.drivewayDepthM + shape.footprintDepthM;
      const view = box(at(houseBack + rule.backToBackM / 2), s.u, widthM / 2, rule.backToBackM / 2);
      for (const b of blocks) {
        if (geo.dot(b.back, s.back) < -0.5 && (closer(view, b.house, -1e-6) || closer(b.view, house, -1e-6))) return null;
      }
      if (r.outside) return { whole, house, back: s.back, view };
      const pavement = box(at(-rules.PAVEMENT_WIDTH_M / 2), s.u, widthM / 2, rules.PAVEMENT_WIDTH_M / 2);
      // A home facing a turning bay has its pavement right against it, so touching is fine.
      if (headBoxes.some((h) => closer(pavement, h, -1e-7))) return null;
      const strip = corners(pavement);
      if ((rule.onSite.atLeast(pavement.c) < pavement.r && !geo.convexPolygonFullyInside(strip, rule.boundary)) || rule.nothingHere.some((z) => geo.convexPolygonsOverlap(strip, z))) return null;
      return { whole, house, back: s.back, view };
    };

    const place = (b: Block, shape: HomeShape, count: number, r: Row, startM: number) => {
      if (r.line.length === 2) {
        const used = taken.get(r) ?? [];
        used.push(startM, startM + shape.frontageWidthM * count);
        taken.set(r, used);
      }
      const front = geo.add(b.whole.c, geo.scale(b.back, -b.whole.hd));
      const rect = (x0: number, x1: number, y0: number, y1: number): BNGPolygon =>
        ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const).map(([x, y]) =>
          geo.add(front, geo.add(geo.scale(b.whole.u, x), geo.scale(b.back, y)))
        );
      const w = shape.frontageWidthM;
      const houseBack = shape.drivewayDepthM + shape.footprintDepthM;
      for (let k = 0; k < count; k++) {
        const x = -b.whole.hw + k * w;
        homes.push({
          houseType: shape.houseType,
          plot: rect(x, x + w, 0, shape.totalDepthM),
          footprint: rect(x, x + w - shape.garageWidthM, shape.drivewayDepthM, houseBack),
          // Its front lines up with the house, so a car can stand in front of it.
          ...(shape.garageWidthM > 0 && { garage: rect(x + w - shape.garageWidthM, x + w, shape.drivewayDepthM, shape.drivewayDepthM + rules.GARAGE_DEPTH_M) }),
          garden: rect(x, x + w, houseBack, shape.totalDepthM),
          block: blocks.length,
          blockPosition: k,
          blockSize: count,
        });
      }
      blocks.push(b);
    };

    /** Bungalows side by side and facing each other, spreading out from a corner. None is left by itself. */
    const gather = (all: Row[], shape: HomeShape, wanted: number, already: Block[] = []): { block: Block; r: Row; startM: number }[] => {
      const at = quiet[corner];
      const widthM = shape.frontageWidthM;
      const away = (b: Block) => Math.hypot(b.house.c[0] - at[0], b.house.c[1] - at[1]);
      // Each row is worked from the spot nearest the corner, both ways along.
      const ways = all.flatMap((r) => {
        // On whole steps, or right at the end, so rounding can't move it.
        const last = Math.max(0, r.lengthM - widthM);
        const wish = Math.round((nearestOnPath(r.line, at).at * r.lengthM - widthM / 2) * 10) / 10;
        const near = wish > last - 0.05 ? last : Math.max(0, Math.round(wish / rule.probeStepM) * rule.probeStepM);
        return [{ r, dir: -1, next: near }, { r, dir: 1, next: near + rule.probeStepM }].map((w) => ({ ...w, found: null as { block: Block; startM: number; m: number } | null }));
      });
      const out: { block: Block; r: Row; startM: number }[] = [];
      while (out.length < wanted) {
        let best: (typeof ways)[number] | null = null;
        let bestM = Infinity;
        for (const w of ways) {
          if (w.found && !fits(w.r, shape, 1, w.found.startM)) w.found = null;
          while (!w.found && w.next >= 0 && w.next + widthM <= w.r.lengthM + 1e-6) {
            const startM = w.next;
            w.next += w.dir * rule.probeStepM;
            const block = nothingFits(w.r, startM) ? null : fits(w.r, shape, 1, startM);
            if (block) w.found = { block, startM, m: away(block) };
          }
          if (!w.found) continue;
          // Next to one that's already there, if anywhere is. Only a pair or more is worth starting somewhere new for.
          const beside = out.length + already.length === 0 || besideOne(w.found.block, out, already);
          if (!beside && (already.length > 0 || wanted - out.length < 2)) continue;
          const m = w.found.m + (beside ? 0 : 1000);
          // The two sides of a street are often dead level: the first keeps it.
          if (m < bestM - 0.01) [best, bestM] = [w, m];
        }
        if (!best) break;
        const { block, startM } = best.found!;
        place(block, shape, 1, best.r, startM);
        out.push({ block, r: best.r, startM });
        best.next = startM + best.dir * (widthM + rule.sideGapM);
        best.found = null;
      }
      return already.length > 0 ? out : out.filter((g) => out.length === 1 || besideOne(g.block, out.filter((o) => o !== g), []));
    };
    const besideOne = (b: Block, group: { block: Block }[], already: Block[]) => [...group.map((g) => g.block), ...already].some((o) => closer(o.whole, b.whole, NEIGHBOURS_M - 0.5) && geo.minDistanceBetweenPolygons(corners(o.whole), corners(b.whole)) < NEIGHBOURS_M - 0.01);

    const fill = (leftOut: MixShare[]) => {
      for (const pair of pairs) {
        const cursor = pair.map(() => 0);
        const turn = pair.map(() => 0);
        const step = (s: number): boolean => {
          const r = pair[s];
          const types = rule.dueTypes(rule.mixCycle[turn[s] % rule.mixCycle.length], gathered ? homes.filter((h) => !isLow(h.houseType)) : homes, leftOut);
          // Types with the same bedrooms share a shape, so one test covers them all.
          for (let startM = cursor[s]; startM < r.lengthM; startM += rule.probeStepM) {
            if (nothingFits(r, startM)) continue;
            const single = new Map<number, Block | null>();
            const one = (shape: HomeShape) => {
              const key = shape.frontageWidthM * 1000 + shape.totalDepthM;
              if (!single.has(key)) single.set(key, fits(r, shape, 1, startM));
              return single.get(key)!;
            };
            for (const t of types) {
              const shape = rule.shapeOf(t);
              const alone = one(shape);
              if (!alone) continue;
              for (let count = total === Infinity ? rule.longestRun(t) : Math.min(rule.longestRun(t), rule.roomInMix(t, homes, total, leftOut)); count >= 1; count--) {
                const block = count === 1 ? alone : fits(r, shape, count, startM);
                if (!block) continue;
                place(block, shape, count, r, startM);
                cursor[s] = startM + shape.frontageWidthM * count + rule.sideGapM;
                turn[s] += 1;
                return true;
              }
            }
            heldBack ||= !rule.draft && inMix.some((t) => !types.includes(t) && !(gathered && isLow(t)) && one(rule.shapeOf(t)) !== null);
            roomForOtherTypes ||= rule.unchosenTypes.some((t) => one(rule.shapeOf(t)) !== null);
          }
          cursor[s] = r.lengthM;
          return false;
        };
        for (let more = true; more; ) {
          more = false;
          for (let s = 0; s < pair.length; s++) if (step(s)) more = true;
        }
      }
    };
    // Go round again while it helps: a gap passed over because nothing due
    // fitted may suit a type that has since fallen behind. (Once is enough
    // for a rough layout: over 12 runs on four sites it found no better designs.)
    const fillUp = (leftOut: MixShare[]) => {
      for (let before = -1; homes.length > before && !(rule.draft && before >= 0); ) {
        before = homes.length;
        fill(leftOut);
      }
    };
    let gathered = false;
    const fillAll = (leftOut: MixShare[]) => {
      fillUp(leftOut);
      // Part of the mix fits nowhere on this site: don't hold the rest of it back.
      const none = rule.sharesWithNone(homes).filter((g) => !leftOut.includes(g));
      if (none.length > 0 && homes.length > 0) fillUp([...leftOut, ...none]);
    };
    if (bungalows === undefined) fillAll([]);
    if (homes.length <= beat) return { homes: [], heads, greens: [], roomForOtherTypes, heldBack };

    // That says how many bungalows the mix comes to here. Now lay it out as
    // anybody would: they go in first, all together, and the taller homes
    // fill the rest. Left where they fell they'd be scattered down the
    // terraces with two-storey homes over them (Callum, 26 Dec 2026).
    const lowHomes = bungalows ?? homes.filter((h) => isLow(h.houseType)).length;
    if (bungalows !== undefined || (bothKinds && lowHomes > 0 && lowHomes < homes.length)) {
      const startAgain = () => {
        homes = [];
        blocks = [];
        taken = new Map();
        failed = new Map();
      };
      startAgain();
      gathered = true;
      const shape = rule.shapeOf(rule.mixCycle.find(isLow)!);
      const together = gather(pairs.flat(), shape, lowHomes);
      startAgain();
      for (const g of together) place(g.block, shape, 1, g.r, g.startM);
      const theirs = blocks.slice();
      const theirShare = rule.sharesWithNone([]).filter((g) => g.types.every(isLow));
      fillAll(theirShare);
      // The rest may have come to more homes than before, and so to another bungalow. Only ever beside the others.
      while (!rule.draft && homes.length > 0 && rule.offMix([...homes, { ...homes[0], houseType: shape.houseType }]) <= rule.offMix(homes)) {
        const [one] = gather(pairs.flat(), shape, 1, theirs);
        if (!one) break;
        theirs.push(one.block);
        fillAll(theirShare);
      }
    }
    // Laid over each other at junctions, so this counts a little more road than there is.
    const roadM = paths.reduce((sum, p) => sum + pathLength(p), 0);
    const kept = leaveOpenSpace(
      homes,
      { shapes: [...roadBoxes.map(corners), ...heads.map(bayWithPavement)], areaM2: roadM * 2 * PLOT_FRONT + heads.length * BAY_WITH_PAVEMENT_M2 },
      rule.boundary,
      rule.nothingHere,
      rule.openSpace,
      rule.draft ? 4 : 2
    );
    // Making room for the green can cut one bungalow off from the rest. The plot goes with the green.
    const cutOff = bothKinds ? new Set(alone(kept.homes)) : new Set();
    return { homes: cutOff.size > 0 && kept.homes.length > 1 ? kept.homes.filter((h) => !cutOff.has(h)) : kept.homes, heads, greens: kept.greens, roomForOtherTypes, heldBack, bungalows: lowHomes, cutOff: cutOff.size };
  }
}
