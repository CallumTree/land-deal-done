// Homes along any set of roads, designed by the engine or placed by hand:
// a main road and side roads, straight or bent. Works from the road shapes alone,
// so every home is tested against every road, turning circle, keep-clear
// zone and other home, whatever angle they meet at.
//
// Everything here is in the engine's local frame.

import * as geo from "./geometry";
import * as rules from "./rules";
import { distanceToPath, nearestOnPath, offsetPath, pathAt, pathLength, roadOutline, SECOND_ENTRANCE, tightestRadius } from "./roadPath";
import type { Clearance } from "./clearance";
import type { MixShare } from "./mixPlan";
import { leaveOpenSpace, type OpenSpaceRule } from "./openSpace";
import type { BNGPoint, BNGPolygon, HouseTypeId, SideRoad } from "./types";

const HALF_ROAD = rules.ROAD_WIDTH_M / 2;
/** Road centreline to the front of a plot. */
const PLOT_FRONT = HALF_ROAD + rules.PAVEMENT_WIDTH_M;
const HEAD = rules.TURNING_HEAD_DIAMETER_M;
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
  /** Every place each road's turning circle could go; null = the road is short enough not to need one. */
  headChoices: (BNGPolygon[] | null)[];
}

/** Does this road need a turning circle? Vehicles may reverse up to 20m (Manual for Streets 6.7.2), measured from the kerb of the road it leaves. */
export function needsTurningCircle(isSideRoad: boolean, lengthM: number): boolean {
  return !isSideRoad || lengthM - HALF_ROAD > rules.MAX_REVERSE_M;
}

/** The first rule any hand-placed road breaks, in plain English, or where its turning circles can go. */
export function checkRoads(
  paths: BNGPoint[][],
  sideRoads: SideRoad[],
  boundary: BNGPolygon,
  nothingHere: BNGPolygon[],
  clearance?: Clearance
): CheckedRoads {
  const headChoices: (BNGPolygon[] | null)[] = [];
  for (let i = 0; i < paths.length; i++) {
    const reason = roadFault(i);
    if (reason) return { fault: { road: i, reason }, headChoices: [] };
  }
  return { fault: null, headChoices };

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
    if (!side && lengthM < HEAD) return `This road is too short. It needs at least ${HEAD}m to fit a turning circle.`;

    const inside = staysOnSite(path, boundary, !side, clearance);
    if (!inside.ok) {
      return inside.hugsEdge && geo.pointInPolygon(end, boundary)
        ? `${The} runs along the edge of the site here. Turn it further in.`
        : `${The} runs outside the site here.`;
    }
    if (tightestRadius(path) < rules.MIN_BEND_RADIUS_M) return `This bend is too tight for a bin lorry. Ease it out.`;
    for (let k = 1; k < path.length; k++) {
      const piece = roadOutline([path[k - 1], path[k]], rules.ROAD_WIDTH_M);
      if (piece && nothingHere.some((z) => geo.convexPolygonsOverlap(piece, z))) return `${The} crosses land marked “Nothing here”.`;
    }

    if (side) {
      const parent = paths[side.from] ?? paths[0];
      const along = pathAt(parent, side.at * pathLength(parent)).dir;
      if (Math.abs(geo.dot(along, pathAt(path, 0).dir)) > Math.cos((rules.MIN_JUNCTION_ANGLE_DEG * Math.PI) / 180) + 1e-6) {
        return "This side road leaves at too sharp an angle. Swing it round.";
      }
    }
    for (let j = 0; j < i; j++) if (roadsCollide(i, j)) return `${The} runs into another road here.`;

    if (!needsTurningCircle(side !== null, lengthM)) headChoices.push(null);
    else {
      const choices = headPositions(path).filter(
        (sq) =>
          ((clearance?.atLeast(geo.scale(geo.add(sq[0], sq[2]), 0.5)) ?? 0) > HEAD * 0.71 || geo.convexPolygonFullyInside(sq, boundary)) &&
          !nothingHere.some((z) => geo.convexPolygonsOverlap(sq, z)) &&
          // It may merge into the road it leaves or its own side roads, not into any other.
          paths.every((other, j) => j === i || related(i, j) || !pathTouches(other, sq))
      );
      if (choices.length === 0) return `There's no room for the ${HEAD}m turning circle at this end of the road.`;
      headChoices.push(choices);
    }
    return null;
  }

  function related(i: number, j: number): boolean {
    return (i > 0 && sideRoads[i - 1].from === j) || (j > 0 && sideRoads[j - 1].from === i);
  }

  /** Two roads need both their widths and both pavements between them, except where one leaves the other. */
  function roadsCollide(i: number, j: number): boolean {
    const clear = 2 * PLOT_FRONT - 0.05;
    const child = i > 0 && sideRoads[i - 1].from === j;
    // Two side roads may leave the same road opposite each other.
    const siblings = i > 0 && j > 0 && sideRoads[i - 1].from === sideRoads[j - 1].from;
    // At the sharpest junction allowed, this far out the two are clear of each other.
    const skipM = child ? clear / Math.sin((rules.MIN_JUNCTION_ANGLE_DEG * Math.PI) / 180) + 1 : siblings ? 5.5 : 0;
    const other = siblings ? trimStart(paths[j], 5.5) : paths[j];
    const lengthM = pathLength(paths[i]);
    for (let d = skipM; ; d += 1) {
      if (distanceToPath(other, pathAt(paths[i], Math.min(d, lengthM)).point) < clear) return d <= lengthM || !child;
      if (d >= lengthM) return false;
    }
  }
}

function trimStart(path: BNGPoint[], byM: number): BNGPoint[] {
  const total = pathLength(path);
  const kept = [pathAt(path, byM).point];
  let along = 0;
  for (let i = 1; i < path.length; i++) {
    along += geo.length(geo.sub(path[i], path[i - 1]));
    if (along > byM) kept.push(path[i]);
  }
  return total > byM ? kept : [path[path.length - 1], path[path.length - 1]];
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

/** Squares over the road's last stretch, centred first, then slid to either side. */
function headPositions(path: BNGPoint[]): BNGPolygon[] {
  const end = path[path.length - 1];
  const { dir } = pathAt(path, pathLength(path));
  const n: BNGPoint = [-dir[1], dir[0]];
  const at = (x: number, back: number): BNGPoint => geo.add(end, geo.add(geo.scale(n, x), geo.scale(dir, -back)));
  return [0, HEAD / 2, -HEAD / 2, 2, -2, 4, -4, 6, -6].map((o) => [
    at(o - HEAD / 2, HEAD),
    at(o + HEAD / 2, HEAD),
    at(o + HEAD / 2, 0),
    at(o - HEAD / 2, 0),
  ]);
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
  /** Longest run of joined homes of this type: its block limit, or less when the mix only wants a few of them. */
  longestRun: (t: HouseTypeId) => number;
  /** Homes beyond their share of the mix. They count for nothing when layouts are compared. */
  offMix: (homes: PlacedHome[]) => number;
  /** Types the user left out — only tested, to say when they would have fitted. */
  unchosenTypes: HouseTypeId[];
  /** Quick preview: one arrangement instead of trying several. */
  draft: boolean;
  openSpace: OpenSpaceRule;
  /** The one road given is already there, outside the site: homes on its near side only, no new road or pavement. */
  existingRoad?: boolean;
  /** Stop once a layout can't beat this many homes in the mix. */
  mustBeat?: number;
  /** Speeds up the "is it on the buildable land" tests when many layouts are tried. */
  clearance?: Clearance;
}

export interface Placement {
  homes: PlacedHome[];
  heads: BNGPolygon[];
  /** Land kept as open space, including any plots given up for it. */
  greens: BNGPolygon[];
  roomForOtherTypes: boolean;
  /** A type in the mix would have fitted somewhere, but had already had its share. */
  heldBack: boolean;
}

/** A rectangle at any angle: centre, the direction of its width, and half its width and depth. */
interface Box {
  c: BNGPoint;
  u: BNGPoint;
  hw: number;
  hd: number;
  r: number;
}

const box = (c: BNGPoint, u: BNGPoint, hw: number, hd: number): Box => ({ c, u, hw, hd, r: Math.hypot(hw, hd) });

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
  lengthM: number;
  /** +1 = left of the road, -1 = right. */
  side: 1 | -1;
}

function row(path: BNGPoint[], side: 1 | -1): Row {
  const line = offsetPath(path, side * PLOT_FRONT);
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + geo.length(geo.sub(line[i], line[i - 1])));
  return { line, along, lengthM: along[along.length - 1], side };
}

/** The road outside the edge the entrance is on, placed so homes along it start just inside the boundary offset. Local frame: that edge lies along Y = 0. */
export function existingRoadPath(site: BNGPolygon): BNGPoint[] {
  const ccw = geo.ensureCCW(site);
  const i = geo.nearestEdgeIndex(ccw, [0, 0]);
  const [a, b] = [ccw[i], ccw[(i + 1) % ccw.length]];
  const dir = geo.normalize(geo.sub(b, a));
  const out = geo.scale([dir[1], -dir[0]], PLOT_FRONT - rules.BOUNDARY_OFFSET_M);
  return [geo.add(a, out), geo.add(b, out)];
}

/** The three sides of a turning circle that homes can face: all but the one the road comes in on. */
function headRows(head: BNGPolygon): Row[] {
  const centre = geo.scale(geo.add(head[0], head[2]), 0.5);
  return ([[1, 2], [2, 3], [3, 0]] as const).map(([i, j]) => {
    const out = geo.scale(geo.normalize(geo.sub(geo.scale(geo.add(head[i], head[j]), 0.5), centre)), rules.PAVEMENT_WIDTH_M);
    const line = [geo.add(head[i], out), geo.add(head[j], out)];
    const d = geo.sub(line[1], line[0]);
    return { line, along: [0, HEAD], lengthM: HEAD, side: d[0] * out[1] - d[1] * out[0] > 0 ? 1 : -1 };
  });
}

/** Where a straight block `widthM` long sits with its first corner about `startM` along the row, or null if the bend would leave a home too far back. */
function seat(r: Row, startM: number, widthM: number): { front: BNGPoint; u: BNGPoint; back: BNGPoint } | null {
  if (startM + widthM > r.lengthM + 1e-6) return null;
  const { point, dir } = pathAt(r.line, startM + widthM / 2);
  const back: BNGPoint = [-dir[1] * r.side, dir[0] * r.side];
  if (r.line.length === 2) return { front: point, u: dir, back };
  let most = -Infinity;
  let least = Infinity;
  for (let i = 1; i < r.line.length; i++) {
    if (r.along[i] < startM - 5 || r.along[i - 1] > startM + widthM + 5) continue;
    const a = geo.sub(r.line[i - 1], point);
    const b = geo.sub(r.line[i], point);
    const ax = geo.dot(a, dir);
    const bx = geo.dot(b, dir);
    if (Math.max(ax, bx) < -widthM / 2 || Math.min(ax, bx) > widthM / 2 || Math.abs(bx - ax) < 1e-9) continue;
    const ay = geo.dot(a, back);
    const by = geo.dot(b, back);
    for (const x of [Math.max(-widthM / 2, Math.min(ax, bx)), Math.min(widthM / 2, Math.max(ax, bx))]) {
      const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
      most = Math.max(most, y);
      least = Math.min(least, y);
    }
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

/** Fill both sides of every road, trying a few arrangements and keeping the one with most homes in the mix. */
export function placeHomes(paths: BNGPoint[][], headChoices: (BNGPolygon[] | null)[], rule: PlacementRules): Placement {
  const mainFirst = paths.map((_, i) => i);
  const orders = paths.length > 1 && !rule.draft ? [mainFirst, [...mainFirst.slice(1), 0]] : [mainFirst];
  const rows = paths.map((p) => (rule.existingRoad ? [row(p, 1)] : [row(p, 1), row(p, -1)]));
  const roadBoxes = (rule.existingRoad ? [] : paths).flatMap((p) =>
    p.slice(1).map((b, i) => {
      const step = geo.sub(b, p[i]);
      return box(geo.scale(geo.add(p[i], b), 0.5), geo.normalize(step), geo.length(step) / 2, PLOT_FRONT);
    })
  );

  const worth = (p: Placement) => p.homes.length - rule.offMix(p.homes);
  let best: Placement | null = null;
  for (const order of orders) {
    let heads = headChoices.map((c) => c?.[0] ?? null);
    let result = solve(order, heads, Math.max(rule.mustBeat ?? -1, best ? worth(best) : -1));
    // Each turning circle in turn: is there a better side for it to bulge?
    if (!rule.draft) {
      headChoices.forEach((choices, i) => {
        // Hard over to each side, where that fits, leaves the other side free for homes.
        for (const head of (choices ?? []).slice(1, 3)) {
          const tryHeads = heads.map((h, k) => (k === i ? head : h));
          const other = solve(order, tryHeads, worth(result));
          if (worth(other) > worth(result)) [result, heads] = [other, tryHeads];
        }
      });
    }
    if (!best || worth(result) > worth(best)) best = result;
  }
  return best!;

  /** Gives up early, with no homes, once it can't place more than `beat` homes. */
  function solve(order: number[], headList: (BNGPolygon | null)[], beat: number): Placement {
    const heads = headList.filter((h): h is BNGPolygon => h !== null);
    const headBoxes = heads.map((h) => box(geo.scale(geo.add(h[0], h[2]), 0.5), geo.normalize(geo.sub(h[1], h[0])), HEAD / 2, HEAD / 2));
    const homes: PlacedHome[] = [];
    const blocks: Block[] = [];
    let roomForOtherTypes = false;
    let heldBack = false;
    const inMix = [...new Set(rule.mixCycle)]; // the cycle repeats each type by its weight, up to thousands of times
    const pairs = [...order.map((i) => rows[i]), ...heads.map(headRows)];

    // Homes are only ever added while a site is being filled, so a spot that
    // fails once has failed for good. Later rounds ask about the same spots,
    // and this answers most of them without measuring anything.
    const failed = new Map<Row, Map<number, Set<number>>>();
    const fits = (r: Row, shape: HomeShape, count: number, startM: number): Block | null => {
      const widthM = shape.frontageWidthM * count;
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
      if (rule.clearance && rule.clearance.atMost(whole.c) < Math.min(whole.hw, whole.hd) - 0.01) return null;
      if (headBoxes.some((h) => closer(whole, h, 0))) return null;
      if (blocks.some((b) => closer(whole, b.whole, rule.sideGapM - 1e-6))) return null;
      // 5mm: its own road touches it along the whole front.
      if (roadBoxes.some((b) => closer(whole, b, -0.005))) return null;
      const outline = corners(whole);
      if ((rule.clearance?.atLeast(whole.c) ?? 0) < whole.r && !geo.convexPolygonFullyInside(outline, rule.buildable)) return null;
      if (rule.nothingHere.some((z) => geo.convexPolygonsOverlap(outline, z))) return null;

      const house = box(at(shape.drivewayDepthM + shape.footprintDepthM / 2), s.u, widthM / 2, shape.footprintDepthM / 2);
      if (rule.noHomes.length > 0) {
        const walls = corners(house);
        if (rule.noHomes.some((z) => geo.convexPolygonsOverlap(walls, z))) return null;
      }
      const houseBack = shape.drivewayDepthM + shape.footprintDepthM;
      const view = box(at(houseBack + rule.backToBackM / 2), s.u, widthM / 2, rule.backToBackM / 2);
      for (const b of blocks) {
        if (geo.dot(b.back, s.back) < -0.5 && (closer(view, b.house, -1e-6) || closer(b.view, house, -1e-6))) return null;
      }
      if (rule.existingRoad) return { whole, house, back: s.back, view };
      const pavement = box(at(-rules.PAVEMENT_WIDTH_M / 2), s.u, widthM / 2, rules.PAVEMENT_WIDTH_M / 2);
      // A home facing a turning circle has its pavement right against it, so touching is fine.
      if (headBoxes.some((h) => closer(pavement, h, -1e-7))) return null;
      const strip = corners(pavement);
      if (!geo.convexPolygonFullyInside(strip, rule.boundary) || rule.nothingHere.some((z) => geo.convexPolygonsOverlap(strip, z))) return null;
      return { whole, house, back: s.back, view };
    };

    const place = (b: Block, shape: HomeShape, count: number) => {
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

    const fill = (leftOut: MixShare[]) => {
      for (const pair of pairs) {
        const cursor = pair.map(() => 0);
        const turn = pair.map(() => 0);
        const step = (s: number): boolean => {
          const r = pair[s];
          const types = rule.dueTypes(rule.mixCycle[turn[s] % rule.mixCycle.length], homes, leftOut);
          // Types with the same bedrooms share a shape, so one test covers them all.
          for (let startM = cursor[s]; startM < r.lengthM; startM += rule.probeStepM) {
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
              for (let count = rule.longestRun(t); count >= 1; count--) {
                const block = count === 1 ? alone : fits(r, shape, count, startM);
                if (!block) continue;
                place(block, shape, count);
                cursor[s] = startM + shape.frontageWidthM * count + rule.sideGapM;
                turn[s] += 1;
                return true;
              }
            }
            heldBack ||= !rule.draft && inMix.some((t) => !types.includes(t) && one(rule.shapeOf(t)) !== null);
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
    fillUp([]);
    // Part of the mix fits nowhere on this site: don't hold the rest of it back.
    const none = rule.sharesWithNone(homes);
    if (none.length > 0 && homes.length > 0) fillUp(none);
    if (homes.length <= beat) return { homes: [], heads, greens: [], roomForOtherTypes, heldBack };
    // Laid over each other at junctions, so this counts a little more road than there is.
    const roadM = (rule.existingRoad ? [] : paths).reduce((sum, p) => sum + pathLength(p), 0);
    const kept = leaveOpenSpace(
      homes,
      { shapes: [...roadBoxes.map(corners), ...heads], areaM2: roadM * 2 * PLOT_FRONT + heads.length * HEAD * (HEAD - 2 * PLOT_FRONT) },
      rule.boundary,
      rule.nothingHere,
      rule.openSpace,
      rule.draft ? 4 : 2
    );
    return { homes: kept.homes, heads, greens: kept.greens, roomForOtherTypes, heldBack };
  }
}
