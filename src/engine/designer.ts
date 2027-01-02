// Designs the roads by itself. Tries many complete road patterns, fills
// each with homes using the same filler and the same rules as a road
// placed by hand (userRoads.ts), keeps the best few and keeps improving
// them with small changes.
//
// A design is just a main road and side roads, exactly what the user can
// drag, so any result can be picked up and changed by hand.
//
// Everything here is in the engine's local frame: the entrance is at
// [0, 0] and +Y points straight into the site.

import * as geo from "./geometry";
import * as rules from "./rules";
import { HEAD_AS_ROAD_M } from "../rules/roadRates";
import { averagePlot, estimator } from "./estimate";
import { clipToSite } from "./clip";
import { dependsOn, layRoads, nearestOnPath, pathAt, pathLength, roadOutline, SECOND_ENTRANCE } from "./roadPath";
import { BAY_WITH_PAVEMENT_M2, LEAST_DEAD_END_M } from "./turningBay";
import { checkRoads, deadEnds, deadEndsPaidFor, runsThrough, MIN_SIDE_ROAD_M, placeHomes, type Arrangement, type Placement, type PlacementRules } from "./userRoads";
import { offered, type DesignLabel, type WorkedOut } from "./options";
import type { BNGPoint, BNGPolygon, SideRoad } from "./types";

export interface RoadDesign {
  end: BNGPoint;
  bend: BNGPoint | null;
  sideRoads: SideRoad[];
  /** Where the road from the second way in starts, when there is one. */
  second?: BNGPoint;
}

export interface Designed extends WorkedOut {
  label: DesignLabel;
  design: RoadDesign;
  arrangement?: Arrangement;
}

/** A design worth working out in full, with what a rough look at it came to. */
export interface Leader<Plan> {
  plan: Plan;
  value: number;
}

export interface DesignerInput {
  rules: PlacementRules;
  /** Most rough layouts to try. */
  tries: number;
  /** Stop after this long, ms, with the best found so far. */
  timeBudgetMs: number;
  /** How many of the best to work out in full at the end. */
  finalists: number;
  /** The design moved onto the grid it will be saved and dragged on. */
  snapped: (d: RoadDesign) => RoadDesign;
  /** A design to try alongside the rest, and to stay with unless something is clearly better. */
  start?: RoadDesign | null;
  /** Roads somebody has set. The search only adds to them: more side roads, and ways through between them. */
  keep?: RoadDesign | null;
  /** Which of so many searches side by side this is. They share out the starting patterns between them. */
  part?: { nth: number; of: number };
  /** Time goes by looks taken, not the clock. */
  counted?: boolean;
  seed?: number;
  /** Other places a road may come in. One is used at most, and only where it helps. */
  otherWaysIn: BNGPoint[];
  /** What a layout costs in walls and earth on the real ground, in homes. None on a flat site. */
  onGround?: {
    /** From the roads alone, quickly. */
    guess: (paths: BNGPoint[][]) => number;
    cost: (paths: BNGPoint[][], placed: Placement) => number;
  };
}

/** Most side roads one site can have. Matches what dragging and share links allow. */
export const MAX_SIDE_ROADS = 10;
const ORIGIN: BNGPoint = [0, 0];
/**
 * Layouts are compared on homes in the mix asked for, less what their roads
 * cost, in homes. A metre of road costs about £1,360 (rules/roadRates.ts),
 * or £1,530 with contingency and interest. A home at Pembrokeshire's prices
 * leaves about £34,000 before any road is paid for. So a road has to earn its
 * keep: 100m of it, or ten turning bays, wipes out four or five homes.
 */
const ROAD_COST = 0.045;
/**
 * What each dead end after the first counts against a layout, in homes, on
 * top of what its turning bay costs. One is how most small sites are built.
 * On bigger ones councils want streets that join up: England's national
 * policy asks for "permeable street networks" (NPPF 2026, TR4), and guides
 * such as Surrey's allow a cul-de-sac only where nothing else works. Two is
 * our own choice: it sends the search looking for a way round, which it
 * otherwise seldom finds.
 */
const DEAD_END = 2;
const COSTS = { perM: ROAD_COST, bay: ROAD_COST * HEAD_AS_ROAD_M, deadEnd: DEAD_END };
/** How much of the search goes on quick guesses before anything is worked out properly. */
const GUESSES_PER_TRY = 5;
const GUESSING_SHARE = 0.5;
/** How often a change aims a new road at land nothing is using. */
const INTO = 0.2;
/** The narrowest gap a road with a pavement on one side could get through, less the metre grid it's looked for on. */
const NARROWEST_M = rules.ROAD_WIDTH_M + rules.PAVEMENT_WIDTH_M - 1;
/** How often a change joins one road to another. */
const LINKING = 0.15;

/** Repeatable random numbers, so the same site always gets the same design. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const unit = (rad: number): BNGPoint => [Math.sin(rad), Math.cos(rad)];
const turn = (v: BNGPoint, rad: number): BNGPoint => [v[0] * Math.cos(rad) - v[1] * Math.sin(rad), v[0] * Math.sin(rad) + v[1] * Math.cos(rad)];

/** The best designs, most homes first. Empty when no road with homes fits. */
export function designRoads(input: DesignerInput): Designed[] {
  return designer(input).search();
}
/**
 * Only looks. Working one design out in full takes longer than trying
 * hundreds roughly, so when several searches run side by side they compare
 * notes first and only the best of them all is worked out (lib/search.ts).
 */
export const scoutRoads = (input: DesignerInput): Scout<RoadDesign> => designer(input).scout;
/** How long to look: this many looks (a quick guess is one, working a design out roughly is twelve), or this long if the machine is slow. */
export interface Enough {
  looks: number;
  ms: number;
}
/** Work that stops for breath every so often, so whoever is running it can call it off. */
export type Pausing<T = void> = Generator<void, T, void>;
/** One search. Looking comes first, from nothing. Polishing carries on from the best that any search has found. */
export interface Scout<Plan> {
  /** `start`: a design to weigh up alongside. */
  look(most: Enough, start: Plan | null): Pausing<Leader<Plan>[]>;
  polish(most: Enough, best: Plan[]): Pausing<Leader<Plan>[]>;
}
export function toTheEnd<T>(work: Pausing<T>): T {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
/** Works these out in full, best first. */
export const finishRoads = (input: DesignerInput, designs: RoadDesign[]): Designed[] => designer(input).finishAll(designs);

function designer(input: DesignerInput) {
  const rule = input.rules;
  const boundary = rule.boundary;
  const rand = random(20261222 + (input.seed ?? 0));
  /** Looks so far, in quick guesses. Working one out roughly takes about twelve times as long. */
  let looks = 0;
  const ROUGHLY = 12;
  let most: Enough = { looks: Infinity, ms: input.timeBudgetMs };
  let from = { looks: 0, at: performance.now() };
  const allow = (enough: Enough) => {
    most = enough;
    from = { looks, at: performance.now() };
  };
  /** How much of what's allowed has gone, 0 to 1. */
  const gone = () => Math.max((looks - from.looks) / most.looks, input.counted ? 0 : (performance.now() - from.at) / most.ms);
  const outOfTime = () => gone() > 1;
  const BREATH_MS = 40;
  let lastBreath = performance.now();
  function* breath(): Pausing {
    if (performance.now() - lastBreath < BREATH_MS) return;
    yield;
    lastBreath = performance.now();
  }
  const barred = rule.nothingHere;
  const depthM = Math.min(...rule.mixCycle.map((t) => rule.shapeOf(t).totalDepthM));
  const front = rules.ROAD_WIDTH_M / 2 + rules.PAVEMENT_WIDTH_M;
  /** Two parallel roads with a row of homes on each, gardens back to back. */
  const pitchM = 2 * (front + depthM);
  const reach = Math.max(...boundary.map((p) => geo.length(p)));

  /** How far a road can run from `from` along `dir` before it leaves the site or meets barred land. */
  const run = (from: BNGPoint, dir: BNGPoint): number => {
    let hit = Infinity;
    const far = geo.add(from, geo.scale(dir, reach * 2));
    const cross = (ring: BNGPolygon) => {
      ring.forEach((a, i) => {
        const p = geo.lineIntersection(from, far, a, ring[(i + 1) % ring.length]);
        if (!p) return;
        const d = geo.dot(geo.sub(p, from), dir);
        if (d > 1 && geo.distancePointToSegment(p, a, ring[(i + 1) % ring.length]) < 1e-3) hit = Math.min(hit, d);
      });
    };
    cross(boundary);
    barred.forEach(cross);
    return hit === Infinity ? 0 : hit;
  };

  const rough: PlacementRules = { ...rule, probeStepM: 2, draft: true, countOnly: true, unchosenTypes: [] };
  const seen = new Map<string, number>();
  let tried = 0;

  const plot = averagePlot(rule);
  const lay = (d: RoadDesign) => layRoads(ORIGIN, d.end, d.bend, d.sideRoads, d.second);
  const score = (got: { homes: number; offMix: number; roadM: number; ground: number; stops: number; placed: Placement }) =>
    Math.min(got.homes - got.offMix, rule.aim?.homes ?? Infinity) - COSTS.perM * got.roadM - COSTS.bay * got.placed.heads.length - COSTS.deadEnd * got.stops - got.ground;

  const attempt = (d: RoadDesign, how: PlacementRules): { homes: number; offMix: number; roadM: number; ground: number; stops: number; placed: Placement } | null => {
    const paths = lay(d);
    const { fault, headChoices } = checkRoads(paths, d.sideRoads, boundary, barred, rule.onSite, { homeWidthM: plot.widthM });
    if (fault) return null;
    const placed = placeHomes(paths, headChoices, how);
    return { homes: placed.homes.length, offMix: rule.offMix(placed.homes), roadM: paths.reduce((s, p) => s + pathLength(p), 0), ground: input.onGround?.cost(paths, placed) ?? 0, stops: deadEndsPaidFor(d.sideRoads, paths), placed };
  };

  interface Entry {
    design: RoadDesign;
    value: number;
  }
  const pool: Entry[] = [];
  const POOL = 24;
  const keep = (into: Entry[], e: Entry, most: number) => {
    if (into.length >= most && e.value <= into[into.length - 1].value) return;
    let i = into.length;
    while (i > 0 && into[i - 1].value < e.value) i--;
    into.splice(i, 0, e);
    if (into.length > most) into.pop();
  };
  const nameOf = (d: RoadDesign) => [d.end, d.bend ?? [], d.second ?? [], ...d.sideRoads.flatMap((s) => [[s.from, s.at], s.joins ? [s.joins.road, s.joins.at, 0] : s.end, s.bend ?? []])].map((p) => p.map((v) => v.toFixed(1)).join()).join("|");

  // Where a second way in is possible, the best with it and the best without are both kept, so there's always the choice:
  // the council may want a through road, or its highways officer may not agree to one.
  const KIND = 4;
  const kinds = input.otherWaysIn.length > 0 && !rule.draft ? { through: [] as Entry[], oneWay: [] as Entry[] } : null;
  const kindOf = (d: RoadDesign): Entry[] | null => kinds && (d.second ? kinds.through : kinds.oneWay);
  const { keep: kept = null } = input;
  const samePlace = (a: BNGPoint | null | undefined, b: BNGPoint | null | undefined) => (a && b ? geo.length(geo.sub(a, b)) < 0.02 : !a === !b);
  /** Every road that was set is still there, in the same place and with the same number. */
  const keeps = (d: RoadDesign) =>
    !kept ||
    (samePlace(d.end, kept.end) &&
      samePlace(d.bend, kept.bend) &&
      (!kept.second || samePlace(d.second, kept.second)) &&
      kept.sideRoads.every((k, i) => {
        const s = d.sideRoads[i];
        return s && s.from === k.from && Math.abs(s.at - k.at) < 0.0002 && samePlace(s.bend, k.bend) && s.joins?.road === k.joins?.road && (k.joins ? Math.abs(s.joins!.at - k.joins.at) < 0.0002 : samePlace(s.end, k.end));
      }));
  /**
   * Two ways in and no way between them: two estates back to back, with two junctions to pay for. Never worth showing,
   * unless the land itself is in two halves and no road could get from one to the other.
   */
  const isSplit = (d: RoadDesign) => d.second !== undefined && !runsThrough(d.sideRoads) && canReach(d.second);
  const reached = new Map<string, boolean>();
  function canReach(second: BNGPoint): boolean {
    const known = reached.get(String(second));
    if (known !== undefined) return known;
    // Spreads out from the entrance a metre at a time, wherever the middle of a road could go.
    const open = ([x, y]: BNGPoint) => {
      const p: BNGPoint = [x, y];
      if (!geo.pointInPolygon(p, boundary) || barred.some((z) => geo.pointInPolygon(p, z))) return false;
      return [boundary, ...barred].every((ring) => ring.every((a, i) => geo.distancePointToSegment(p, a, ring[(i + 1) % ring.length]) >= NARROWEST_M / 2));
    };
    const seen = new Set<string>();
    // A way in is on the boundary, where there's never room, so start from anywhere near it that has some.
    const nearBy = ([x, y]: BNGPoint) => Array.from({ length: 21 * 21 }, (_, k): BNGPoint => [Math.round(x) + (k % 21) - 10, Math.round(y) + Math.floor(k / 21) - 10]).filter(open);
    const queue = nearBy(ORIGIN);
    queue.forEach((p) => seen.add(String(p)));
    const goals = new Set(nearBy(second).map(String));
    let found = false;
    for (let p = queue.pop(); p && !found; p = queue.pop()) {
      if (goals.has(String(p))) found = true;
      for (const next of [[p[0] + 1, p[1]], [p[0] - 1, p[1]], [p[0], p[1] + 1], [p[0], p[1] - 1]] as BNGPoint[]) {
        if (seen.has(String(next))) continue;
        seen.add(String(next));
        if (open(next)) queue.push(next);
      }
    }
    reached.set(String(second), found);
    return found;
  }
  /** The kind the best so far isn't. */
  const otherKind = (): Entry[] | null => kinds && (pool[0]?.design.second ? kinds.oneWay : kinds.through);
  const earns = (into: Entry[] | null, value: number, most: number) => into !== null && (into.length < most || value > into[into.length - 1].value);

  // Two ways to judge a design. `guess` takes about a thirtieth of the time
  // of `consider`, and puts designs in very nearly the same order.
  const estimate = estimator(rule, plot, COSTS);
  const guessed = new Set<string>();
  let guesses = 0;
  const guess = (d: RoadDesign) => {
    const key = nameOf(d);
    if (guessed.has(key) || isSplit(d) || !keeps(d)) return;
    guessed.add(key);
    guesses++;
    looks++;
    const paths = lay(d);
    let value = estimate.homes(paths, d.sideRoads);
    if (value <= 0) return;
    const kind = kindOf(d);
    const worthKeeping = () => earns(pool, value, POOL) || earns(kind, value, KIND);
    if (input.onGround && worthKeeping()) value -= input.onGround.guess(paths);
    if (!worthKeeping()) return;
    // Checking the roads are legal takes longer than the guess, so it's left till last.
    if (checkRoads(paths, d.sideRoads, boundary, barred, rule.onSite, { homeWidthM: plot.widthM }).fault !== null) return;
    keep(pool, { design: d, value }, POOL);
    if (kind) keep(kind, { design: d, value }, KIND);
  };
  /** The designs with most homes, however much road they take: kept to offer as another option. */
  const fullest: Entry[] = [];
  const consider = (drawn: RoadDesign): number => {
    // On the grid it will be saved on, or a road that only just fits here can only just fail there.
    const d = input.snapped(drawn);
    const key = nameOf(d);
    const known = seen.get(key);
    if (known !== undefined) return known;
    tried++;
    looks += ROUGHLY;
    if (isSplit(d) || !keeps(d)) return -Infinity;
    const kind = kindOf(d);
    const lists = [pool, ...(rule.aim ? [] : [fullest]), ...(kind ? [kind] : [])];
    const got = attempt(d, pool.length < POOL || (!rule.aim && fullest.length < 4) || (kind && kind.length < KIND) ? rough : { ...rough, mustBeat: Math.floor(Math.min(...lists.map((l) => l[l.length - 1].value))) });
    const value = got ? score(got) : -Infinity;
    seen.set(key, value);
    if (got && got.homes > 0 && !rule.draft && !rule.aim) {
      keep(fullest, { design: d, value: got.homes - got.offMix - got.roadM * 0.01 }, 4);
    }
    if (got && got.homes > 0) keep(pool, { design: d, value }, POOL);
    if (got && got.homes > 0 && kind) keep(kind, { design: d, value }, KIND);
    return value;
  };

  /** A side road from `at` along its parent, as long as fits, less `short`. */
  const spur = (d: RoadDesign, from: number, at: number, dir: BNGPoint, short: number): SideRoad | null => {
    const parent = lay(d)[from];
    const start = pathAt(parent, at * pathLength(parent)).point;
    const lengthM = run(start, dir) - short;
    return lengthM < MIN_SIDE_ROAD_M ? null : { from, at, end: geo.add(start, geo.scale(dir, lengthM)) };
  };

  /** Road `i` carried on to the nearest place on road `j`, or null where it can't be. */
  const carriedTo = (d: RoadDesign, paths: BNGPoint[][], i: number, j: number): RoadDesign | null => {
    const s = d.sideRoads[i - 1];
    if (!s || s.joins || i === j || s.from === j || dependsOn(d.sideRoads, j, i)) return null;
    const joins = { road: j, at: nearly(nearestOnPath(paths[j], paths[i][paths[i].length - 1]).at, paths[j]) };
    return { ...d, sideRoads: d.sideRoads.map((o, k) => (k === i - 1 ? { from: s.from, at: s.at, end: pathAt(paths[j], joins.at * pathLength(paths[j])).point, joins } : o)) };
  };
  /** A new road from road `i` at `at` to road `j`. */
  const linked = (d: RoadDesign, paths: BNGPoint[][], i: number, at: number, j: number, to: number): RoadDesign | null => {
    if (i === j || d.sideRoads.length >= MAX_SIDE_ROADS) return null;
    return { ...d, sideRoads: [...d.sideRoads, { from: i, at, end: pathAt(paths[j], to * pathLength(paths[j])).point, joins: { road: j, at: to } }] };
  };
  /** On the grid, and right at the end of a road when it's nearly there. */
  const nearly = (at: number, path: BNGPoint[]) => ((1 - at) * pathLength(path) < rules.PAST_JUNCTION_M ? 1 : Math.round(at * 1000) / 1000);
  /** Dead ends joined to each other, nearest pairs first, until none are left that can be. */
  const joinedUp = (d: RoadDesign): RoadDesign[] => {
    const out: RoadDesign[] = [];
    for (let now = d; now.sideRoads.length < MAX_SIDE_ROADS; ) {
      const paths = lay(now);
      const dead = deadEnds(now.sideRoads, paths).flatMap((is, i) => (is ? [i] : []));
      const ways = dead.flatMap((i) => {
        const end = paths[i][paths[i].length - 1];
        return paths.flatMap((p, j) => {
          if (j === i) return [];
          const near = nearestOnPath(p, end);
          const at = dead.includes(j) && geo.length(geo.sub(p[p.length - 1], end)) < near.distanceM * 1.6 ? 1 : nearly(near.at, p);
          return [{ m: geo.length(geo.sub(pathAt(p, at * pathLength(p)).point, end)), to: () => linked(now, paths, i, 1, j, at) ?? null }, { m: near.distanceM, to: () => carriedTo(now, paths, i, j) }];
        });
      });
      let next: RoadDesign | null = null;
      for (const w of ways.sort((a, b) => a.m - b.m).slice(0, 12)) {
        const tried = w.m > 8 && w.m < 120 ? w.to() : null;
        if (tried && keeps(tried) && checkRoads(lay(tried), tried.sideRoads, boundary, barred, rule.onSite).fault === null) {
          next = tried;
          break;
        }
      }
      if (!next) break;
      out.push((now = next));
    }
    return out;
  };

  /**
   * One street all the way round, `inM` from the edge: homes on its outside
   * back onto the boundary, and those inside back onto each other.
   */
  const rings = (inM: number, mostCorners: number): RoadDesign[] => {
    const site = geo.ensureCCW(boundary);
    const strips = site.flatMap((a, i) => {
      const b = site[(i + 1) % site.length];
      const m = geo.length(geo.sub(b, a));
      if (m < 0.1) return [];
      const past = geo.scale(geo.sub(b, a), inM / 2 / m);
      return [roadOutline([geo.sub(a, past), geo.add(b, past)], 2 * inM)!];
    });
    const inside = (clipToSite([site], site, [...strips, ...barred]) ?? []).map(([outer]) => geo.stripClosingDuplicate(outer)).sort((a, b) => geo.area(b) - geo.area(a))[0];
    if (!inside || inside.length < 3) return [];
    // Only the corners that matter.
    let ring = geo.ensureCCW(inside);
    for (;;) {
      const least = ring.map((p, i) => ({ i, m: geo.distancePointToSegment(p, ring[(i - 1 + ring.length) % ring.length], ring[(i + 1) % ring.length]) })).reduce((a, b) => (b.m < a.m ? b : a));
      if (ring.length <= 3 || (least.m > 6 && ring.length <= mostCorners)) break;
      ring = ring.filter((_, i) => i !== least.i);
    }
    // In from the entrance to the nearest place on it, or to a corner.
    const loop = [...ring, ring[0]];
    const near = nearestOnPath(loop, ORIGIN);
    const gates = [pathAt(loop, near.at * pathLength(loop)).point, ...ring.filter((p) => geo.length(p) < near.distanceM * 1.5 + 20)];
    return gates.flatMap((gate) => {
      if (geo.length(gate) < MIN_SIDE_ROAD_M) return [];
      const from = Math.floor(ring.findIndex((p, i) => geo.distancePointToSegment(gate, p, ring[(i + 1) % ring.length]) < 0.1));
      if (from < 0) return [];
      // Once each way round, because the last piece is the one that has to fit.
      const corners = Array.from({ length: ring.length }, (_, k) => ring[(from + 1 + k) % ring.length]).filter((p) => geo.length(geo.sub(p, gate)) > 12);
      return [corners, [...corners].reverse()].map((way): RoadDesign => ({
        end: gate,
        bend: null,
        sideRoads: [...way.map((end, k): SideRoad => ({ from: k, at: 1, end })), { from: way.length, at: 1, end: gate, joins: { road: 0, at: 1 } }],
      }));
    }).filter((d) => d.sideRoads.length <= MAX_SIDE_ROADS);
  };

  /** Roads that could come in from a second way in. */
  const secondRoads: { second: BNGPoint; road: SideRoad }[] = [];
  const withSecond = (d: RoadDesign, second: BNGPoint, road: SideRoad): RoadDesign => ({ ...d, second, sideRoads: [...d.sideRoads, road] });

  // ------------------------------------------------ small changes to a design
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)];
  const nudge = (p: BNGPoint, m: number): BNGPoint => [p[0] + (rand() - 0.5) * 2 * m, p[1] + (rand() - 0.5) * 2 * m];
  const drop = (d: RoadDesign, road: number): RoadDesign => {
    const index = new Map([[0, 0], [SECOND_ENTRANCE, SECOND_ENTRANCE]]);
    const sideRoads: SideRoad[] = [];
    d.sideRoads.forEach((s, i) => {
      const from = index.get(s.from);
      if (i + 1 === road || from === undefined) return;
      sideRoads.push({ ...s, from });
      index.set(i + 1, sideRoads.length);
    });
    // One that ran into a road that's gone stops where it was.
    const { second, ...rest } = d;
    return { ...rest, ...(second && sideRoads.some((s) => s.from === SECOND_ENTRANCE) && { second }), sideRoads: sideRoads.map(({ joins, ...s }) => (joins && index.has(joins.road) ? { ...s, joins: { ...joins, road: index.get(joins.road)! } } : s)) };
  };
  const change = (d: RoadDesign): RoadDesign | null => {
    const roll = rand();
    const step = pick([1.5, 4, 10, 25]);
    const n = d.sideRoads.length;
    if (secondRoads.length > 0 && n < MAX_SIDE_ROADS && !d.second && rand() < 0.15) {
      const { second, road } = pick(secondRoads);
      const added = withSecond(d, second, road);
      return canReach(second) ? carriedTo(added, lay(added), n + 1, Math.floor(rand() * (n + 1))) : added;
    }
    if (n > 0 && rand() < LINKING) {
      const paths = lay(d);
      const [i, j] = [Math.floor(rand() * (n + 1)), Math.floor(rand() * (n + 1))];
      if (i === j) return null;
      if (rand() < 0.4) return carriedTo(d, paths, i, j);
      const at = rand() < 0.7 ? 1 : Math.round((0.6 + 0.4 * rand()) * 1000) / 1000;
      const from = pathAt(paths[i], at * pathLength(paths[i])).point;
      return linked(d, paths, i, at, j, rand() < 0.4 ? 1 : nearly(nearestOnPath(paths[j], from).at, paths[j]));
    }
    const swap = (i: number, s: SideRoad) => ({ ...d, sideRoads: d.sideRoads.map((o, k) => (k === i ? s : o)) });
    if (roll < 0.12) return { ...d, end: nudge(d.end, step) };
    if (roll < 0.2) {
      // Longer or shorter, same direction.
      const dir = geo.normalize(d.bend ? geo.sub(d.end, d.bend) : d.end);
      return { ...d, end: geo.add(d.end, geo.scale(dir, (rand() - 0.5) * 2 * step)) };
    }
    if (roll < 0.28) return { ...d, bend: d.bend && rand() < 0.3 ? null : nudge(d.bend ?? geo.scale(d.end, 0.5), step) };
    if (roll < 0.28 + INTO && n < MAX_SIDE_ROADS) {
      // A road into land nothing is using, from the nearest road to it.
      const paths = lay(d);
      estimate.homes(paths, d.sideRoads);
      const spot = estimate.unused(rand);
      if (spot) {
        const near = paths.map((p, from) => ({ from, p, ...nearestOnPath(p, spot) })).sort((a, b) => a.distanceM - b.distanceM)[0];
        const at = Math.round(near.at * 1000) / 1000;
        const { point, dir } = pathAt(near.p, at * pathLength(near.p));
        const to = geo.sub(spot, point);
        const square: BNGPoint = geo.dot(to, [-dir[1], dir[0]]) > 0 ? [-dir[1], dir[0]] : [dir[1], -dir[0]];
        const way = Math.abs(geo.dot(geo.normalize(to), square)) > 0.8 && rand() < 0.7 ? square : geo.normalize(to);
        const s = spur(d, near.from, at, way, rand() < 0.6 ? 0.5 : rand() * 40);
        return s && { ...d, sideRoads: [...d.sideRoads, s] };
      }
    }
    if (roll < 0.5 && n < MAX_SIDE_ROADS) {
      const from = Math.floor(rand() * (n + 1));
      const at = Math.round(rand() * 1000) / 1000;
      const parent = lay(d)[from];
      const { dir } = pathAt(parent, at * pathLength(parent));
      const angle = (rand() < 0.5 ? 1 : -1) * (Math.PI / 2 + (rand() < 0.5 ? 0 : (rand() - 0.5) * 0.9));
      const s = spur(d, from, at, turn(dir, angle), rand() < 0.5 ? 0.5 : rand() * 40);
      return s && { ...d, sideRoads: [...d.sideRoads, s] };
    }
    if (n === 0) return null;
    const i = Math.floor(rand() * n);
    const s = d.sideRoads[i];
    if (roll < 0.56) return drop(d, i + 1);
    const start = lay(d)[i + 1][0];
    if (s.joins && roll > 0.63) {
      // Its far end slides along the road it runs into, or lets go of it.
      const { road, at } = s.joins;
      const free: SideRoad = { ...s, joins: undefined };
      if (roll > 0.95) return swap(i, free);
      if (roll > 0.88) return swap(i, s.bend ? { ...s, bend: undefined } : { ...s, bend: nudge(geo.scale(geo.add(start, s.end), 0.5), step) });
      const path = lay(d)[road];
      return swap(i, { ...s, joins: { road, at: nearly(Math.max(0, Math.min(1, at + ((rand() - 0.5) * 2 * step) / Math.max(20, pathLength(path)))), path) } });
    }
    if (roll < 0.7) {
      // Slide the whole side road along the road it leaves. The second entrance stays put.
      if (s.from === SECOND_ENTRANCE) return swap(i, { ...s, end: nudge(s.end, step) });
      const at = Math.max(0, Math.min(1, s.at + ((rand() - 0.5) * 2 * step) / Math.max(20, pathLength(lay(d)[s.from]))));
      const moved = lay(swap(i, { ...s, at }))[i + 1][0];
      const by = geo.sub(moved, start);
      return swap(i, { ...s, at, end: geo.add(s.end, by), ...(s.bend && { bend: geo.add(s.bend, by) }) });
    }
    if (roll < 0.8) return swap(i, { ...s, end: nudge(s.end, step) });
    if (roll < 0.92) {
      const dir = geo.normalize(geo.sub(s.end, start));
      return swap(i, { ...s, end: geo.add(s.end, geo.scale(dir, (rand() - 0.5) * 2 * step)) });
    }
    const middle = geo.scale(geo.add(start, s.end), 0.5);
    return swap(i, s.bend ? { from: s.from, at: s.at, end: s.end } : { ...s, bend: nudge(middle, step) });
  };

  /** How much of that goes on the best with the other number of ways in. Polishing shares it out evenly, because by then it's behind. */
  let onOther = 0.2;
  /** Small changes to the best so far, mostly the leaders, until told to stop. */
  function* improve(judge: (d: RoadDesign) => void, stop: () => boolean): Pausing {
    while (pool.length > 0 && !stop()) {
      yield* breath();
      const other = otherKind();
      const from = other && other.length > 0 && rand() < onOther ? other : pool;
      let d: RoadDesign | null = from[Math.floor(rand() * rand() * from.length)].design;
      for (let k = 1 + Math.floor(rand() * 3); k > 0 && d; k--) d = change(d);
      if (d) judge(d);
      else tried++; // So a site where nothing can change still finishes.
    }
  }
  // ------------------------------------------------ looking
  function* look(start: RoadDesign | null = input.start ?? null): Pausing {
    // 1. Complete patterns.
    // Useful directions: straight in, and along every long side of the site.
    const headings = [0];
    boundary.forEach((a, i) => {
      const e = geo.sub(boundary[(i + 1) % boundary.length], a);
      if (geo.length(e) < 12) return;
      for (const v of [e, geo.scale(e, -1)]) {
        const h = Math.atan2(v[0], v[1]);
        if (Math.abs(h) < 1.2 && !headings.some((o) => Math.abs(o - h) < 0.05)) headings.push(h);
      }
    });

    // Side by side, each search takes its share of the patterns, so they all get looked at sooner.
    let dealt = 0;
    const mine = () => !input.part || dealt++ % input.part.of === input.part.nth;
    const seeds: RoadDesign[] = [];
    const seedMain = (heading: number, frac: number, bow: number) => {
      const dir = unit(heading);
      const lengthM = run(ORIGIN, dir) * frac - 0.5;
      if (lengthM < LEAST_DEAD_END_M) return;
      const end = geo.scale(dir, lengthM);
      seeds.push({ end, bend: bow === 0 ? null : geo.add(geo.scale(end, 0.5), geo.scale([dir[1], -dir[0]], bow * lengthM)), sideRoads: [] });
    };
    for (const h of [...headings, -0.8, -0.4, 0.4, 0.8]) for (const f of [0.35, 0.5, 0.65, 0.8, 0.9, 1]) for (const b of [0, -0.12, 0.12]) seedMain(h, f, b);
    // First look widely with guesses: this many, or for this share of the time.
    const mostGuesses = input.tries * GUESSES_PER_TRY;
    const doneGuessing = (share: number) => guesses > mostGuesses * share || gone() > GUESSING_SHARE * share;
    if (start) guess(start);
    if (kept) {
      // Its own, and every simple way of joining one of its roads to another.
      seeds.length = 0;
      guess(kept);
      const paths = lay(kept);
      paths.forEach((path, i) =>
        paths.forEach((to, j) => {
          for (const at of [1, 0.75, 0.5]) for (const onto of new Set([1, nearly(nearestOnPath(to, pathAt(path, at * pathLength(path)).point).at, to), 0.5])) {
            const d = linked(kept, paths, i, at, j, onto);
            if (d) guess(d);
          }
        })
      );
      joinedUp(kept).forEach((d) => guess(d));
    }
    for (const s of seeds) {
      if (doneGuessing(0.5) && pool.length >= POOL) break;
      yield* breath();
      if (mine()) guess(s);
    }

    // Combs: side roads square to the main road, or parallel to a long side.
    for (const main of seeds) {
      if (doneGuessing(0.45)) break;
      yield* breath();
      const path = layRoads(ORIGIN, main.end, main.bend)[0];
      const lengthM = pathLength(path);
      for (const first of [0.5, 0.75, 1]) {
        for (const spread of [1, 1.15]) {
          for (const sides of [[1], [-1], [1, -1]]) {
            if (!mine()) continue;
            const d: RoadDesign = { ...main, sideRoads: [] };
            for (let along = first * pitchM * 0.5 + front; along <= lengthM && d.sideRoads.length < MAX_SIDE_ROADS; along += pitchM * spread) {
              const at = Math.min(1, along / lengthM);
              const dir = pathAt(path, along).dir;
              for (const s of sides) {
                const r = spur(d, 0, at, turn(dir, (s * Math.PI) / 2), 0.5);
                if (r && d.sideRoads.length < MAX_SIDE_ROADS) d.sideRoads.push(r);
              }
            }
            if (d.sideRoads.length > 0) guess(d);
          }
        }
      }
    }

    for (const more of kept ? [] : [0, 6, 14, 24]) {
      for (const corners of [7, 5, 4]) for (const d of doneGuessing(0.47) ? [] : rings(front + depthM + more, corners)) if (mine()) guess(d);
    }

    // A second way in: its road tried on top of the best patterns so far.
    const patternsSoFar = [...pool];
    for (const second of input.otherWaysIn) {
      const into = geo.entranceEdgeFrame(boundary, second, Infinity).normal;
      const straight = Math.atan2(into[0], into[1]);
      const ways = [straight];
      boundary.forEach((a, i) => {
        const e = geo.sub(boundary[(i + 1) % boundary.length], a);
        if (geo.length(e) < 12) return;
        for (const v of [e, geo.scale(e, -1)]) {
          const h = Math.atan2(v[0], v[1]);
          if (geo.dot(unit(h), into) > 0.36 && !ways.some((o) => Math.abs(o - h) < 0.05)) ways.push(h);
        }
      });
      for (const h of ways) {
        const far = run(second, unit(h));
        for (const f of [0.2, 0.35, 0.5, 0.7, 0.9, 1]) {
          const lengthM = far * f - 0.5;
          if (lengthM >= LEAST_DEAD_END_M) secondRoads.push({ second, road: { from: SECOND_ENTRANCE, at: 0, end: geo.add(second, geo.scale(unit(h), lengthM)) } });
        }
      }
      for (const { design } of patternsSoFar) {
        yield* breath();
        if (design.sideRoads.length >= MAX_SIDE_ROADS) continue;
        if (!canReach(second)) for (const s of secondRoads) if (s.second === second) guess(withSecond(design, second, s.road));
        // Straight to the end of the main road, or to the nearest place on any road.
        const paths = lay(design);
        paths.forEach((p, road) => {
          for (const at of new Set([1, nearly(nearestOnPath(p, second).at, p), 0.5])) guess(withSecond(design, second, { from: SECOND_ENTRANCE, at: 0, end: pathAt(p, at * pathLength(p)).point, joins: { road, at } }));
        });
      }
    }
    // The best so far with their dead ends joined up.
    for (const { design } of [...pool]) {
      if (doneGuessing(0.5)) break;
      joinedUp(design).forEach((d) => guess(d));
    }

    // One search tends to settle on variations of a single idea. So start
    // several from different patterns, then carry on from the best of them all.
    const patterns = pool.splice(0);
    const found: Entry[] = [];
    const starts = Math.min(rule.draft ? 1 : 4, patterns.length);
    const stuck = () => tried > mostGuesses;
    for (let i = 0; i < starts; i++) {
      pool.push(...patterns.filter((_, k) => k % starts === i));
      yield* improve(guess, () => stuck() || doneGuessing(0.5 + (0.35 * (i + 1)) / starts));
      found.push(...pool.splice(0, 12));
      pool.length = 0;
    }
    pool.push(...found.sort((x, y) => y.value - x.value).slice(0, POOL));
    yield* improve(guess, () => stuck() || doneGuessing(1));

    // Then work the promising ones out properly, and polish those.
    const promising = [...pool.splice(0), ...found].sort((x, y) => y.value - x.value);
    tried = 0;
    if (start) consider(start);
    // Their values so far are only guesses.
    for (const list of kinds ? [kinds.through, kinds.oneWay] : []) for (const e of list.splice(0)) consider(e.design);
    for (const e of promising) {
      if ((outOfTime() && tried >= 8) || tried >= input.tries * 0.4) break;
      yield* breath();
      consider(e.design);
    }
    yield* improve(consider, () => outOfTime() || tried >= input.tries);
  }

  /** Small changes to the best that any search has found, until time is up. */
  function* polish(best: RoadDesign[]): Pausing {
    for (const d of best) {
      yield* breath();
      if (!outOfTime()) consider(d);
    }
    onOther = 0.5;
    yield* improve(consider, outOfTime);
  }

  /** The best so far, and what each of `asked` came to if it was legal. */
  const leaders = (asked: RoadDesign[]): Leader<RoadDesign>[] =>
    [...pool.slice(0, 8).map((e) => e.design), ...(otherKind() ?? []).slice(0, 2).map((e) => e.design), ...fullest.slice(0, 1).map((e) => e.design), ...asked]
      .map((d) => input.snapped(d))
      .flatMap((design) => {
        const value = seen.get(nameOf(design)) ?? -Infinity;
        return value > -Infinity ? [{ plan: design, value }] : [];
      });

  // ------------------------------------------------ working one out in full
  const finish = (list: Entry[], most: number) => {
    const out: Omit<Designed, "label">[] = [];
    for (const e of list) {
      if (out.length >= most) break;
      const design = input.snapped(e.design);
      const got = attempt(design, rule);
      if (!got || got.homes === 0) continue;
      const paved = got.roadM * 2 * front + got.placed.heads.length * BAY_WITH_PAVEMENT_M2;
      const plots = got.placed.homes.reduce((sum, h) => sum + geo.area(h.plot), 0);
      out.push({ design, arrangement: got.placed.arrangement, homes: got.homes, offMix: got.offMix, roadM: got.roadM, score: score(got), openPercent: (1 - (paved + plots) / rule.openSpace.siteM2) * 100 });
    }
    return out;
  };
  return {
    search: () => {
      toTheEnd(look());
      const done = [...finish(pool, input.finalists), ...finish(fullest, Math.ceil(input.finalists / 2)), ...finish(otherKind() ?? [], 1)];
      const [stay] = input.start ? finish([{ design: input.start, value: 0 }], 1) : [];
      return offered(done, stay, (d) => d.design.second !== undefined);
    },
    scout: {
      *look(most, start) {
        allow(most);
        yield* look(start);
        return leaders(start ? [start] : []);
      },
      *polish(most, best) {
        allow(most);
        yield* polish(best);
        return leaders(best);
      },
    } satisfies Scout<RoadDesign> as Scout<RoadDesign>,
    finishAll: (designs: RoadDesign[]) => offered(finish(designs.map((design) => ({ design, value: 0 })), designs.length), undefined, (d) => d.design.second !== undefined),
  };
}
