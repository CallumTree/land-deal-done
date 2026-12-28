// Sends the bin lorry round the site: in from the entrance, up every road
// that needs a turning place, round, and back out, on the tarmac exactly as
// it's drawn.
//
// Along a road it steers for a spot a little way ahead, as a driver does.
// Where that would put a wheel over the kerb, and at every turning place, it
// searches instead: over where the lorry could be and which way it faces,
// a little at a time on full lock, half lock or straight, forwards or back.
// Its wheels never leave the tarmac. Its body may swing a little way over the
// pavement, as lorries do.
//
// An engineer's software also allows for how long the wheel takes to turn.
// This shows the room is there. It doesn't replace their drawing.

import * as geo from "@/engine/geometry";
import { nearestOnPath, pathAt, pathLength, roadOutline } from "@/engine/roadPath";
import { bayLine } from "@/engine/turningBay";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { roadShapes } from "@/map/drawing/land";
import { AHEAD_M, BEHIND_M, LORRY, MOVES_ALLOWED, SWING_M, TIGHTEST_M, type Pose } from "./lorry";


const CELL = 0.125;
/** How far it moves at a time, and how close two spots and headings have to be to count as the same. The fine one is for tight turns. */
const COARSE = { step: 0.7, headings: 100, spot: 0.35, tries: 150000 };
const FINE = { step: 0.6, headings: 180, spot: 0.2, tries: 250000 };
/** What reversing, changing direction and turning the wheel cost, in metres of driving. Fewer moves matter most. */
const BACK_COST = 1.6;
const SHUNT_M = 30;
const WHEEL_M = 0.25;
/** The middle of the lorry is this far left of the middle of the road. */
const LEFT_M = 1.1;
/** How far ahead it steers for, m. */
const LOOK_M = 7;
/** As far as a lorry may back up, m (Manual for Streets 6.7.2). */
const BACK_UP_M = 20;
/** Road outside the entrance to come from and go back to, m. */
const OUTSIDE_M = 16;

export interface Stop {
  /** The turning place, or the end of a road where it turns in a side road instead. */
  at: BNGPoint;
  /** Forward, back, forward is three. Null when it can't turn round, or can't get there. */
  moves: number | null;
  /** First and last places in the round's poses while it turns. */
  from: number;
  to: number;
}

/** One lorry, from one entrance, there and back. */
export interface Round {
  poses: Pose[];
  stops: Stop[];
}

const TARMAC = 3;
const KERB = 2;
const SWING = 1;
/** A tyre against the kerb is on the road, m. */
const KERB_M = 0.125;

/** The tarmac as a grid of small squares, so asking what's under a wheel is quick. */
function gridOf(rings: BNGPolygon[]) {
  const all = rings.flat();
  const x0 = Math.min(...all.map((p) => p[0])) - 1;
  const y0 = Math.min(...all.map((p) => p[1])) - 1;
  const w = Math.ceil((Math.max(...all.map((p) => p[0])) - x0 + 1) / CELL);
  const h = Math.ceil((Math.max(...all.map((p) => p[1])) - y0 + 1) / CELL);
  const cells = new Uint8Array(w * h);
  for (const ring of rings) {
    const lo = Math.max(0, Math.floor((Math.min(...ring.map((p) => p[1])) - y0) / CELL));
    const hi = Math.min(h - 1, Math.ceil((Math.max(...ring.map((p) => p[1])) - y0) / CELL));
    for (let j = lo; j <= hi; j++) {
      const y = y0 + (j + 0.5) * CELL;
      const cuts: number[] = [];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (a[1] > y !== b[1] > y) cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      });
      cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2)
        for (let i = Math.max(0, Math.ceil((cuts[k] - x0) / CELL - 0.5)); i < w && x0 + (i + 0.5) * CELL <= cuts[k + 1]; i++) cells[j * w + i] = TARMAC;
    }
  }
  // Each square near the road's edge is marked with what it's near enough to be:
  // within a kerb's width it's still road, within the swing it's pavement.
  const spread = (reachM: number, from: number, as: number) => {
    const r = Math.round(reachM / CELL);
    const near: number[] = [];
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (di * di + dj * dj <= r * r) near.push(dj * w + di);
    for (let j = r; j < h - r; j++)
      for (let i = r; i < w - r; i++) {
        const k = j * w + i;
        // Only the edge has anything new beside it.
        if (cells[k] === from && (cells[k - 1] !== from || cells[k + 1] !== from || cells[k - w] !== from || cells[k + w] !== from)) for (const n of near) if (cells[k + n] === 0) cells[k + n] = as;
      }
  };
  spread(KERB_M, TARMAC, KERB);
  spread(SWING_M - KERB_M, KERB, SWING);
  for (let k = 0; k < cells.length; k++) if (cells[k] === KERB) cells[k] = TARMAC;
  return { at: (x: number, y: number) => (x < x0 || y < y0 ? 0 : (cells[Math.floor((y - y0) / CELL) * w + Math.floor((x - x0) / CELL)] ?? 0)) };
}
type Grid = ReturnType<typeof gridOf>;

/** Down each side from back wheels to front, all kept on the tarmac. */
const SIDES = [0, 1, 1 / 3, 2 / 3].flatMap((k) => [-1, 1].map((side) => [LORRY.wheelbaseM * k, (side * LORRY.trackM) / 2]));
/** The two ends, which stick out past the wheels and may swing over the pavement. */
const ENDS = [AHEAD_M, -BEHIND_M].flatMap((u) => [-0.5, 0.5, 0].map((v) => [u, v * LORRY.widthM]));

function fits(grid: Grid, x: number, y: number, turn: number): boolean {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  for (let i = 0; i < SIDES.length; i++) {
    const [u, v] = SIDES[i];
    if (grid.at(x + c * u - s * v, y + s * u + c * v) !== TARMAC) return false;
  }
  for (let i = 0; i < ENDS.length; i++) {
    const [u, v] = ENDS[i];
    if (grid.at(x + c * u - s * v, y + s * u + c * v) === 0) return false;
  }
  return true;
}

const apart = (a: number, b: number) => {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
};

/** Everywhere the lorry has been tried, in plain number arrays: a tight turn looks at half a million places, and an object for each is several times slower. */
class Tried {
  n = 0;
  x = new Float64Array(1 << 15);
  y = new Float64Array(1 << 15);
  turn = new Float64Array(1 << 15);
  cost = new Float64Array(1 << 15);
  bend = new Float32Array(1 << 15);
  from = new Int32Array(1 << 15);
  back = new Uint8Array(1 << 15);
  moves = new Uint8Array(1 << 15);

  add(x: number, y: number, turn: number, cost: number, bend: number, back: boolean, moves: number, from: number): number {
    if (this.n === this.x.length) {
      const twice = <T extends Float64Array | Float32Array | Int32Array | Uint8Array>(was: T): T => {
        const next = new (was.constructor as new (n: number) => T)(was.length * 2);
        next.set(was);
        return next;
      };
      this.x = twice(this.x);
      this.y = twice(this.y);
      this.turn = twice(this.turn);
      this.cost = twice(this.cost);
      this.bend = twice(this.bend);
      this.from = twice(this.from);
      this.back = twice(this.back);
      this.moves = twice(this.moves);
    }
    const i = this.n++;
    this.x[i] = x;
    this.y[i] = y;
    this.turn[i] = turn;
    this.cost[i] = cost;
    this.bend[i] = bend;
    this.back[i] = back ? 1 : 0;
    this.moves[i] = moves;
    this.from[i] = from;
    return i;
  }

  poses(last: number): Pose[] {
    const out: Pose[] = [];
    for (let i = last; i >= 0; i = this.from[i]) out.push({ x: this.x[i], y: this.y[i], turn: this.turn[i], back: this.back[i] === 1 });
    return out.reverse();
  }
}

/** A queue that always hands back the cheapest. */
class Queue {
  size = 0;
  private f = new Float64Array(1 << 15);
  private id = new Int32Array(1 << 15);

  push(f: number, id: number) {
    if (this.size === this.f.length) {
      const [wasF, wasId] = [this.f, this.id];
      this.f = new Float64Array(wasF.length * 2);
      this.id = new Int32Array(wasId.length * 2);
      this.f.set(wasF);
      this.id.set(wasId);
    }
    let i = this.size++;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.f[up] <= f) break;
      this.f[i] = this.f[up];
      this.id[i] = this.id[up];
      i = up;
    }
    this.f[i] = f;
    this.id[i] = id;
  }

  pop(): number {
    const top = this.id[0];
    const n = --this.size;
    const f = this.f[n];
    const id = this.id[n];
    let i = 0;
    for (let k = 1; k < n; k = 2 * i + 1) {
      if (k + 1 < n && this.f[k + 1] < this.f[k]) k++;
      if (f <= this.f[k]) break;
      this.f[i] = this.f[k];
      this.id[i] = this.id[k];
      i = k;
    }
    this.f[i] = f;
    this.id[i] = id;
    return top;
  }
}

/** The cheapest cost found for each place so far. */
class Costs {
  private n = 0;
  private keys = new Float64Array(1 << 16).fill(-1);
  private costs = new Float64Array(1 << 16);

  /** Where a place is kept, or the empty slot it would go in. */
  slot(key: number): number {
    const mask = this.keys.length - 1;
    let i = Math.imul(key % 4294967296 | 0, 0x9e3779b1) ^ Math.floor(key / 65536);
    for (i = (i ^ (i >>> 15)) & mask; this.keys[i] !== -1 && this.keys[i] !== key; ) i = (i + 1) & mask;
    return i;
  }
  get(slot: number): number {
    return this.keys[slot] === -1 ? Infinity : this.costs[slot];
  }
  set(slot: number, key: number, cost: number) {
    const isNew = this.keys[slot] === -1;
    this.keys[slot] = key;
    this.costs[slot] = cost;
    if (!isNew || ++this.n < this.keys.length * 0.6) return;
    const [keys, costs] = [this.keys, this.costs];
    this.keys = new Float64Array(keys.length * 2).fill(-1);
    this.costs = new Float64Array(keys.length * 2);
    keys.forEach((k, i) => {
      if (k === -1) return;
      const to = this.slot(k);
      this.keys[to] = k;
      this.costs[to] = costs[i];
    });
  }
}

const BENDS = [0, 1, -1, 0.5, -0.5];

/**
 * The cheapest way from one pose to anywhere `done` says will do, in `most`
 * moves or fewer. `left` is never more than what's still to go.
 */
function search(grid: Grid, start: Pose, done: (x: number, y: number, turn: number, back: boolean) => boolean, left: (x: number, y: number, turn: number) => number, { step, headings, spot, tries: enough } = COARSE, most = 255): Pose[] | null {
  if (!fits(grid, start.x, start.y, start.turn)) return null;
  const all = new Tried();
  const queue = new Queue();
  const best = new Costs();
  // Counted from the way the lorry faces at the start, so the same turning
  // place gives the same answer whichever way the site points.
  const c = Math.cos(start.turn) / spot;
  const s = Math.sin(start.turn) / spot;
  const place = (x: number, y: number, turn: number) => {
    const dx = x - start.x;
    const dy = y - start.y;
    const t = ((Math.round(((turn - start.turn) / (2 * Math.PI)) * headings) % headings) + headings) % headings;
    return ((Math.round(c * dx + s * dy) + 4096) * 8192 + Math.round(c * dy - s * dx) + 4096) * headings + t;
  };
  queue.push(0, all.add(start.x, start.y, start.turn, 0, 0, start.back, 1, -1));
  const first = place(start.x, start.y, start.turn);
  best.set(best.slot(first), first, 0);
  for (let tries = 0; queue.size > 0 && tries < enough; tries++) {
    const at = queue.pop();
    const ax = all.x[at];
    const ay = all.y[at];
    const aturn = all.turn[at];
    const acost = all.cost[at];
    const aback = all.back[at] === 1;
    if (acost > best.get(best.slot(place(ax, ay, aturn))) + 1e-9) continue;
    if (done(ax, ay, aturn, aback)) return all.poses(at);
    for (let way = 1; way >= -1; way -= 2) {
      const back = way < 0;
      const moves = all.moves[at] + (back !== aback ? 1 : 0);
      if (moves > most) continue;
      const cost0 = acost + step * (back ? BACK_COST : 1) + (back !== aback ? SHUNT_M : 0);
      for (let b = 0; b < 5; b++) {
        const bend = BENDS[b];
        const by = (step * way * bend) / TIGHTEST_M;
        const x = ax + Math.cos(aturn + by / 2) * step * way;
        const y = ay + Math.sin(aturn + by / 2) * step * way;
        const turn = aturn + by;
        const cost = cost0 + (bend !== all.bend[at] ? WHEEL_M : 0);
        const key = place(x, y, turn);
        const slot = best.slot(key);
        if (cost >= best.get(slot) - 1e-6 || !fits(grid, x, y, turn)) continue;
        best.set(slot, key, cost);
        queue.push(cost + left(x, y, turn), all.add(x, y, turn, cost, bend, back, moves, at));
      }
    }
  }
  return null;
}

/** The piece of a line between two distances along it. */
function cut(points: BNGPoint[], from: number, to: number): BNGPoint[] {
  const out = [pathAt(points, from).point];
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    run += geo.length(geo.sub(points[i], points[i - 1]));
    if (run > from + 0.05 && run < to - 0.05) out.push(points[i]);
  }
  return [...out, pathAt(points, to).point];
}

/** A line to follow, with how far along it and how far to its left a spot is. */
function lineOf(points: BNGPoint[]) {
  const n = points.length - 1;
  const starts = [0];
  for (let i = 0; i < n; i++) starts.push(starts[i] + geo.length(geo.sub(points[i + 1], points[i])));
  const dirs = points.slice(1).map((p, i) => geo.scale(geo.sub(p, points[i]), 1 / (starts[i + 1] - starts[i] || 1)));
  const total = starts[n];
  /** Which piece the last answer was on. */
  let on = 0;
  const along = (x: number, y: number) => {
    let best = Infinity;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const dx = x - points[i][0];
      const dy = y - points[i][1];
      const long = starts[i + 1] - starts[i];
      const t = Math.max(0, Math.min(long, dx * dirs[i][0] + dy * dirs[i][1]));
      const d = (dx - dirs[i][0] * t) ** 2 + (dy - dirs[i][1] * t) ** 2;
      if (d < best) {
        best = d;
        m = starts[i] + t;
        on = i;
      }
    }
    return m;
  };
  return {
    points,
    total,
    along,
    facing: (m: number) => {
      let i = 0;
      while (i < n - 1 && starts[i + 1] <= m) i++;
      return Math.atan2(dirs[i][1], dirs[i][0]);
    },
    /** Lined up with the road, on the left of it. */
    lined: (x: number, y: number, turn: number) => {
      along(x, y);
      const [dx, dy] = dirs[on];
      return apart(turn, Math.atan2(dy, dx)) < 0.14 && Math.abs(dx * (y - points[on][1]) - dy * (x - points[on][0]) - LEFT_M) < 0.8;
    },
    /** The left-hand side of the road at `m`. */
    lane: (m: number): BNGPoint => {
      const { point, dir } = pathAt(points, m);
      return [point[0] - dir[1] * LEFT_M, point[1] + dir[0] * LEFT_M];
    },
  };
}
type Line = ReturnType<typeof lineOf>;

/** Drives along a line until the back axle is `to` metres along it. */
function follow(grid: Grid, line: Line, start: Pose, to: number): Pose[] | null {
  let path: Pose[] = [{ ...start, back: false }];
  let bend = 0;
  for (let guard = 0; guard < 4000; guard++) {
    const at = path[path.length - 1];
    const m = line.along(at.x, at.y);
    if (m >= to) return path;
    const aim = line.lane(Math.min(line.total, m + LOOK_M));
    const angle = Math.atan2(aim[1] - at.y, aim[0] - at.x) - at.turn;
    const want = (2 * Math.sin(angle)) / LOOK_M;
    bend = Math.max(bend - 0.04, Math.min(bend + 0.04, Math.max(-1 / TIGHTEST_M, Math.min(1 / TIGHTEST_M, want))));
    const by = (0.35) * bend;
    const turn = at.turn + by;
    const next: Pose = { x: at.x + Math.cos(at.turn + by / 2) * (0.35), y: at.y + Math.sin(at.turn + by / 2) * (0.35), turn, back: false };
    if (fits(grid, next.x, next.y, next.turn)) {
      path.push(next);
      continue;
    }
    // Too tight taken like that: go back a little and find a better way round.
    let found: Pose[] | null = null;
    let keep = path.length;
    for (const [before, past] of [[12, 8], [20, 12], [28, 16]]) {
      keep = Math.max(1, path.length - before * 2);
      const start = Math.max(0, m - before - 10);
      const near = lineOf(cut(line.points, start, Math.min(line.total, m + past + 15)));
      const goal = Math.min(to, m + past) - start;
      found = search(
        grid,
        path[keep - 1],
        (x, y, turn, back) => !back && near.along(x, y) >= goal && (goal >= to - start || near.lined(x, y, turn)),
        (x, y) => Math.max(0, goal - near.along(x, y))
      );
      if (found) break;
    }
    if (!found) return null;
    path = [...path.slice(0, keep), ...found.slice(1)];
    bend = 0;
  }
  return null;
}

const metres = (a: BNGPoint, b: BNGPoint) => geo.length(geo.sub(a, b));

/** Every bin lorry round a layout needs: one for each way in. Empty when the roads are short enough to back out of. */
export function roundsOf(layout: LayoutResult): Round[] {
  const bays = (layout.turningHeadsBng ?? []).map(bayLine);
  const like = layout.roads[0];
  if (!like) return [];
  const lines = layout.roads.map((r) => r.centerlineBng).filter((l) => l.length > 1);
  const parents = lines.map((l, i) => lines.findIndex((o, j) => j !== i && nearestOnPath(o, l[0]).distanceM < 0.3 && metres(o[0], l[0]) > 0.3));
  const roots = lines.map((_, i) => i).filter((i) => parents[i] < 0);
  const outside = roots.map((i): BNGPoint => geo.add(lines[i][0], geo.scale(geo.normalize(geo.sub(lines[i][0], lines[i][1])), OUTSIDE_M)));

  // The road outside is somebody else's: a straight run in is taken for granted.
  const aprons = roots.map((r, k) => roadOutline([outside[k], pathAt(lines[r], 1).point], like.widthM)).filter((r) => r !== null);
  const grid = gridOf([...roadShapes(layout).tarmac, ...aprons]);

  /** The roads from outside the entrance to the end of road `i`, as one line. */
  const wayIn = (i: number): { root: number; points: BNGPoint[] } => {
    let points = lines[i];
    let road = i;
    for (let guard = 0; parents[road] >= 0 && guard < lines.length; guard++) {
      const parent = lines[parents[road]];
      const cut = nearestOnPath(parent, lines[road][0]).at * pathLength(parent);
      const before = parent.filter((_, k) => pathLength(parent.slice(0, k + 1)) < cut - 0.05);
      points = [...before, ...points];
      road = parents[road];
    }
    const root = roots.indexOf(road);
    return { root, points: [outside[root], ...points] };
  };
  /** From the end of one way in to the end of another, or back outside. */
  const wayBetween = (a: BNGPoint[], b: BNGPoint[] | null): BNGPoint[] => {
    if (!b) return [...a].reverse();
    let k = 0;
    while (k < a.length && k < b.length && metres(a[k], b[k]) < 0.01) k++;
    // Where they part: on both, at whichever road turns off first.
    const lineA = a.slice(k - 1);
    const lineB = b.slice(k - 1);
    const offA = nearestOnPath(lineB, lineA[1] ?? lineA[0]);
    const offB = nearestOnPath(lineA, lineB[1] ?? lineB[0]);
    const part = offA.distanceM < 0.3 && lineA.length > 1 ? lineA[1] : offB.distanceM < 0.3 && lineB.length > 1 ? lineB[1] : lineA[0];
    const tidy = [...a.slice(k).reverse(), part, ...b.slice(k)];
    return tidy.filter((p, i) => i === 0 || metres(p, tidy[i - 1]) > 0.01);
  };

  const stopsAt = bays.map(([mouth, end]) => {
    const road = lines.map((l, i) => ({ i, m: nearestOnPath(l, mouth).distanceM })).reduce((x, y) => (y.m < x.m ? y : x)).i;
    return { at: [(mouth[0] + end[0]) / 2, (mouth[1] + end[1]) / 2] as BNGPoint, ...wayIn(road), short: 0.5 };
  });
  // With no turning place it goes to the end, backs up and turns in the last side road. Unless there's a way round: then it just keeps going.
  const wayRound = lines.some((l, i) => lines.some((o, j) => j !== i && metres(o[0], l[l.length - 1]) > 0.3 && nearestOnPath(o, l[l.length - 1]).distanceM < 0.3));
  roots.forEach((road, root) => {
    if (wayRound) return;
    if (stopsAt.some((s) => s.root === root) || pathLength(lines[road]) <= BACK_UP_M || !parents.includes(road)) return;
    stopsAt.push({ at: lines[road][lines[road].length - 1], ...wayIn(road), short: 0.5 });
  });
  return roots.flatMap((_, root): Round[] => {
    // Nearest first. The far end is last, which leaves one long run out.
    const todo = stopsAt.filter((s) => s.root === root).sort((a, b) => pathLength(a.points) - pathLength(b.points));
    if (todo.length === 0) return [];
    const stops: Stop[] = [];
    const poses: Pose[] = [];
    const first = lineOf(todo[0].points);
    const from = first.lane(BEHIND_M + 0.5);
    const ready: Pose[] = [{ x: from[0], y: from[1], turn: first.facing(BEHIND_M + 0.5), back: false }];
    /** The last way in to a turning place, so the turn can be made again for somewhere else. */
    let last: { stop: (typeof todo)[number]; way: Pose[] } | null = null;
    /** Turns round where it is and lines up with the road to `b`, or the way out. */
    const comeRound = (b: BNGPoint[] | null): { poses: Pose[]; moves: number } | null => {
      if (!last) return { poses: ready, moves: 1 };
      const all = wayBetween(last.stop.points, b);
      const clear = Math.min(24, pathLength(all) - AHEAD_M - 1);
      const line = lineOf(cut(all, 0, Math.min(pathLength(all), clear + 20)));
      const goal = (x: number, y: number, turn: number, back: boolean) => !back && line.along(x, y) >= clear && line.lined(x, y, turn);
      const toGo = (x: number, y: number, turn: number) => {
        const m = line.along(x, y);
        return Math.max(clear - m, TIGHTEST_M * Math.max(0, apart(turn, line.facing(Math.max(m, clear))) - 0.14));
      };
      let best: { poses: Pose[]; moves: number } | null = null;
      // Where it starts to swing matters in a tight spot, so a few are tried. Then again more finely, for a way in three.
      for (const [sooner, how, most] of [[0, COARSE, 255], [6, COARSE, MOVES_ALLOWED], [14, COARSE, MOVES_ALLOWED], [10, FINE, MOVES_ALLOWED]] as const) {
        const keep = last.way.length - sooner * 3;
        if (keep < 2) continue;
        const found = search(grid, last.way[keep - 1], goal, toGo, how, most);
        if (!found) continue;
        const moves = 1 + found.reduce((n, p, i) => n + (p.back !== (i > 0 && found[i - 1].back) ? 1 : 0), 0);
        if (!best || moves < best.moves) best = { poses: [...last.way.slice(1, keep), ...found.slice(1)], moves };
        if (best.moves <= MOVES_ALLOWED) break;
      }
      return best;
    };
    const note = (round: { poses: Pose[]; moves: number }) => {
      if (last) stops.push({ at: last.stop.at, moves: round.moves, from: poses.length + last.way.length - 24, to: poses.length + round.poses.length - 1 });
      poses.push(...round.poses);
    };
    const fail = (s: (typeof todo)[number]) => stops.push({ at: s.at, moves: null, from: poses.length, to: poses.length });
    for (const stop of todo) {
      const round = comeRound(stop.points);
      const line = lineOf(last ? wayBetween(last.stop.points, stop.points) : stop.points);
      const way = round && follow(grid, line, round.poses[round.poses.length - 1], line.total - stop.short - AHEAD_M);
      if (!round || !way) {
        fail(stop);
        continue;
      }
      note(round);
      last = { stop, way };
    }
    if (last) {
      const { stop } = last as { stop: (typeof todo)[number] };
      const round = comeRound(null);
      const line = lineOf(wayBetween(stop.points, null));
      const out = round && follow(grid, line, round.poses[round.poses.length - 1], line.total - AHEAD_M - 0.5);
      if (round && out) {
        note(round);
        poses.push(...out.slice(1));
      } else fail(stop);
    }
    return [{ poses, stops }];
  });
}
