// Fits a layout to the real ground: a level for every road, every floor and
// every garden, then the walls and the earth moving that takes. It moves
// nothing on the plan.
//
// Roads come first, because homes have to be reached from them. A road
// follows the ground as closely as its steepest slope allows. Each home then
// sits as near the ground as a drive can climb, its garden runs back towards
// the ground behind, and whatever difference is left at an edge is a wall.

import * as geo from "./geometry";
import * as rules from "./rules";
import { distanceToPath, nearestOnPath, pathAt, pathLength } from "./roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult } from "./types";

/**
 * Steepest a new road may be: 8%, about 1 in 12. Councils differ. Essex
 * works to about 8%, Nottinghamshire to 1 in 20 and 1 in 12 for up to five
 * homes, Herefordshire to 1 in 20 and up to 1 in 10. Ours to change once a
 * council's own figure is in its pack.
 */
export const STEEPEST_ROAD = 0.08;
/** What every council is happy with, and what somebody in a wheelchair can manage: 1 in 20. */
export const EASY_ROAD = 0.05;
/** Near level where a road meets the one outside, so cars don't slide out in ice. */
const MOUTH_M = 10;
/** Steepest drive, and steepest garden anybody would call usable: 1 in 12. */
export const STEEPEST_DRIVE = 1 / 12;
const STEEPEST_GARDEN = 1 / 12;
/** Floors stand this far above the ground outside, to keep damp and rain out. */
export const FLOOR_ABOVE_M = 0.15;
/** Level ground kept behind the house before the garden slopes. */
const PATIO_M = 2;
/** A smaller step than this is a kerb or a gravel board, not a wall. */
export const LEAST_WALL_M = 0.3;
/** Where the land beside is open, a grass bank at this slope does instead of a wall. */
const BANK = 1 / 3;
/** Wider than this, the earth in a bank costs more than a wall: at our rates, half the width x £45 a m³ against £320 a m². */
const MOST_BANK_M = 14;
/** How far from its edge a bank is looked for. Round a corner on falling land it goes on past its foot, getting steeper. */
const bankEnds = (footM: number) => footM * 1.7 + 1;

const STATION_M = 2;
const FRONT = rules.ROAD_WIDTH_M / 2 + rules.PAVEMENT_WIDTH_M;

export type Heights = (p: BNGPoint) => number;

export interface Station {
  p: BNGPoint;
  /** Metres along its road. */
  at: number;
  /** Real ground here, and the road's own level. */
  ground: number;
  z: number;
}
export interface RoadLevels {
  stations: Station[];
  /** Steepest part, as a share: 0.05 is 1 in 20. */
  steepest: number;
}
export interface HomeLevels {
  id: string;
  /** The pavement at the end of the drive. */
  street: number;
  /** Ground outside the house once it's built, and the floor inside. */
  pad: number;
  floor: number;
  /** The bottom of the garden. */
  rear: number;
}
export interface Wall {
  a: BNGPoint;
  b: BNGPoint;
  /** Tallest and average height, m. */
  tallestM: number;
  heightM: number;
}
export interface Levels {
  roads: RoadLevels[];
  homes: HomeLevels[];
  walls: Wall[];
  /** Face of retaining wall you'd see, m². */
  wallM2: number;
  /** Earth dug out, and earth put in, m³. */
  cutM3: number;
  fillM3: number;
  /** Steepest road, as a share. 0 with no roads. */
  steepest: number;
  /** The finished ground anywhere on or near the site. */
  surface: Heights;
}

// ---------------------------------------------------------------- roads

/** Levels for a set of roads that join up, each starting on the edge of the site or on an earlier one. One that runs into another meets it at the same level. */
export function roadLevels(paths: BNGPoint[][], ground: Heights, stationM = STATION_M): RoadLevels[] {
  const lengths = paths.map(pathLength);
  // Which road each one leaves, and where.
  const joins = paths.map((path, i) => {
    for (let j = 0; j < i; j++) {
      const n = nearestOnPath(paths[j], path[0]);
      if (n.distanceM < 0.3) return { road: j, at: n.at * lengths[j] };
    }
    return null;
  });
  // And which it runs into at its far end, unless that road starts there.
  const ends = paths.map((path, i) => {
    for (let j = 0; j < paths.length; j++) {
      if (j === i || (joins[j]?.road === i && joins[j]!.at > lengths[i] - 0.3)) continue;
      const n = nearestOnPath(paths[j], path[path.length - 1]);
      if (n.distanceM < 0.3) return { road: j, at: n.at > 0.9999 ? lengths[j] : n.at * lengths[j] };
    }
    return null;
  });
  const loops = ends.some((e) => e !== null);
  // Stations at even steps, and one exactly at every junction, so roads meet at the same level.
  const ats = lengths.map((long, i) => {
    const n = Math.max(1, Math.ceil(long / stationM));
    const even = Array.from({ length: n + 1 }, (_, k) => (k / n) * long);
    // Two roads that meet this one at the same place share a station.
    const met = [...joins, ...ends].flatMap((j) => (j?.road === i ? [j.at] : [])).filter((m, k, all) => all.findIndex((o) => Math.abs(o - m) < 0.05) === k);
    return [...even.filter((at, k) => k === 0 || !met.some((m) => Math.abs(m - at) < 0.3)), ...met.filter((m) => m > 0)].sort((a, b) => a - b);
  });
  const raw = ats.map((list, i) =>
    list.map((at) => {
      const { point, dir } = pathAt(paths[i], at);
      const across: BNGPoint = [-dir[1] * 2.5, dir[0] * 2.5];
      return { point, z: (ground(point) + ground(geo.add(point, across)) + ground(geo.sub(point, across))) / 3 };
    })
  );
  // A road doesn't copy every bump: it follows the ground averaged over the 16m round each place.
  const smooth = raw.map((list, i) => {
    let from = 0;
    let to = 0;
    let sum = 0;
    return list.map((_, k) => {
      const at = ats[i][k];
      while (to < list.length && ats[i][to] <= at + 8) sum += list[to++].z;
      while (ats[i][from] < at - 8) sum -= list[from++].z;
      return sum / (to - from);
    });
  });
  // The start of the road is wherever the real one outside is.
  joins.forEach((j, i) => {
    if (!j) smooth[i][0] = raw[i][0].z;
  });

  const spot = (j: { road: number; at: number } | null) => (j ? ats[j.road].reduce((best, at, k, all) => (Math.abs(at - j.at) < Math.abs(all[best] - j.at) ? k : best), 0) : -1);
  const [starts, finishes] = [joins.map(spot), ends.map(spot)];
  /** Lets every place pull down those it's joined to, until none is more than `slope` a metre above another. Roads that branch need one go. A way round needs a few. */
  const settle = (lower: (i: number, k: number, v: number) => void, now: (i: number, k: number) => number, slope: number) => {
    for (let go = 0; go < (loops ? 3 + paths.length : 1); go++) {
      let before = 0;
      if (loops) for (let i = 0; i < paths.length; i++) for (let k = 0; k < ats[i].length; k++) before += now(i, k);
      const meetEnds = () => ends.forEach((e, i) => {
        if (!e) return;
        lower(e.road, finishes[i], now(i, ats[i].length - 1));
        lower(i, ats[i].length - 1, now(e.road, finishes[i]));
      });
      if (loops) meetEnds();
      for (let i = paths.length - 1; i >= 0; i--) {
        for (let k = ats[i].length - 2; k >= 0; k--) lower(i, k, now(i, k + 1) + slope * (ats[i][k + 1] - ats[i][k]));
        const j = joins[i];
        if (j) lower(j.road, starts[i], now(i, 0));
      }
      for (let i = 0; i < paths.length; i++) {
        const j = joins[i];
        if (j) lower(i, 0, now(j.road, starts[i]));
        for (let k = 1; k < ats[i].length; k++) lower(i, k, now(i, k - 1) + slope * (ats[i][k] - ats[i][k - 1]));
      }
      if (!loops) break;
      meetEnds();
      let after = 0;
      for (let i = 0; i < paths.length; i++) for (let k = 0; k < ats[i].length; k++) after += now(i, k);
      if (before - after < 1e-6) break;
    }
  };

  // The highest and lowest lines that never break the steepest slope and
  // still touch the ground somewhere. Halfway between is as close to the
  // ground as any legal road can stay.
  const reach = (sign: 1 | -1) => {
    const line = smooth.map((l) => l.map((z) => z * sign));
    const lower = (i: number, k: number, v: number) => {
      if (v < line[i][k]) line[i][k] = v;
    };
    settle(lower, (i, k) => line[i][k], STEEPEST_ROAD);
    return line.map((l) => l.map((z) => z * sign));
  };
  const under = reach(1);
  const over = reach(-1);
  // How far each place is from each way in, along the roads, and so how far its level can have moved from the road outside.
  const mouths = joins.flatMap((j, i) => (j ? [] : [i])).map((mouth) => {
    const away = ats.map((list, i) => list.map((_, k) => (i === mouth && k === 0 ? 0 : Infinity)));
    settle((i, k, m) => {
      if (m < away[i][k]) away[i][k] = m;
    }, (i, k) => away[i][k], 1);
    return { z: raw[mouth][0].z, away };
  });
  const out: RoadLevels[] = [];
  for (let i = 0; i < paths.length; i++) {
    const stations = ats[i].map((at, k): Station => {
      let [least, most] = [-Infinity, Infinity];
      for (const { z, away } of mouths) {
        const m = away[i][k];
        if (m === Infinity) continue;
        const slack = Math.min(m, MOUTH_M) * EASY_ROAD + Math.max(0, m - MOUTH_M) * STEEPEST_ROAD;
        [least, most] = [Math.max(least, z - slack), Math.min(most, z + slack)];
      }
      // Two ways in too far apart in height for the road between them: split the difference, and it shows as too steep.
      const z = least > most ? (least + most) / 2 : Math.min(most, Math.max(least, (under[i][k] + over[i][k]) / 2));
      return { p: raw[i][k].point, at, ground: raw[i][k].z, z };
    });
    let steepest = 0;
    for (let k = 1; k < stations.length; k++) steepest = Math.max(steepest, Math.abs(stations[k].z - stations[k - 1].z) / (stations[k].at - stations[k - 1].at));
    out.push({ stations, steepest });
  }
  return out;
}

const levelAt = ({ stations }: RoadLevels, at: number) => {
  let lo = 0;
  let hi = stations.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (stations[mid].at <= at) lo = mid;
    else hi = mid;
  }
  const [a, b] = [stations[lo], stations[hi]];
  return a.z + (b.z - a.z) * Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
};

/** The nearest road to a place, how far off its middle is, and its level there. */
function roadBy(p: BNGPoint, paths: BNGPoint[][], lengths: number[], levels: RoadLevels[]): { distanceM: number; z: number } | null {
  let best: { distanceM: number; road: number; at: number } | null = null;
  paths.forEach((path, road) => {
    if (best && distanceToPath(path, p) >= best.distanceM) return;
    const n = nearestOnPath(path, p);
    best = { distanceM: n.distanceM, road, at: n.at * lengths[road] };
  });
  const found = best as { distanceM: number; road: number; at: number } | null;
  return found && { distanceM: found.distanceM, z: levelAt(levels[found.road], found.at) };
}

// ---------------------------------------------------------------- homes

interface Shape {
  plot: BNGPolygon;
  footprint: BNGPolygon;
}
/** Where a plot's parts begin, measured straight back from the pavement. */
interface Frame {
  a: BNGPoint;
  across: BNGPoint;
  back: BNGPoint;
  wideM: number;
  deepM: number;
  houseFrom: number;
  houseTo: number;
}
function frameOf({ plot, footprint }: Shape): Frame {
  const [a, b, , d] = plot;
  const wideM = geo.length(geo.sub(b, a));
  const deepM = geo.length(geo.sub(d, a));
  const back = geo.scale(geo.sub(d, a), 1 / deepM);
  const depths = footprint.map((p) => geo.dot(geo.sub(p, a), back));
  return { a, across: geo.scale(geo.sub(b, a), 1 / wideM), back, wideM, deepM, houseFrom: Math.min(...depths), houseTo: Math.max(...depths) };
}
const inPlot = (f: Frame, u: number, t: number): BNGPoint => [f.a[0] + f.across[0] * u + f.back[0] * t, f.a[1] + f.across[1] * u + f.back[1] * t];

/** A home this much further back than the pavement isn't on this street. */
const SET_BACK_M = 1.5;
/** Level of the street a home fronts: a new road, a turning bay at the end of one, or the road that's already there. */
function streetAt(front: BNGPoint, paths: BNGPoint[][], lengths: number[], levels: RoadLevels[], heads: BNGPolygon[], ground: Heights): number {
  const road = roadBy(front, paths, lengths, levels);
  if (road && road.distanceM <= FRONT + SET_BACK_M) return road.z;
  const circle = heads.find((h) => h.some((a, i) => geo.distancePointToSegment(front, a, h[(i + 1) % h.length]) <= rules.PAVEMENT_WIDTH_M + SET_BACK_M));
  return (circle && roadBy(geo.scale(geo.add(circle[0], circle[2]), 0.5), paths, lengths, levels)?.z) ?? ground(front);
}

function homeLevels(f: Frame, ground: Heights, street: number): Omit<HomeLevels, "id"> {
  let under = 0;
  for (const u of [0.2, 0.5, 0.8]) for (const t of [0.1, 0.5, 0.9]) under += ground(inPlot(f, u * f.wideM, f.houseFrom + t * (f.houseTo - f.houseFrom))) / 9;
  const climb = f.houseFrom * STEEPEST_DRIVE;
  const pad = Math.min(street + climb, Math.max(street - climb, under));
  const behind = [0.15, 0.5, 0.85].reduce((sum, u) => sum + ground(inPlot(f, u * f.wideM, f.deepM)) / 3, 0);
  const slope = Math.max(0, f.deepM - f.houseTo - PATIO_M) * STEEPEST_GARDEN;
  return { street, pad, floor: pad + FLOOR_ABOVE_M, rear: Math.min(pad + slope, Math.max(pad - slope, behind)) };
}

/** The finished ground at a depth into a plot. */
function plotSurface(f: Frame, l: Omit<HomeLevels, "id">, t: number): number {
  if (t <= f.houseFrom) return l.street + (l.pad - l.street) * Math.max(0, t / f.houseFrom);
  const patio = f.houseTo + PATIO_M;
  if (t <= patio) return l.pad;
  return l.pad + (l.rear - l.pad) * Math.min(1, (t - patio) / (f.deepM - patio));
}

// ---------------------------------------------------------------- everything

/** An edge with open land beside it: its ends, its level at each, and whether it stands above that land or below. */
interface Bank {
  a: BNGPoint;
  b: BNGPoint;
  za: number;
  zb: number;
  up: boolean;
  /** How far out it meets the ground, straight out from the edge. */
  footM: number;
}

export function levelsOf(layout: Pick<LayoutResult, "plots" | "roads" | "turningHeadsBng">, site: BNGPolygon, ground: Heights): Levels {
  const paths = layout.roads.map((r) => r.centerlineBng);
  const lengths = paths.map(pathLength);
  const roads = roadLevels(paths, ground);
  const heads = layout.turningHeadsBng ?? [];
  const frames = layout.plots.map((p) => frameOf({ plot: p.plotBng, footprint: p.footprintBng }));
  const homes = frames.map((f, i): HomeLevels => {
    const front = inPlot(f, f.wideM / 2, 0);
    return { id: layout.plots[i].id, ...homeLevels(f, ground, streetAt(front, paths, lengths, roads, heads, ground)) };
  });

  // Plots by 20m squares, to find the one at a place without asking them all.
  const squares = new Map<string, number[]>();
  const square = (p: BNGPoint) => `${Math.floor(p[0] / 20)},${Math.floor(p[1] / 20)}`;
  layout.plots.forEach(({ plotBng }, i) => {
    const xs = plotBng.map((p) => Math.floor(p[0] / 20));
    const ys = plotBng.map((p) => Math.floor(p[1] / 20));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) (squares.get(`${x},${y}`) ?? squares.set(`${x},${y}`, []).get(`${x},${y}`)!).push(i);
  });
  /** The roads near enough to a square to matter there, worked out the first time it's asked about. */
  const roadsNear = new Map<string, { paths: BNGPoint[][]; lengths: number[]; levels: RoadLevels[] }>();
  const nearestRoad = (p: BNGPoint) => {
    const key = square(p);
    let near = roadsNear.get(key);
    if (!near) {
      const middle: BNGPoint = [Math.floor(p[0] / 20) * 20 + 10, Math.floor(p[1] / 20) * 20 + 10];
      const which = paths.map((_, i) => i).filter((i) => distanceToPath(paths[i], middle) < 15 + 2 * rules.TURNING_BAY_M);
      near = { paths: which.map((i) => paths[i]), lengths: which.map((i) => lengths[i]), levels: which.map((i) => roads[i]) };
      roadsNear.set(key, near);
    }
    return near.paths.length > 0 ? roadBy(p, near.paths, near.lengths, near.levels) : null;
  };
  /** What's built at a place: a plot, a road, or nothing. */
  const builtAt = (p: BNGPoint): { z: number; plot: number } | null => {
    for (const i of squares.get(square(p)) ?? []) {
      const f = frames[i];
      const v = geo.sub(p, f.a);
      const [u, t] = [geo.dot(v, f.across), geo.dot(v, f.back)];
      if (u >= 0 && t >= 0 && u <= f.wideM && t <= f.deepM) return { z: plotSurface(f, homes[i], t), plot: i };
    }
    const road = nearestRoad(p);
    if (road && (road.distanceM <= FRONT || heads.some((h) => geo.pointInPolygon(p, h)))) return { z: road.z, plot: -1 };
    return null;
  };
  /**
   * Where open land is shaped to meet the edge of something built: the ground
   * can't be more than a bank below or above it. Kept by 20m squares, in every
   * square a bank could reach.
   */
  const banks = new Map<string, Bank[]>();
  const shapedTo = (p: BNGPoint, was: number, near: Bank[]) => {
    let least = -Infinity;
    let most = Infinity;
    for (const k of near) {
      const vx = k.b[0] - k.a[0];
      const vy = k.b[1] - k.a[1];
      const px = p[0] - k.a[0];
      const py = p[1] - k.a[1];
      const t = Math.min(1, Math.max(0, (px * vx + py * vy) / (vx * vx + vy * vy)));
      const off = (px - vx * t) ** 2 + (py - vy * t) ** 2;
      if (off >= bankEnds(k.footM) ** 2) continue;
      const d = Math.sqrt(off);
      const z = k.za + (k.zb - k.za) * t;
      const by = d * BANK + Math.max(0, d - k.footM) / 2;
      if (k.up) least = Math.max(least, z - by);
      else most = Math.min(most, z + by);
    }
    const z = Math.min(most, Math.max(least, was));
    if (Math.abs(z - was) < 0.005) return was;
    // Nothing next door is touched: round a corner by the red line the bank gets steeper instead.
    const room = site.reduce((m, a, i) => Math.min(m, geo.distancePointToSegment(p, a, site[(i + 1) % site.length])), Infinity);
    return Math.min(was + room, Math.max(was - room, z));
  };
  const surface: Heights = (p) => {
    const built = builtAt(p);
    if (built) return built.z;
    const near = banks.get(square(p));
    return near && geo.pointInPolygon(p, site) ? shapedTo(p, ground(p), near) : ground(p);
  };

  // --- Earth: every bit of plot and road, new level against old.
  let cutM3 = 0;
  let fillM3 = 0;
  const move = (z: number, was: number, m2: number) => {
    if (z < was) cutM3 += (was - z) * m2;
    else fillM3 += (z - was) * m2;
  };
  frames.forEach((f, i) => {
    const [n, m] = [Math.max(2, Math.round(f.wideM / 2)), Math.max(4, Math.round(f.deepM / 2))];
    for (let j = 0; j < m; j++) {
      const t = ((j + 0.5) / m) * f.deepM;
      const z = plotSurface(f, homes[i], t);
      for (let k = 0; k < n; k++) move(z, ground(inPlot(f, ((k + 0.5) / n) * f.wideM, t)), (f.wideM * f.deepM) / (n * m));
    }
  });
  const joined = paths.map((path, i) => paths.some((other, j) => j < i && nearestOnPath(other, path[0]).distanceM < 0.3));
  roads.forEach(({ stations }, i) => {
    for (let k = 1; k < stations.length; k++) {
      const [a, b] = [stations[k - 1], stations[k]];
      // The first few metres of a side road are the road it leaves.
      if (joined[i] && b.at <= FRONT) continue;
      const long = b.at - a.at;
      const dir = geo.scale(geo.sub(b.p, a.p), 1 / Math.max(1e-6, geo.length(geo.sub(b.p, a.p))));
      const mid = geo.scale(geo.add(a.p, b.p), 0.5);
      for (const o of [-0.8, -0.4, 0, 0.4, 0.8]) move((a.z + b.z) / 2, ground([mid[0] - dir[1] * o * FRONT, mid[1] + dir[0] * o * FRONT]), (long * 2 * FRONT) / 5);
    }
  });
  for (const h of heads) {
    const c = geo.scale(geo.add(h[0], h[2]), 0.5);
    for (const [u, v] of [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]]) {
      const p = geo.add(c, geo.add(geo.scale(geo.sub(h[1], h[0]), u), geo.scale(geo.sub(h[3], h[0]), v)));
      const road = roadBy(p, paths, lengths, roads);
      if (road && road.distanceM > FRONT) move(road.z, ground(p), geo.area(h) / 4);
    }
  }

  // --- Walls: along every edge of a plot or road, the step to what's beside it.
  const walls: Wall[] = [];
  let wallM2 = 0;
  /** A road's pavement can reach over the red line where the two run close. The wall can't: it goes on the line. */
  const onLand = (p: BNGPoint): BNGPoint => {
    if (geo.pointInPolygon(p, site)) return p;
    const spots = site.map((a, i) => {
      const ab = geo.sub(site[(i + 1) % site.length], a);
      return geo.add(a, geo.scale(ab, Math.max(0, Math.min(1, geo.dot(geo.sub(p, a), ab) / (geo.dot(ab, ab) || 1)))));
    });
    return spots.reduce((x, y) => (geo.length(geo.sub(y, p)) < geo.length(geo.sub(x, p)) ? y : x));
  };
  /** How far out a bank from a level meets the ground. Null if the red line or the next thing built comes first. */
  const footOf = (on: BNGPoint, out: BNGPoint, z: number, up: boolean): number | null => {
    for (let d = 0.5; d <= MOST_BANK_M; d += 0.5) {
      const p = geo.add(on, geo.scale(out, d));
      if (!geo.pointInPolygon(p, site) || builtAt(p)) return null;
      if (up ? z - d * BANK <= ground(p) : z + d * BANK >= ground(p)) return d;
    }
    return null;
  };
  const boxOf = ({ a, b, footM }: Bank) => [0, 1].flatMap((k) => [Math.min(a[k], b[k]) - bankEnds(footM), Math.max(a[k], b[k]) + bankEnds(footM)]);
  const addBank = (bank: Bank) => {
    const [w, e, s, n] = boxOf(bank).map((v) => Math.floor(v / 20));
    for (let x = w; x <= e; x++) for (let y = s; y <= n; y++) (banks.get(`${x},${y}`) ?? banks.set(`${x},${y}`, []).get(`${x},${y}`)!).push(bank);
  };
  /** `self` is the plot this edge belongs to, or -1 for a road. Points run along the edge; `out` points away from it. */
  const edge = (from: BNGPoint, to: BNGPoint, out: BNGPoint, inside: (share: number) => number, self: number) => {
    const long = geo.length(geo.sub(to, from));
    const n = Math.max(1, Math.round(long));
    const along = (q: number) => geo.add(from, geo.scale(geo.sub(to, from), q / n));
    let run: { from: number; heights: number[] } | null = null;
    /** The bank so far. It carries on for as long as the edge climbs or falls at the same rate. */
    let banked: { from: number; to: number; up: boolean; footM: number } | null = null;
    const endBank = () => {
      if (banked) addBank({ a: along(banked.from), b: along(banked.to), za: inside(banked.from / n), zb: inside(banked.to / n), up: banked.up, footM: banked.footM });
      banked = null;
    };
    const close = (k: number) => {
      if (run && run.heights.length > 0) {
        const heightM = run.heights.reduce((s, h) => s + h, 0) / run.heights.length;
        const [a, b] = [onLand(along(run.from)), onLand(along(k))];
        const longM = geo.length(geo.sub(b, a));
        // Round a bend that pokes over the line, several short pieces can come down to one spot on it.
        if (longM > 0.1) {
          walls.push({ a, b, heightM, tallestM: Math.max(...run.heights) });
          wallM2 += heightM * longM;
        }
      }
      run = null;
    };
    for (let k = 0; k < n; k++) {
      const share = (k + 0.5) / n;
      const on = geo.add(from, geo.scale(geo.sub(to, from), share));
      const beside = geo.add(on, geo.scale(out, 0.4));
      const built = builtAt(beside);
      const z = inside(share);
      const step = z - (built ? built.z : ground(beside));
      const tall = Math.abs(step);
      let wall = tall >= LEAST_WALL_M;
      // Two plots share one wall: it belongs to the higher. A drive meets its pavement level.
      if (wall && built) wall = built.plot === -1 ? self !== -1 && step > 0 : step > 0 && built.plot !== self;
      // Open land beside: a bank, where there's room for one.
      // A step too small for a wall is always smoothed off.
      const footM = built || tall < 0.02 || !geo.pointInPolygon(beside, site) ? null : wall ? footOf(on, out, z, step > 0) : Math.max(1, (tall / BANK) * 1.5);
      if (footM !== null) {
        wall = false;
        const up = step > 0;
        const straight = banked && Math.abs((inside(banked.from / n) + inside((k + 1) / n)) / 2 - inside((banked.from + k + 1) / 2 / n)) < 0.03;
        if (!banked || banked.up !== up || !straight) {
          endBank();
          banked = { from: k, to: k + 1, up, footM };
        } else {
          banked.to = k + 1;
          banked.footM = Math.max(banked.footM, footM);
        }
      } else endBank();
      if (wall) (run ??= { from: k, heights: [] }).heights.push(tall);
      else close(k);
    }
    close(n);
    endBank();
  };
  frames.forEach((f, i) => {
    const l = homes[i];
    const corner = (u: number, t: number) => inPlot(f, u, t);
    edge(corner(0, 0), corner(0, f.deepM), geo.scale(f.across, -1), (s) => plotSurface(f, l, s * f.deepM), i);
    edge(corner(f.wideM, 0), corner(f.wideM, f.deepM), f.across, (s) => plotSurface(f, l, s * f.deepM), i);
    edge(corner(0, f.deepM), corner(f.wideM, f.deepM), f.back, () => l.rear, i);
  });
  roads.forEach(({ stations }, i) => {
    for (const side of [1, -1]) {
      for (let k = 1; k < stations.length; k++) {
        const [a, b] = [stations[k - 1], stations[k]];
        const long = geo.length(geo.sub(b.p, a.p));
        if (long < 0.05 || (joined[i] && b.at <= FRONT + 1)) continue;
        const dir = geo.scale(geo.sub(b.p, a.p), 1 / long);
        const out: BNGPoint = [-dir[1] * side, dir[0] * side];
        // Only where nothing fronts it: a plot's own edges cover the rest.
        const mid = geo.add(geo.scale(geo.add(a.p, b.p), 0.5), geo.scale(out, FRONT + 0.4));
        if (builtAt(mid)) continue;
        edge(geo.add(a.p, geo.scale(out, FRONT)), geo.add(b.p, geo.scale(out, FRONT)), out, (s) => a.z + (b.z - a.z) * s, -1);
      }
    }
  });

  // Round the outside of a bend, and the end of a road that just stops.
  roads.forEach(({ stations }, i) => {
    const way = (a: BNGPoint, b: BNGPoint) => Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 1; k < stations.length; k++) {
      const { p, z, at } = stations[k];
      if (joined[i] && at <= FRONT + 1) continue;
      const ends = k === stations.length - 1;
      const came = way(stations[k - 1].p, p);
      let turn = ends ? Math.PI : way(p, stations[k + 1].p) - came;
      turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI) - (ends ? 0.01 : 0));
      if (Math.abs(turn) < 0.02) continue;
      // From square to the way it came, to square to the way it goes, on the outside.
      const from = came - (Math.sign(turn) * Math.PI) / 2;
      const steps = Math.ceil((Math.abs(turn) * FRONT) / 1.5);
      const round = (q: number): BNGPoint => [Math.cos(from + (turn * q) / steps), Math.sin(from + (turn * q) / steps)];
      for (let q = 0; q < steps; q++) edge(geo.add(p, geo.scale(round(q), FRONT)), geo.add(p, geo.scale(round(q + 1), FRONT)), round(q + 0.5), () => z, -1);
    }
  });
  for (const h of heads) {
    const middle = geo.scale(geo.add(h[0], h[2]), 0.5);
    h.forEach((a, k) => {
      const b = h[(k + 1) % h.length];
      const out = geo.normalize(geo.sub(geo.scale(geo.add(a, b), 0.5), middle));
      edge(a, b, out, (share) => roadBy(geo.add(a, geo.scale(geo.sub(b, a), share)), paths, lengths, roads)!.z, -1);
    });
  }

  // --- The earth in the banks: a metre square at a time, each once.
  for (const [key, near] of banks) {
    const [x0, y0] = key.split(",").map((v) => Number(v) * 20);
    const touched = new Uint8Array(400);
    for (const b of near) {
      const [w, e, s, n] = boxOf(b);
      for (let x = Math.max(0, Math.floor(w - x0)); x <= Math.min(19, e - x0); x++) for (let y = Math.max(0, Math.floor(s - y0)); y <= Math.min(19, n - y0); y++) touched[x * 20 + y] = 1;
    }
    touched.forEach((is, k) => {
      if (!is) return;
      const p: BNGPoint = [x0 + Math.floor(k / 20) + 0.5, y0 + (k % 20) + 0.5];
      const was = ground(p);
      const z = shapedTo(p, was, near);
      if (z !== was && !builtAt(p) && geo.pointInPolygon(p, site)) move(z, was, 1);
    });
  }

  return { roads, homes, walls: joinedUp(walls), wallM2, cutM3, fillM3, steepest: Math.max(0, ...roads.map((r) => r.steepest)), surface };
}

/** Walls that carry straight on from each other become one, so a plan isn't covered in crumbs. */
function joinedUp(walls: Wall[]): Wall[] {
  const out: Wall[] = [];
  for (const w of walls) {
    const last = out[out.length - 1];
    if (last && geo.length(geo.sub(last.b, w.a)) < 0.3 && geo.dot(geo.normalize(geo.sub(last.b, last.a)), geo.normalize(geo.sub(w.b, w.a))) > 0.98) {
      const [m, n] = [geo.length(geo.sub(last.b, last.a)), geo.length(geo.sub(w.b, w.a))];
      out[out.length - 1] = { a: last.a, b: w.b, tallestM: Math.max(last.tallestM, w.tallestM), heightM: (last.heightM * m + w.heightM * n) / (m + n) };
    } else out.push(w);
  }
  return out;
}

// ---------------------------------------------------------------- what it costs

export interface GroundRates {
  /** £ for each m² of retaining wall you'd see. */
  wallPerSqm: number;
  /** £ to dig a m³ and place it somewhere else on the site. */
  earthPerM3: number;
  /** £ to take a m³ away, or bring one in. */
  awayPerM3: number;
}
export const groundworksCost = ({ wallM2, cutM3, fillM3 }: Pick<Levels, "wallM2" | "cutM3" | "fillM3">, r: GroundRates) =>
  wallM2 * r.wallPerSqm + Math.min(cutM3, fillM3) * r.earthPerM3 + Math.abs(cutM3 - fillM3) * r.awayPerM3;

/**
 * Nearly the same sum, many times quicker, for ranking layouts in the
 * search. Walls are only looked for between neighbours on the same street
 * and at the bottom of gardens.
 */
export function roughGroundworks(paths: BNGPoint[][], homes: Shape[], heads: BNGPolygon[], ground: Heights, r: GroundRates): number {
  const lengths = paths.map(pathLength);
  const roads = roadLevels(paths, ground, 6);
  let [cutM3, fillM3, wallM2] = [0, 0, 0];
  const move = (dz: number, m2: number) => (dz < 0 ? (cutM3 -= dz * m2) : (fillM3 += dz * m2));
  for (const { stations } of roads) for (let k = 1; k < stations.length; k++) move((stations[k].z + stations[k - 1].z - stations[k].ground - stations[k - 1].ground) / 2, (stations[k].at - stations[k - 1].at) * 2 * FRONT);
  let last: { f: Frame; l: Omit<HomeLevels, "id"> } | null = null;
  for (const h of homes) {
    const f = frameOf(h);
    const front = inPlot(f, f.wideM / 2, 0);
    const l = homeLevels(f, ground, streetAt(front, paths, lengths, roads, heads, ground));
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const u of [0.25, 0.75]) move(plotSurface(f, l, t * f.deepM) - ground(inPlot(f, u * f.wideM, t * f.deepM)), (f.wideM * f.deepM) / 10);
    const behind = Math.abs(l.rear - ground(inPlot(f, f.wideM / 2, f.deepM + 0.5)));
    if (behind >= LEAST_WALL_M) wallM2 += behind * f.wideM;
    if (last && Math.min(geo.length(geo.sub(f.a, inPlot(last.f, last.f.wideM, 0))), geo.length(geo.sub(last.f.a, inPlot(f, f.wideM, 0)))) < 3) {
      const step = Math.abs(l.pad - last.l.pad);
      if (step >= LEAST_WALL_M) wallM2 += step * f.deepM;
    }
    last = { f, l };
  }
  return groundworksCost({ wallM2: wallM2 * UNSEEN_WALLS, cutM3, fillM3 }, r);
}
/** The full sum finds this many times more wall than the quick one, which misses the ends of rows and one garden standing above another. Measured on 24 layouts on four real sites. */
const UNSEEN_WALLS = 2.4;

/** Quicker still, from the roads alone, for the search's first guesses: what each metre of street would cost in steps and walls on ground like this. */
export function guessGroundworks(paths: BNGPoint[][], ground: Heights, r: GroundRates): number {
  let cost = 0;
  const [plotWideM, houseAtM, gardenEndM] = [8, 12, 25];
  for (const { stations } of roadLevels(paths, ground, 10)) {
    for (let k = 1; k < stations.length; k++) {
      const [a, b] = [stations[k - 1], stations[k]];
      const long = b.at - a.at;
      if (long < 0.5) continue;
      const mid = geo.scale(geo.add(a.p, b.p), 0.5);
      const dir = geo.scale(geo.sub(b.p, a.p), 1 / long);
      const z = (a.z + b.z) / 2;
      cost += Math.abs(z - (a.ground + b.ground) / 2) * 2 * FRONT * long * r.awayPerM3 * 0.5;
      const step = (Math.abs(b.z - a.z) / long) * plotWideM;
      for (const s of [1, -1]) {
        const at = (m: number) => ground([mid[0] - dir[1] * s * m, mid[1] + dir[0] * s * m]) - z;
        const house = Math.max(0, Math.abs(at(houseAtM)) - 5 * STEEPEST_DRIVE);
        const back = Math.max(0, Math.abs(at(gardenEndM)) - 5 * STEEPEST_DRIVE - 8 * STEEPEST_GARDEN);
        cost += long * (house * 12 * r.awayPerM3 * 0.5 + (back >= LEAST_WALL_M ? back * r.wallPerSqm : 0) + (step >= LEAST_WALL_M ? (step * (gardenEndM - FRONT) * r.wallPerSqm) / plotWideM : 0));
      }
    }
  }
  return cost;
}
