// Independent check of every layout on new roads, designed by the engine or
// placed by hand. Works only from the finished shapes and the inputs: it
// shares no code with the parts of src/engine that lay roads, place homes
// or choose open space.

import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, HouseTypeId, PlacedPlot } from "../src/engine/types";
import { geo, rules } from "../src/engine";
import type { InvariantResult } from "./invariants";

/** Outside width of a garage a car is allowed to count in: 3.6m inside in Pembrokeshire, 3.0m elsewhere, and 0.2m of wall each side. */
export const garageWidthM = (inputs: EngineInputs) => (inputs.localAuthority === "pembrokeshire" ? 4 : 3.4);

export interface CheckContext {
  /** Where houses may stand: the site less a strip round the edge. */
  buildable: BNGPolygon;
  /** Share of the site to leave open, 0 to 1. */
  openShare: number;
  /** Zones that bar everything, and zones that bar at least houses. */
  nothingHere: BNGPolygon[];
  noHomes: BNGPolygon[];
  /** Types the mix allows, each at the floor area it is really built at. */
  types: { type: HouseTypeId; giaM2: number }[];
  /** Of those, the ones still behind their share of the mix. */
  due: HouseTypeId[];
}

const HALF = rules.ROAD_WIDTH_M / 2;
const FRONT = HALF + rules.PAVEMENT_WIDTH_M;
/** A turning bay reaches 12m from the middle of the road, with at least 12m of road past the middle of it. */
const BAY = 12;
const BACK_UP_M = 20;
const isLow = (t: HouseTypeId) => rules.STOREYS[t] === 1;
const dist = (a: BNGPoint, b: BNGPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = (r: BNGPolygon): BNGPoint => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

interface Walk {
  p: BNGPoint;
  dir: BNGPoint;
  along: number;
}

/** Points every `stepM` along a line, ends included, each with the direction there. */
function walk(line: BNGPoint[], stepM: number): Walk[] {
  const out: Walk[] = [];
  let along = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const len = dist(line[i], line[i + 1]);
    if (len < 1e-9) continue;
    const dir: BNGPoint = [(line[i + 1][0] - line[i][0]) / len, (line[i + 1][1] - line[i][1]) / len];
    const n = Math.max(1, Math.ceil(len / stepM));
    for (let k = 0; k < n; k++) out.push({ p: [line[i][0] + (dir[0] * len * k) / n, line[i][1] + (dir[1] * len * k) / n], dir, along: along + (len * k) / n });
    along += len;
    if (i === line.length - 2) out.push({ p: line[i + 1], dir, along });
  }
  return out;
}

const toLine = (p: BNGPoint, line: BNGPoint[]) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, geo.distancePointToSegment(p, line[i - 1], line[i]));
  return best;
};
const segments = (line: BNGPoint[]) => line.slice(1).map((b, i): BNGPolygon => [line[i], b]);

/** Radius of the circle through three points. */
function radius(a: BNGPoint, b: BNGPoint, c: BNGPoint): number {
  const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return cross < 1e-9 ? Infinity : (dist(a, b) * dist(b, c) * dist(a, c)) / (2 * cross);
}

/** Do two convex shapes come nearer than `gap`? */
const nearer = (a: BNGPolygon, b: BNGPolygon, gap: number) =>
  geo.convexPolygonsOverlap(a, b) || (gap > 0 && geo.minDistanceBetweenPolygons(a, b) < gap);

/** A road and its pavements, piece by piece. Ends are flat: a home or a green may stand beside the end of a road. */
const corridor = (line: BNGPoint[]) =>
  segments(line).map(([a, end], i, all): BNGPolygon => {
    const n = geo.scale([-(end[1] - a[1]) / dist(a, end), (end[0] - a[0]) / dist(a, end)], FRONT - 0.02);
    // The same 2cm off the far end as off the sides.
    const b = i === all.length - 1 ? geo.add(end, geo.scale(geo.sub(a, end), 0.02 / dist(a, end))) : end;
    return [geo.add(a, n), geo.add(b, n), geo.sub(b, n), geo.sub(a, n)];
  });

/**
 * Enough land left open, and one proper green on bigger schemes. Measured
 * by dropping points on the site every 2m and seeing what each lands on.
 */
export function checkOpenSpace(output: EngineOutput, boundary: BNGPolygon, share: number, nothingHere: BNGPolygon[]): InvariantResult {
  const { plots, roads, turningHeadsBng: heads = [], greensBng: greens = [] } = output.layout;
  const done = (problem: string | null): InvariantResult => ({ id: "open-space", label: "Enough open space, with a proper green", pass: problem === null, detail: problem ?? "ok" });
  if (plots.length === 0) return done(null);
  const lines = roads.map((r) => r.centerlineBng);
  const xs = boundary.map((p) => p[0]);
  const ys = boundary.map((p) => p[1]);
  const inside = (p: BNGPoint, shape: BNGPolygon) => {
    const c = mean(shape);
    return Math.abs(p[0] - c[0]) < 40 && Math.abs(p[1] - c[1]) < 40 && geo.pointInPolygon(p, shape);
  };
  let on = 0;
  let open = 0;
  for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x += 2) {
    for (let y = Math.min(...ys) + 1; y < Math.max(...ys); y += 2) {
      const p: BNGPoint = [x, y];
      if (!geo.pointInPolygon(p, boundary)) continue;
      on++;
      if (lines.some((l) => toLine(p, l) < FRONT) || heads.some((h) => inside(p, h) || toLine(p, [...h, h[0]]) < rules.PAVEMENT_WIDTH_M) || plots.some((q) => inside(p, q.plotBng))) continue;
      open++;
    }
  }
  // Points are a sample: allow what four in every hundred landing on the wrong side of an edge could do on a small site.
  const slack = Math.min(0.04, 2 / Math.sqrt(on));
  if (open / on < share - slack) return done(`Only ${((open / on) * 100).toFixed(1)}% of the site is open; ${(share * 100).toFixed(0)}% is needed.`);
  for (const g of greens) {
    if (!geo.convexPolygonFullyInside(g, boundary)) return done("A green leaves the site.");
    if (plots.some((q) => geo.convexPolygonsOverlap(g, q.plotBng))) return done("A home stands on a green.");
    if (heads.some((h) => geo.convexPolygonsOverlap(g, h)) || lines.some((l) => corridor(l).some((c) => geo.convexPolygonsOverlap(g, c)))) return done("A road crosses a green.");
  }
  if (plots.length < rules.GREEN_FROM_HOMES) return done(null);
  const width = (r: BNGPolygon) => geo.area(r) / Math.max(...r.map((a, i) => dist(a, r[(i + 1) % r.length])));
  const already = nothingHere.filter((z) => width(z) >= rules.MIN_GREEN_WIDTH_M).reduce((s, z) => s + geo.area(z), 0);
  const needed = geo.area(boundary) * rules.GREEN_SHARE - already;
  if (needed < rules.MIN_GREEN_WIDTH_M ** 2) return done(null);
  // Reachable: the edge of a pavement is right beside it.
  const onStreet = (g: BNGPolygon) =>
    lines.length === 0 ||
    lines.some((l) => segments(l).some((s) => geo.minDistanceBetweenPolygons(g, s) <= FRONT + rules.GREEN_TO_STREET_M + 0.01)) ||
    // A square corner of pavement sticks out further than its width.
    heads.some((h) => geo.minDistanceBetweenPolygons(g, h) <= rules.GREEN_TO_STREET_M + rules.PAVEMENT_WIDTH_M * Math.SQRT2 + 0.01);
  const biggest = greens.filter((g) => width(g) >= rules.MIN_GREEN_WIDTH_M - 0.01 && onStreet(g)).reduce((m, g) => Math.max(m, geo.area(g)), 0);
  return done(biggest >= needed - 0.5 ? null : `The biggest green on a street is ${biggest.toFixed(0)}m²; ${needed.toFixed(0)}m² is needed.`);
}

export function checkRoadLayout(output: EngineOutput, boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs, ctx: CheckContext): InvariantResult[] {
  const results: InvariantResult[] = [];
  const report = (id: string, label: string, problem: string | null) => results.push({ id, label, pass: problem === null, detail: problem ?? "ok" });
  const { plots, roads, turningHeadsBng: heads = [], parkingSpacesBng } = output.layout;
  const sides = inputs.sideRoads ?? [];
  /** Where each road comes in from outside, or null for one that leaves another road. */
  const comesInAt = [entrance, ...sides.map((s) => (s.from === -1 ? (inputs.secondEntrance ?? null) : null))];
  const lines = roads.map((r) => r.centerlineBng);
  const walks = lines.map((l) => walk(l, 0.5));
  const lengths = walks.map((w) => w[w.length - 1]?.along ?? 0);

  // 1. Roads exactly where the user put them.
  let moved: string | null = roads.length !== sides.length + 1 ? `${roads.length} roads built from ${sides.length + 1} drawn.` : null;
  const wanted = [{ end: inputs.roadEnd!, bend: inputs.roadBend }, ...sides];
  lines.forEach((l, i) => {
    if (moved) return;
    const joins = i > 0 ? sides[i - 1].joins : undefined;
    if (!joins && dist(l[l.length - 1], wanted[i].end) > 1e-6) moved = `Road ${i + 1} ends somewhere else.`;
    if (joins) {
      const onto = walks[joins.road];
      if (!onto || toLine(l[l.length - 1], lines[joins.road]) > 1e-3) moved = `Road ${i + 1} doesn't reach the road it runs into.`;
      else {
        const m = onto.reduce((a, b) => (dist(a.p, l[l.length - 1]) < dist(b.p, l[l.length - 1]) ? a : b)).along;
        if (Math.abs(m - joins.at * lengths[joins.road]) > 0.6) moved = `Road ${i + 1} runs into road ${joins.road + 1} at the wrong place.`;
      }
    }
    if (wanted[i].bend && toLine(wanted[i].bend!, l) > 0.25) moved = `Road ${i + 1} misses its bend.`;
    const inAt = comesInAt[i];
    if (inAt ? dist(l[0], inAt) > 1e-6 : !lines[sides[i - 1].from] || toLine(l[0], lines[sides[i - 1].from]) > 1e-3) moved = `Road ${i + 1} starts somewhere else.`;
    if (!inAt && !moved) {
      const parent = walks[sides[i - 1].from];
      const at = parent.reduce((a, b) => (dist(a.p, l[0]) < dist(b.p, l[0]) ? a : b)).along / (lengths[sides[i - 1].from] || 1);
      if (Math.abs(at - sides[i - 1].at) * lengths[sides[i - 1].from] > 0.6) moved = `Road ${i + 1} leaves its road at the wrong place.`;
    }
  });
  if (sides.filter((s) => s.from === -1).length > 1) moved = "Two roads start at the second entrance.";
  report("user-roads", "Roads kept exactly as drawn", moved);
  if (roads.length !== sides.length + 1) return results;

  const lineM = (i: number) => segments(lines[i]).reduce((sum, [a, b]) => sum + dist(a, b), 0);
  /** Every road that starts on road `i`: how far along, and on which side. */
  const leaving = (i: number) => {
    const met: { j: number; m: number; left: boolean }[] = [];
    lines.forEach((other, j) => {
      if (j === i || comesInAt[j] || toLine(other[0], lines[i]) > 0.02) return;
      // Its parent is the one it was drawn from, not another road that happens to start at the same spot.
      if (j > 0 && sides[j - 1].from !== i) return;
      let before = 0;
      for (const [a, b] of segments(lines[i])) {
        if (geo.distancePointToSegment(other[0], a, b) <= 0.02) met.push({ j, m: before + dist(a, other[0]), left: (b[0] - a[0]) * (other[1][1] - other[0][1]) - (b[1] - a[1]) * (other[1][0] - other[0][0]) > 0 });
        before += dist(a, b);
      }
    });
    return met;
  };
  /** How far along road `i` each other road leaves it or runs into it, as drawn. */
  const junctions = (i: number): number[] => {
    const ends = lines.flatMap((l, j) => (j > 0 && sides[j - 1].joins?.road === i ? [l[l.length - 1]] : []));
    const joined = ends.flatMap((p) => {
      let before = 0;
      for (const [a, b] of segments(lines[i])) {
        if (geo.distancePointToSegment(p, a, b) <= 0.02) return [before + dist(a, p)];
        before += dist(a, b);
      }
      return [];
    });
    return [...leaving(i).map((o) => o.m), ...joined];
  };
  /** The road each end of road `i` meets, as drawn: where it starts from, then what it runs into. */
  const meets = (i: number): [number | null, number | null] => (i === 0 ? [null, null] : [comesInAt[i] ? null : sides[i - 1].from, sides[i - 1].joins?.road ?? null]);
  /**
   * Could a lorry at this place just keep going? Found by cutting the road
   * there: if both sides of the cut are still joined up, by other roads or
   * by the road outside between two entrances, there's a way round.
   */
  const keepsGoing = ((): ((i: number, m: number) => boolean) => {
    if (!sides.some((x) => x.joins)) return () => false;
    const spots: { i: number; m: number; p: BNGPoint }[] = [];
    const first: number[] = [];
    walks.forEach((w, i) => {
      first.push(spots.length);
      w.filter((_, k) => k % 4 === 0 || k === w.length - 1).forEach((a) => spots.push({ i, m: a.along, p: a.p }));
    });
    first.push(spots.length);
    const outside = spots.length;
    const next: number[][] = Array.from({ length: outside + 1 }, () => []);
    const link = (a: number, b: number) => (next[a].push(b), next[b].push(a));
    const nearest = (road: number, p: BNGPoint) => {
      let best = first[road];
      for (let k = first[road]; k < first[road + 1]; k++) if (dist(spots[k].p, p) < dist(spots[best].p, p)) best = k;
      return best;
    };
    lines.forEach((l, i) => {
      for (let k = first[i] + 1; k < first[i + 1]; k++) link(k - 1, k);
      const [from, into] = meets(i);
      link(first[i], from === null ? outside : nearest(from, l[0]));
      if (into !== null) link(first[i + 1] - 1, nearest(into, l[l.length - 1]));
    });
    const known = new Map<number, boolean>();
    /** With the piece from spot `a` to the next one taken out. */
    const stillJoined = (a: number): boolean => {
      const had = known.get(a);
      if (had !== undefined) return had;
      const seen = new Uint8Array(outside + 1);
      const todo = [a];
      seen[a] = 1;
      while (todo.length > 0) {
        const at = todo.pop()!;
        for (const b of next[at]) {
          if (seen[b] || (at === a && b === a + 1) || (at === a + 1 && b === a)) continue;
          seen[b] = 1;
          todo.push(b);
        }
      }
      known.set(a, seen[a + 1] === 1);
      return seen[a + 1] === 1;
    };
    return (i, m) => {
      for (let k = first[i]; k + 1 < first[i + 1]; k++) if (spots[k + 1].m >= m - 0.3 && spots[k].m <= m + 0.3 && stillJoined(k)) return true;
      return false;
    };
  })();
  /**
   * How far a lorry would have to reverse: from the end of the road back to the last place it can turn. That's another road
   * at least 12m long, somewhere it can just keep going, or the road it leaves. But where that road stops within 13m of the junction there's only a bend, unless
   * another goes off the other way, it can keep going round there, or that road has a turning bay of its own. The whole way for a road from outside with none.
   */
  const deadEndM = (i: number): number => {
    const total = lineM(i);
    if (keepsGoing(i, total)) return 0;
    let last = -Infinity;
    if (sides.some((x) => x.joins)) for (let m = 0; m < total; m += 0.5) if (keepsGoing(i, m)) last = m;
    // That's only to the nearest metre. A way round ends where another road meets this one, and that can be measured.
    const corner = junctions(i).reduce((a, m) => (Math.abs(m - last) < Math.abs(a - last) ? m : a), Infinity);
    if (Math.abs(corner - last) < 1) last = corner;
    if (!comesInAt[i]) {
      const parent = sides[i - 1].from;
      const met = leaving(parent);
      const mine = met.find((o) => o.j === i);
      if (!mine) return Infinity;
      const past = lineM(parent) - mine.m;
      if (past >= 12.99 || keepsGoing(parent, mine.m) || met.some((o) => o.left !== mine.left && Math.abs(o.m - mine.m) < 1.01) || deadEndM(parent) - HALF > BACK_UP_M) last = Math.max(last, 0);
    }
    for (const { j, m } of leaving(i)) if (lineM(j) >= BAY - 1e-6) last = Math.max(last, m);
    return total - last;
  };

  // 2. Road rules, found from the drawn lines.
  const faults: { kind: RegExp; certain: boolean; text: string }[] = [];
  const fault = (kind: RegExp, certain: boolean, text: string) => faults.push({ kind, certain, text });
  // The access edge(s), and whether a point is off site on the street side of one rather than on the land next door.
  const clockwise = boundary.reduce((s, a, i) => s + (boundary[(i + 1) % boundary.length][0] - a[0]) * (boundary[(i + 1) % boundary.length][1] + a[1]), 0) > 0;
  const accessAt = (at: BNGPoint) => boundary
    .map((a, i) => [a, boundary[(i + 1) % boundary.length]])
    .filter(([a, b]) => geo.distancePointToSegment(at, a, b) <= 0.5);
  const acrossAccess = (q: BNGPoint, [a, b]: BNGPoint[], slackM: number) => {
    const left = ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / dist(a, b);
    return (clockwise ? left : -left) > -slackM;
  };
  for (const at of comesInAt) {
    const onEdge = at ? Math.min(...boundary.map((a, i) => geo.distancePointToSegment(at, a, boundary[(i + 1) % boundary.length]))) : 0;
    if (onEdge > 0.5) fault(/no longer starts/, true, "doesn't start on the boundary");
  }
  walks.forEach((w, i) => {
    const line = lines[i];
    const lengthM = lengths[i];
    const which = `road ${i + 1}`;
    const inAt = comesInAt[i];
    const access = inAt ? accessAt(inAt) : [];
    if (!inAt && lengthM < 10.1) fault(/too short/, lengthM < 9.9, `${which} is very short`);
    const [, runsInto] = meets(i);
    if (inAt && runsInto === null && lengthM < BAY + FRONT + 0.1) fault(/too short/, lengthM < BAY + FRONT - 0.1, `${which} is too short to turn in`);

    // Kerbs on site; the main road's mouth may be skewed for one road width.
    // On a corner either edge may be the access, but only one of them: both kerbs are judged against the same one.
    let latest = 0; // how far in the slower kerb gets before it is on site
    // A quarter of a metre sideways into the land next door is within the accuracy of any map, so it may be refused but needn't be.
    // The engine measures the mouth along the kerb, this along the centreline. On a bend the inner kerb is up to a seventh shorter.
    const outsideFrom = (edge: BNGPoint[] | null, slackM: number, mouthM = rules.ROAD_WIDTH_M) => {
      let outside = 0;
      for (const x of [-HALF, 0, HALF]) {
        let entered = false;
        let run = 0;
        for (const { p, dir, along } of walk(line, 0.1)) {
          if (along === 0) continue;
          const q: BNGPoint = [p[0] - dir[1] * x, p[1] + dir[0] * x];
          const inside = geo.pointInPolygon(q, boundary);
          if (inside && !entered) latest = Math.max(latest, along);
          entered ||= inside;
          run = inside || (!entered && along <= mouthM && edge && acrossAccess(q, edge, slackM)) ? 0 : run + 0.1;
          outside = Math.max(outside, run);
        }
        if (!entered) outside = Infinity;
      }
      return outside;
    };
    const outside = Math.min(...(access.length > 0 ? access : [null]).map((e) => outsideFrom(e, 0.05)));
    const surelyOutside = Math.min(...(access.length > 0 ? access : [null]).map((e) => outsideFrom(e, 0.26, rules.ROAD_WIDTH_M * 1.16)));
    // Where a bend is drawn in short straights, the outer kerb goes furthest at the joints, which the walk steps past.
    const joints = segments(line).slice(1).some(([p, b], k) => {
      const [u, v] = [geo.normalize(geo.sub(p, line[k])), geo.normalize(geo.sub(b, p))];
      const mid = geo.normalize(geo.add(u, v));
      return [-HALF, HALF].some((x) => !geo.pointInPolygon([p[0] - (mid[1] * x) / geo.dot(mid, v), p[1] + (mid[0] * x) / geo.dot(mid, v)], boundary));
    });
    const poke = boundary.some((c) => {
      const near = w.reduce((a, b) => (dist(a.p, c) < dist(b.p, c) ? a : b));
      return near.along > rules.ROAD_WIDTH_M - 0.5 && near.along < lengthM - 0.01 && toLine(c, line) < HALF - 0.2;
    });
    // The engine measures along the kerb, this along the centreline: on a bend the outer kerb is up to a seventh longer.
    if (inAt && latest > rules.ROAD_WIDTH_M * 0.85) fault(/outside the site|along the edge/, false, `${which} takes ${latest.toFixed(1)}m to get on site`);
    if (outside > 0 || poke || joints) fault(/outside the site|along the edge/, surelyOutside > 0.41, `${which} leaves the site`);

    // Room to walk beside it: 2m clear on one side or the other, past the mouth.
    const sideClear = ({ p, dir }: Walk, x: number) => geo.pointInPolygon([p[0] - dir[1] * x, p[1] + dir[0] * x], boundary);
    let noPath = 0;
    let longest = 0;
    for (const a of w) {
      if (a.along < rules.ROAD_WIDTH_M + 0.5 || a.along > lengthM - 0.5) continue;
      noPath = sideClear(a, FRONT - 0.05) || sideClear(a, -FRONT + 0.05) ? 0 : noPath + 0.5;
      longest = Math.max(longest, noPath);
    }
    if (w.some((a) => a.along >= rules.ROAD_WIDTH_M - 0.5 && !sideClear(a, FRONT + 0.05) && !sideClear(a, -FRONT - 0.05))) fault(/room for a pavement/, longest > 1.5, `${which} has no room for a pavement`);

    let tight = Infinity;
    for (let k = 4; k + 4 < w.length; k++) tight = Math.min(tight, radius(w[k - 4].p, w[k].p, w[k + 4].p));
    // Measured over 4m of a line drawn in 2.5m pieces, so good to about a fifth.
    if (tight < rules.MIN_BEND_RADIUS_M * 1.35) fault(/too tight/, tight < rules.MIN_BEND_RADIUS_M * 0.65, `${which} bends at ${tight.toFixed(1)}m radius`);

    const surface = segments(line).map(([a, b]) => {
      const n: BNGPoint = [(-(b[1] - a[1]) / dist(a, b)) * HALF, ((b[0] - a[0]) / dist(a, b)) * HALF];
      return [geo.add(a, n), geo.add(b, n), geo.sub(b, n), geo.sub(a, n)];
    });
    if (surface.some((s) => ctx.nothingHere.some((z) => geo.convexPolygonsOverlap(s, z)))) fault(/Nothing here/, true, `${which} crosses "Nothing here" land`);

    if (!inAt) {
      const from = sides[i - 1].from;
      // Direction across 4m of the road it leaves: a bend is drawn in short straight pieces, so one piece alone can be 4 degrees out.
      const parent = walks[from];
      const near = parent.reduce((best, b, k) => (dist(b.p, line[0]) < dist(parent[best].p, line[0]) ? k : best), 0);
      const parentDir = geo.normalize(geo.sub(parent[Math.min(parent.length - 1, near + 4)].p, parent[Math.max(0, near - 4)].p));
      // From the very end of a road it carries on, so only doubling back is too sharp.
      const cos = geo.dot(parentDir, w[0].dir);
      const carriesOn = dist(parent[parent.length - 1].p, line[0]) < 0.06;
      const angle = (Math.acos(Math.min(1, Math.max(-1, carriesOn ? -cos : Math.abs(cos)))) * 180) / Math.PI;
      if (angle < rules.MIN_JUNCTION_ANGLE_DEG + 4) fault(/too sharp/, angle < rules.MIN_JUNCTION_ANGLE_DEG - 4, `${which} leaves at ${angle.toFixed(0)}°`);
    }
    if (runsInto !== null && lines[runsInto]) {
      const onto = walks[runsInto];
      const end = line[line.length - 1];
      const near = onto.reduce((best, b, k) => (dist(b.p, end) < dist(onto[best].p, end) ? k : best), 0);
      const along = geo.normalize(geo.sub(onto[Math.min(onto.length - 1, near + 4)].p, onto[Math.max(0, near - 4)].p));
      const cos = geo.dot(along, w[w.length - 1].dir);
      // Meeting at the end of it is carrying on, so only doubling back is too sharp.
      const atItsEnd = dist(onto[onto.length - 1].p, end) < 0.06;
      const angle = (Math.acos(Math.min(1, Math.max(-1, atItsEnd ? cos : Math.abs(cos)))) * 180) / Math.PI;
      if (angle < rules.MIN_JUNCTION_ANGLE_DEG + 4) fault(/too sharp/, angle < rules.MIN_JUNCTION_ANGLE_DEG - 4, `${which} joins at ${angle.toFixed(0)}°`);
    }
    for (let j = 0; j < i; j++) {
      /** How much to leave out at each end of road `a`: more where it meets road `b`, a little where both meet the same road. */
      const spare = (a: number, b: number) => meets(a).map((m) => (m === b ? 12.5 : m !== null && meets(b).includes(m) ? 5.6 : 0));
      const [mine, theirs] = [spare(i, j), spare(j, i)];
      const kept = (a: Walk, [start, end]: number[], total: number) => (start === 0 || a.along >= start) && (end === 0 || a.along <= total - end);
      let least = Infinity;
      for (const a of w) if (kept(a, mine, lengthM)) for (const b of walks[j]) if (kept(b, theirs, lengths[j])) least = Math.min(least, dist(a.p, b.p));
      if (least < 2 * FRONT + 0.6) fault(/runs into/, least < 2 * FRONT - 0.6, `${which} comes within ${least.toFixed(1)}m of road ${j + 1}`);
      // Nearer the junction the exact skip differs, so a clash there is possible, not certain.
      const hugs = (from: number, onto: number, [start, end]: number[]) => walks[from].some((a) => (start === 0 || a.along > 9.5) && (end === 0 || a.along < lengths[from] - 9.5) && toLine(a.p, lines[onto]) < 2 * FRONT);
      if ((mine.includes(12.5) && hugs(i, j, mine)) || (theirs.includes(12.5) && hugs(j, i, theirs))) fault(/runs into/, false, `${which} hugs road ${j + 1}`);
    }

    // Is there anywhere for a turning bay near the end?
    if (deadEndM(i) > BACK_UP_M + HALF) {
      let found = false;
      const fromEnd = walk([...line].reverse(), 0.25).map((a) => ({ ...a, dir: geo.scale(a.dir, -1) }));
      for (let m = BAY; m <= BACK_UP_M && lengthM - m >= HALF - 0.01; m += 0.25) {
        const last = fromEnd.reduce((best, x) => (x.along <= m + 1e-9 ? x : best));
        const a = { dir: last.dir, p: geo.sub(last.p, geo.scale(last.dir, m - last.along)) };
        for (const x of [1, -1]) {
          const spot = (along: number, across: number): BNGPoint => [a.p[0] + a.dir[0] * along - a.dir[1] * across * x, a.p[1] + a.dir[1] * along + a.dir[0] * across * x];
          // Ten centimetres less all round: the engine may only just have fitted one, on a bend measured from the other end.
          const [wide, long] = [HALF - 0.1, BAY - 0.1];
          const bay = [spot(-wide, 0), spot(wide, 0), spot(wide, long), spot(-wide, long)];
          found ||= geo.convexPolygonFullyInside(bay, boundary) && !ctx.nothingHere.some((z) => geo.convexPolygonsOverlap(bay, z));
        }
        if (found) break;
      }
      // It may also be refused for touching another road, or fit only between the places the engine tries.
      fault(/turning bay/, !found, `${which} has no room to turn`);
    }
  });

  if (output.metrics.zeroHomesCause === "road-breaks-rule") {
    const reason = output.metrics.zeroHomesReason ?? "";
    report("user-road", "A refused road really breaks the rule it was given", faults.some((f) => f.kind.test(reason)) ? null : `No sign of: "${reason}"`);
    report("no-homes-on-broken-road", "No homes on a refused road", plots.length === 0 && roads.filter((r) => r.broken).length === 1 ? null : "Homes placed, or no road marked as broken.");
    return results;
  }
  const missed = output.metrics.zeroHomesCause === "boundary-too-complex" ? undefined : faults.find((f) => f.certain);
  report("user-road", "Every road rule kept, or reported", missed ? `Not reported: ${missed.text}.` : null);

  // 3. Turning bays that were built.
  let bayProblem: string | null = null;
  /** The road a bay is on, and how much road there is past it. */
  const bayOn = heads.map((h) => {
    const mouth: BNGPoint = [(h[0][0] + h[1][0]) / 2, (h[0][1] + h[1][1]) / 2];
    const i = lines.reduce((best, l, k) => (toLine(mouth, l) < toLine(mouth, lines[best]) ? k : best), 0);
    const at = walks[i]?.reduce((a, b) => (dist(a.p, mouth) < dist(b.p, mouth) ? a : b));
    return { i, offM: lines[i] ? toLine(mouth, lines[i]) : Infinity, pastM: at ? lengths[i] - at.along : 0, square: at ? Math.abs(geo.dot(at.dir, geo.normalize(geo.sub(h[3], h[0])))) : 1 };
  });
  lines.forEach((_, i) => {
    if (deadEndM(i) <= BACK_UP_M + HALF) return;
    if (output.metrics.zeroHomesCause !== "boundary-too-complex" && !bayOn.some((b) => b.i === i && b.offM < 0.01 && b.pastM > BAY - 0.3 && b.pastM < BACK_UP_M + 0.3)) bayProblem = `Road ${i + 1} has no turning bay.`;
  });
  heads.forEach((h, k) => {
    if (Math.abs(geo.area(h) - BAY * 2 * HALF) > 0.01 || Math.abs(dist(h[0], h[1]) - 2 * HALF) > 0.01) bayProblem = "A turning bay is the wrong size.";
    // A bend is drawn in short straights, up to 7 degrees from one to the next.
    if (bayOn[k].offM > 0.01 || bayOn[k].square > 0.15) bayProblem = "A turning bay isn't square to its road.";
    if (!geo.convexPolygonFullyInside(h, boundary)) bayProblem = "A turning bay leaves the site.";
    if (ctx.nothingHere.some((z) => geo.convexPolygonsOverlap(h, z))) bayProblem = 'A turning bay is on "Nothing here" land.';
    if (lines.some((l, i) => i !== bayOn[k].i && corridor(l).some((c) => geo.convexPolygonsOverlap(c, h)))) bayProblem = "A turning bay runs into another road.";
  });
  report("turning-bays", "A turning bay at every dead end that needs one", bayProblem);

  if (plots.length === 0) {
    report("has-plots", "A plain reason for no homes", output.metrics.zeroHomesReason ? null : "No homes and no reason.");
    return results;
  }

  // 4. Every home, against everything.
  const garden = inputs.minGardenDepthM ?? rules.MIN_GARDEN_DEPTH_M;
  const b2b = inputs.backToBackM ?? rules.BACK_TO_BACK_M;
  const sideGap = rules.SIDE_GAP_TIER_M[inputs.sideGapTier ?? "tighter"];
  // From the whole plot, not the house: a garage puts the house to one side.
  const back = (p: PlacedPlot) => geo.normalize(geo.sub(mean(p.gardenBng!), mean(p.plotBng)));
  const spread = (poly: BNGPolygon, axis: BNGPoint) => {
    const v = poly.map((q) => geo.dot(q, axis));
    return [Math.min(...v), Math.max(...v)];
  };
  /** The land `depth` deep behind (or in front of) a shape along `axis`. */
  const beyond = (poly: BNGPolygon, axis: BNGPoint, depth: number): BNGPolygon => {
    const far = [...poly].sort((a, b) => geo.dot(b, axis) - geo.dot(a, axis)).slice(0, 2);
    return [far[0], far[1], geo.add(far[1], geo.scale(axis, depth)), geo.add(far[0], geo.scale(axis, depth))];
  };
  const roadPieces = lines.map((l) => segments(l));
  const toRoad = (poly: BNGPolygon, i: number, below: number) => {
    const c = mean(poly);
    const r = Math.max(...poly.map((q) => dist(q, c)));
    if (toLine(c, lines[i]) - r > below) return Infinity;
    return Math.min(...roadPieces[i].map((s) => (geo.convexPolygonsOverlap(poly, s) ? 0 : geo.minDistanceBetweenPolygons(poly, s))));
  };

  const corridors = lines.map(corridor);

  results.push(checkOpenSpace(output, boundary, ctx.openShare, ctx.nothingHere));
  const greens = output.layout.greensBng ?? [];

  let site: string | null = null;
  let overlap: string | null = null;
  let front: string | null = null;
  let pavement: string | null = null;
  let home: string | null = null;
  let zones: string | null = null;
  let facing: string | null = null;
  const allowed = new Map(ctx.types.map((t) => [t.type, t.giaM2]));
  // Pulled in by a tenth of a millimetre: a garden fence right on the boundary can read as over it through rounding alone.
  const nudgedIn = (shape: BNGPolygon): BNGPolygon => {
    const c = mean(shape);
    return shape.map((q) => geo.add(q, geo.scale(geo.sub(c, q), 1e-4 / dist(q, c))));
  };
  plots.forEach((p, i) => {
    const out = back(p);
    const forward = geo.scale(out, -1);
    if (!geo.convexPolygonFullyInside(nudgedIn(p.plotBng), boundary)) site = `${p.id} leaves the site.`;
    if (!geo.convexPolygonFullyInside(nudgedIn(p.footprintBng), ctx.buildable) || (p.garageBng && !geo.convexPolygonFullyInside(nudgedIn(p.garageBng), ctx.buildable))) site = `${p.id}'s house is too close to the edge of the site.`;
    // Facing a road outside: its whole front lies along a stretch known to have one, or else the side the entrance is on.
    const frontEdge = [...p.plotBng].sort((a, b) => geo.dot(b, forward) - geo.dot(a, forward)).slice(0, 2);
    const facesOutside = inputs.faceExistingRoad !== false && (inputs.roadsOutside ?? accessAt(entrance)).some(([a, b]) => frontEdge.every((q) => geo.distancePointToSegment(q, a, b) < 0.01));
    const strip = beyond(p.plotBng, forward, rules.PAVEMENT_WIDTH_M);
    if (!facesOutside && !geo.convexPolygonFullyInside(strip, boundary)) pavement = `The pavement outside ${p.id} leaves the site.`;
    let fronts = facesOutside;
    lines.forEach((_, r) => {
      const d = toRoad(p.plotBng, r, FRONT + rules.PAVEMENT_WIDTH_M);
      if (d < FRONT && corridors[r].some((s) => geo.convexPolygonsOverlap(p.plotBng, s))) overlap = `${p.id} is on road ${r + 1} or its pavement.`;
      // "Fronts" = looking straight out of the middle of the plot, this road's edge is right there.
      const door = mean(beyond(p.plotBng, forward, 0));
      const reach = segments([door, geo.add(door, geo.scale(forward, FRONT + 1 + 0.3))])[0];
      if (d < FRONT + 1.02 && roadPieces[r].some((s) => geo.convexPolygonsOverlap(reach, s) || geo.minDistanceBetweenPolygons(reach, s) < 0.02)) fronts = true;
    });
    const doorstep = mean(beyond(p.plotBng, forward, 0));
    // Or looks back down a road from its end, across a pavement.
    if (lines.some((l) => {
      const [from, end] = segments(l)[l.length - 2];
      const along = geo.normalize(geo.sub(end, from));
      const off = geo.sub(doorstep, end);
      return geo.dot(along, forward) < -0.999 && Math.abs(geo.dot(off, along) - rules.PAVEMENT_WIDTH_M) < 0.02 && Math.abs(off[0] * along[1] - off[1] * along[0]) < HALF;
    })) fronts = true;
    // Or a turning bay, straight ahead across its pavement.
    if (heads.some((h) => geo.minDistanceBetweenPolygons(h, [doorstep, geo.add(doorstep, geo.scale(forward, rules.PAVEMENT_WIDTH_M))]) < 0.02)) fronts = true;
    if (!fronts) front = `${p.id} doesn't front a road.`;
    for (const h of heads) {
      if (nearer(p.plotBng, h, rules.PAVEMENT_WIDTH_M - 0.01)) overlap = `${p.id} is on a turning bay or its pavement.`;
      if (!facesOutside && geo.convexPolygonsOverlap(strip, h)) pavement = `The pavement outside ${p.id} is on a turning bay.`;
    }
    if (ctx.nothingHere.some((z) => geo.convexPolygonsOverlap(p.plotBng, z) || (!facesOutside && geo.convexPolygonsOverlap(strip, z)))) zones = `${p.id} is on "Nothing here" land.`;
    if (ctx.noHomes.some((z) => geo.convexPolygonsOverlap(p.footprintBng, z))) zones = `${p.id}'s house is in a keep-clear zone.`;
    if (p.garageBng && ctx.noHomes.some((z) => geo.convexPolygonsOverlap(p.garageBng!, z))) zones = `${p.id}'s garage is in a keep-clear zone.`;

    const gia = allowed.get(p.houseType);
    if (gia === undefined) home = `${p.id} is a type the mix didn't ask for.`;
    else if (rules.internalAreaM2(p.houseType, geo.area(p.footprintBng)) < gia - 0.01 && geo.area(p.footprintBng) > 0) home = `${p.id} is too small.`;
    const [g0, g1] = spread(p.gardenBng!, out);
    const [h0, h1] = spread(p.footprintBng, out);
    const [p0, p1] = spread(p.plotBng, out);
    if (g1 - g0 < garden - 1e-3 || Math.abs(g0 - h1) > 1e-3 || Math.abs(p1 - g1) > 1e-3 || h0 - p0 < rules.PARKING_SPACE_DEPTH_M - 1e-3) home = `${p.id}'s garden or drive is too short.`;
    const across: BNGPoint = [-out[1], out[0]];
    const [w0, w1] = spread(p.plotBng, across);
    const ratio = inputs.parkingRatioPerUnit ?? rules.PARKING_SPACES_PER_UNIT;
    if (w1 - w0 < ratio * rules.PARKING_SPACE_WIDTH_M - 1e-3) home = `${p.id} is too narrow for its parking.`;
    if (parkingSpacesBng.filter((s) => geo.pointInPolygon(s, p.plotBng)).length !== Math.max(1, Math.round(ratio))) home = `${p.id} has the wrong number of parking spaces.`;

    // Garages: on every home that stands alone when asked for, on nothing else.
    const wantsGarage = inputs.garages === true && rules.MAX_BLOCK_UNITS[p.houseType] === 1;
    if (wantsGarage !== (p.garageBng !== undefined)) home = `${p.id} ${wantsGarage ? "has no garage" : "has a garage nobody asked for"}.`;
    if (p.garageBng) {
      const g = p.garageBng;
      const [gx0, gx1] = spread(g, across);
      const [gy0, gy1] = spread(g, out);
      const [hx0, hx1] = spread(p.footprintBng, across);
      const beside = gx0 >= hx1 - 1e-3 || gx1 <= hx0 + 1e-3;
      if (gx1 - gx0 < garageWidthM(inputs) - 1e-3 || gy1 - gy0 < 6.4 - 1e-3) home = `${p.id}'s garage is too small for a car.`;
      if (!beside || gx0 < w0 - 1e-3 || gx1 > w1 + 1e-3 || gy1 > g0 + 1e-3) home = `${p.id}'s garage is on its house, its garden or next door.`;
      if (gy0 - p0 < rules.PARKING_SPACE_DEPTH_M - 1e-3) home = `${p.id} has no room for a car in front of its garage.`;
    }

    const view = beyond(p.footprintBng, out, b2b - 0.01);
    plots.forEach((q, j) => {
      if (i === j || dist(p.plotBng[0], q.plotBng[0]) > 90) return;
      if (geo.dot(back(q), out) < -0.5 && geo.convexPolygonsOverlap(view, q.footprintBng)) facing = `${p.id} and ${q.id} back onto each other closer than ${b2b}m.`;
      if (j > i && nearer(p.plotBng, q.plotBng, p.blockId === q.blockId ? 0 : sideGap - 0.01)) overlap = `${p.id} and ${q.id} overlap or have no gap.`;
    });
  });
  report("inside-boundary", "Every plot on the site, every house clear of its edge", site);
  report("no-overlaps", "No home on another home, a road, a pavement or a turning bay", overlap);
  report("frontage", "Every home fronts a road, right behind its pavement", front);
  report("pavement", "Full-width pavement outside every home", pavement);
  report("homes", "Every home: right type, size, garden, drive and parking", home);
  report("restrictions", "Keep-clear zones respected", zones);
  report("back-to-back", `${b2b}m between houses that back onto each other`, facing);

  let blocks: string | null = null;
  const groups = new Map<string, PlacedPlot[]>();
  for (const p of plots) groups.set(p.blockId, [...(groups.get(p.blockId) ?? []), p]);
  for (const [id, g] of groups) {
    if (g.some((p) => p.houseType !== g[0].houseType) || g.length > rules.MAX_BLOCK_UNITS[g[0].houseType] || g.length !== g[0].blockSize) blocks = `Block ${id} is too long or mixed.`;
    const sorted = [...g].sort((a, b) => a.blockPosition - b.blockPosition);
    for (let i = 1; i < sorted.length; i++) if (geo.minDistanceBetweenPolygons(sorted[i - 1].footprintBng, sorted[i].footprintBng) > 1e-3) blocks = `Block ${id} has a gap in it.`;
  }
  report("blocks", "Attached homes share walls, within the block limit", blocks);

  // Bungalows are together: each beside, across the street from or backing onto another.
  // One alone among two-storey homes is overlooked on every side.
  const low = plots.filter((p) => isLow(p.houseType));
  const lone = low.length > 1 && low.length < plots.length ? low.find((p) => !low.some((q) => q !== p && nearer(p.plotBng, q.plotBng, 12))) : undefined;
  report("bungalows-together", "Bungalows together, not lost among taller homes", lone ? `${lone.id} is a bungalow with no other near it.` : null);

  // 5. Nowhere left where a home still due under the mix, with a quarter of a metre to spare each
  // side, would fit anywhere along half a metre of road. (The engine tries
  // every half metre, and on a bend each step also turns the home a little.)
  let wasted: string | null = null;
  const SPARE = 0.25;
  const wouldFit = ({ p, dir, along }: Walk, lengthM: number, s: 1 | -1, type: HouseTypeId, giaM2: number): boolean => {
    const out: BNGPoint = [-dir[1] * s, dir[0] * s];
    const f = rules.footprintM(type, giaM2);
    const half = Math.max(f.widthM + (inputs.garages && rules.MAX_BLOCK_UNITS[type] === 1 ? garageWidthM(inputs) : 0), (inputs.parkingRatioPerUnit ?? rules.PARKING_SPACES_PER_UNIT) * rules.PARKING_SPACE_WIDTH_M) / 2 + SPARE;
    if (along < half || lengthM - along < half) return false;
    const at = (x: number, y: number): BNGPoint => geo.add(p, geo.add(geo.scale(dir, x), geo.scale(out, y)));
    const rect = (y0: number, y1: number) => [at(-half, y0), at(half, y0), at(half, y1), at(-half, y1)];
    const houseFront = FRONT + rules.PARKING_SPACE_DEPTH_M;
    const back1 = houseFront + f.depthM + garden + SPARE;
    const plot = rect(FRONT, back1);
    const withPavement = rect(HALF, back1);
    if (!geo.convexPolygonFullyInside(withPavement, boundary) || heads.some((h) => geo.convexPolygonsOverlap(withPavement, h) || nearer(plot, h, rules.PAVEMENT_WIDTH_M))) return false;
    if (ctx.nothingHere.some((z) => geo.convexPolygonsOverlap(withPavement, z))) return false;
    const house = rect(houseFront - SPARE, houseFront + f.depthM + SPARE);
    if (!geo.convexPolygonFullyInside(house, ctx.buildable)) return false;
    if (ctx.noHomes.some((z) => geo.convexPolygonsOverlap(house, z))) return false;
    if (greens.some((g) => geo.convexPolygonsOverlap(plot, g))) return false;
    if (plots.some((q) => nearer(plot, q.plotBng, sideGap))) return false;
    // A bungalow only goes beside another one, so a gap among taller homes isn't one it could have had.
    if (isLow(type) && plots.some((q) => !isLow(q.houseType)) && !plots.some((q) => isLow(q.houseType) && nearer(plot, q.plotBng, 11))) return false;
    // Its front must sit flat enough to its own road, and clear of every road.
    if (lines.some((_, r) => toRoad(plot, r, FRONT) < FRONT - 0.25)) return false;
    const view = beyond(house, out, b2b);
    return !plots.some(
      (q) => geo.dot(back(q), out) < -0.4 && (geo.convexPolygonsOverlap(view, q.footprintBng) || geo.convexPolygonsOverlap(beyond(q.footprintBng, back(q), b2b), house))
    );
  };
  if (inputs.quality !== "draft") {
    walks.forEach((w, r) => {
      for (const s of [1, -1] as const) {
        for (const { type, giaM2 } of ctx.types.filter((t) => ctx.due.includes(t.type))) {
          let fromM: number | null = null;
          for (const step of wasted ? [] : w) {
            if (!wouldFit(step, lengths[r], s, type, giaM2)) fromM = null;
            else if (step.along - (fromM ??= step.along) >= 0.5) wasted = `A ${type} would fit ${step.along.toFixed(0)}m along road ${r + 1}.`;
          }
        }
      }
    });
  }
  report("no-wasted-gaps", "No room left along a road for another home", wasted);
  return results;
}
