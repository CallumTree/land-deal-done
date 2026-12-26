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
import { layRoads, nearestOnPath, pathAt, pathLength, SECOND_ENTRANCE } from "./roadPath";
import { checkRoads, MIN_SIDE_ROAD_M, placeHomes, type Arrangement, type Placement, type PlacementRules } from "./userRoads";
import type { BNGPoint, BNGPolygon, SideRoad } from "./types";

export interface RoadDesign {
  end: BNGPoint;
  bend: BNGPoint | null;
  sideRoads: SideRoad[];
}

export interface Designed {
  label: "Best value" | "Most homes" | "Most green";
  design: RoadDesign;
  homes: number;
  /** Of those, how many are over their share of the mix. */
  offMix: number;
  roadM: number;
  openPercent: number;
  /** Homes in the mix, less what their roads cost. */
  score: number;
  arrangement?: Arrangement;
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
  seed?: number;
  /** Another place a road may come in. Only used where it helps. */
  secondEntrance?: BNGPoint;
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
 * keep: 100m of it, or seven turning circles, wipes out four or five homes.
 */
const ROAD_COST = 0.045;
const HEAD_COST = ROAD_COST * HEAD_AS_ROAD_M;
/** How much of the search goes on quick guesses before anything is worked out properly. */
const GUESSES_PER_TRY = 5;
const GUESSING_SHARE = 0.5;
/** How often a change aims a new road at land nothing is using. */
const INTO = 0.2;
/** How much better a new design has to be before the search leaves the one it was given to start from. */
const WORTH_MOVING = 0.02;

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
  const rule = input.rules;
  const boundary = rule.boundary;
  const rand = random(20261222 + (input.seed ?? 0));
  const startedAt = performance.now();
  const outOfTime = () => performance.now() - startedAt > input.timeBudgetMs;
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

  const second = input.secondEntrance;
  const rough: PlacementRules = { ...rule, probeStepM: 2, draft: true, countOnly: true, unchosenTypes: [] };
  const seen = new Map<string, number>();
  let tried = 0;

  const lay = (d: RoadDesign) => layRoads(ORIGIN, d.end, d.bend, d.sideRoads, second);
  const score = (homes: number, roadM: number, heads: number, ground: number) => homes - ROAD_COST * roadM - HEAD_COST * heads - ground;

  const attempt = (d: RoadDesign, how: PlacementRules): { homes: number; offMix: number; roadM: number; ground: number; placed: Placement } | null => {
    const paths = lay(d);
    const { fault, headChoices } = checkRoads(paths, d.sideRoads, boundary, barred, rule.onSite);
    if (fault) return null;
    const placed = placeHomes(paths, headChoices, how);
    return { homes: placed.homes.length, offMix: rule.offMix(placed.homes), roadM: paths.reduce((s, p) => s + pathLength(p), 0), ground: input.onGround?.cost(paths, placed) ?? 0, placed };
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
  const nameOf = (d: RoadDesign) => [d.end, d.bend ?? [], ...d.sideRoads.flatMap((s) => [[s.from, s.at], s.end, s.bend ?? []])].map((p) => p.map((v) => v.toFixed(1)).join()).join("|");

  // Two ways to judge a design. `guess` takes about a thirtieth of the time
  // of `consider`, and puts designs in very nearly the same order.
  const estimate = estimator(rule, averagePlot(rule), ROAD_COST, HEAD_COST);
  const guessed = new Set<string>();
  let guesses = 0;
  const guess = (d: RoadDesign) => {
    const key = nameOf(d);
    if (guessed.has(key)) return;
    guessed.add(key);
    guesses++;
    const paths = lay(d);
    let value = estimate.homes(paths, d.sideRoads);
    if (value <= 0) return;
    if (input.onGround && (pool.length < POOL || value > pool[pool.length - 1].value)) value -= input.onGround.guess(paths);
    if ( (pool.length >= POOL && value <= pool[pool.length - 1].value)) return;
    // Checking the roads are legal takes longer than the guess, so it's left till last.
    if (checkRoads(paths, d.sideRoads, boundary, barred, rule.onSite).fault === null) keep(pool, { design: d, value }, POOL);
  };
  /** The designs with most homes, however much road they take: kept to offer as another option. */
  const fullest: Entry[] = [];
  const consider = (d: RoadDesign): number => {
    const key = nameOf(d);
    const known = seen.get(key);
    if (known !== undefined) return known;
    tried++;
    const got = attempt(d, pool.length < POOL || fullest.length < 4 ? rough : { ...rough, mustBeat: Math.floor(Math.min(pool[POOL - 1].value, fullest[3].value)) });
    const value = got ? score(got.homes - got.offMix, got.roadM, got.placed.heads.length, got.ground) : -Infinity;
    seen.set(key, value);
    if (got && got.homes > 0 && !rule.draft) {
      keep(fullest, { design: d, value: got.homes - got.offMix - got.roadM * 0.01 }, 4);
    }
    if (got && got.homes > 0) keep(pool, { design: d, value }, POOL);
    return value;
  };

  /** A side road from `at` along its parent, as long as fits, less `short`. */
  const spur = (d: RoadDesign, from: number, at: number, dir: BNGPoint, short: number): SideRoad | null => {
    const parent = lay(d)[from];
    const start = pathAt(parent, at * pathLength(parent)).point;
    const lengthM = run(start, dir) - short;
    return lengthM < MIN_SIDE_ROAD_M ? null : { from, at, end: geo.add(start, geo.scale(dir, lengthM)) };
  };

  // ------------------------------------------------ 1. complete patterns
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

  const seeds: RoadDesign[] = [];
  const seedMain = (heading: number, frac: number, bow: number) => {
    const dir = unit(heading);
    const lengthM = run(ORIGIN, dir) * frac - 0.5;
    if (lengthM < rules.TURNING_HEAD_DIAMETER_M) return;
    const end = geo.scale(dir, lengthM);
    seeds.push({ end, bend: bow === 0 ? null : geo.add(geo.scale(end, 0.5), geo.scale([dir[1], -dir[0]], bow * lengthM)), sideRoads: [] });
  };
  for (const h of [...headings, -0.8, -0.4, 0.4, 0.8]) for (const f of [0.35, 0.5, 0.65, 0.8, 0.9, 1]) for (const b of [0, -0.12, 0.12]) seedMain(h, f, b);
  // First look widely with guesses: this many, or for this share of the time.
  const mostGuesses = input.tries * GUESSES_PER_TRY;
  const guessUntil = startedAt + input.timeBudgetMs * GUESSING_SHARE;
  const doneGuessing = (share: number) => guesses > mostGuesses * share || performance.now() > startedAt + (guessUntil - startedAt) * share;
  if (input.start) guess(input.start);
  for (const s of seeds) {
    if (doneGuessing(0.5) && pool.length >= POOL) break;
    guess(s);
  }

  // Combs: side roads square to the main road, or parallel to a long side.
  for (const main of seeds) {
    if (doneGuessing(0.5)) break;
    const path = layRoads(ORIGIN, main.end, main.bend)[0];
    const lengthM = pathLength(path);
    for (const first of [0.5, 0.75, 1]) {
      for (const spread of [1, 1.15]) {
        for (const sides of [[1], [-1], [1, -1]]) {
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

  // The second entrance: its road tried on top of the best patterns so far.
  const secondRoads: SideRoad[] = [];
  if (second) {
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
        if (lengthM >= rules.TURNING_HEAD_DIAMETER_M) secondRoads.push({ from: SECOND_ENTRANCE, at: 0, end: geo.add(second, geo.scale(unit(h), lengthM)) });
      }
    }
    for (const { design } of [...pool]) {
      if (design.sideRoads.length < MAX_SIDE_ROADS) for (const s of secondRoads) guess({ ...design, sideRoads: [...design.sideRoads, s] });
    }
  }

  // ------------------------------------------------ 2. keep improving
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
    return { ...d, sideRoads };
  };
  const change = (d: RoadDesign): RoadDesign | null => {
    const roll = rand();
    const step = pick([1.5, 4, 10, 25]);
    const n = d.sideRoads.length;
    if (secondRoads.length > 0 && n < MAX_SIDE_ROADS && !d.sideRoads.some((s) => s.from === SECOND_ENTRANCE) && rand() < 0.15) return { ...d, sideRoads: [...d.sideRoads, pick(secondRoads)] };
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
    if (roll < 0.7) {
      // Slide the whole side road along the road it leaves. The second entrance stays put.
      if (s.from === SECOND_ENTRANCE) return swap(i, { ...s, end: nudge(s.end, step) });
      const at = Math.max(0, Math.min(1, s.at + ((rand() - 0.5) * 2 * step) / Math.max(20, pathLength(lay(d)[s.from]))));
      const moved = layRoads(ORIGIN, d.end, d.bend, [...d.sideRoads.slice(0, i), { ...s, at }], second)[i + 1][0];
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

  /** Small changes to the best so far, mostly the leaders, until told to stop. */
  const improve = (judge: (d: RoadDesign) => void, stop: () => boolean) => {
    while (pool.length > 0 && !stop()) {
      let d: RoadDesign | null = pool[Math.floor(rand() * rand() * pool.length)].design;
      for (let k = 1 + Math.floor(rand() * 3); k > 0 && d; k--) d = change(d);
      if (d) judge(d);
      else tried++; // So a site where nothing can change still finishes.
    }
  };
  // One search tends to settle on variations of a single idea. So start
  // several from different patterns, then carry on from the best of them all.
  const patterns = pool.splice(0);
  const found: Entry[] = [];
  const starts = Math.min(rule.draft ? 1 : 4, patterns.length);
  const stuck = () => tried > mostGuesses;
  for (let i = 0; i < starts; i++) {
    pool.push(...patterns.filter((_, k) => k % starts === i));
    improve(guess, () => stuck() || doneGuessing(0.5 + (0.35 * (i + 1)) / starts));
    found.push(...pool.splice(0, 12));
    pool.length = 0;
  }
  pool.push(...found.sort((x, y) => y.value - x.value).slice(0, POOL));
  improve(guess, () => stuck() || doneGuessing(1));

  // Then work the promising ones out properly, and polish those.
  const promising = [...pool.splice(0), ...found].sort((x, y) => y.value - x.value);
  tried = 0;
  if (input.start) consider(input.start);
  for (const e of promising) {
    if ((outOfTime() && tried >= 8) || tried >= input.tries * 0.4) break;
    consider(e.design);
  }
  improve(consider, () => outOfTime() || tried >= input.tries);

  // ------------------------------------------------ 3. finish properly
  // On the saved grid a road can end up a hair out of place and break a rule,
  // so keep going down the list until enough of them hold.
  const finish = (list: Entry[], most: number) => {
    const out: Omit<Designed, "label">[] = [];
    for (const e of list) {
      if (out.length >= most) break;
      const design = input.snapped(e.design);
      const got = attempt(design, rule);
      if (!got || got.homes === 0) continue;
      const paved = got.roadM * 2 * front + got.placed.heads.length * rules.TURNING_HEAD_DIAMETER_M * (rules.TURNING_HEAD_DIAMETER_M - 2 * front);
      const plots = got.placed.homes.reduce((sum, h) => sum + geo.area(h.plot), 0);
      out.push({ design, arrangement: got.placed.arrangement, homes: got.homes, offMix: got.offMix, roadM: got.roadM, score: score(got.homes - got.offMix, got.roadM, got.placed.heads.length, got.ground), openPercent: (1 - (paved + plots) / rule.openSpace.siteM2) * 100 });
    }
    return out;
  };
  const done = [...finish(pool, input.finalists), ...finish(fullest, Math.ceil(input.finalists / 2))].sort((a, b) => b.score - a.score);
  const [stay] = input.start ? finish([{ design: input.start, value: 0 }], 1) : [];
  if (stay) {
    // Redrawing the whole site for one more home in fifty is a jolt, not an improvement.
    if (done.length === 0 || done[0].score - stay.score < WORTH_MOVING * Math.abs(stay.score)) done.unshift(stay);
    else done.push(stay);
  }
  if (done.length === 0) return [];
  const best: Designed = { label: "Best value", ...done[0] };
  // The others only earn a place by being clearly different, without giving up more than a fifth of the homes.
  const others = done.filter((d) => d.homes >= best.homes * 0.8 && d.homes > 0);
  const most = others.reduce((a, b) => (b.homes - b.offMix > a.homes - a.offMix ? b : a), done[0]);
  const green = others.reduce((a, b) => (b.openPercent > a.openPercent ? b : a), done[0]);
  const options = [best];
  if (most.homes >= best.homes + Math.max(2, best.homes * 0.02)) options.push({ label: "Most homes", ...most });
  if (green.openPercent > best.openPercent + 3 && green !== most) options.push({ label: "Most green", ...green });
  return options;
}
