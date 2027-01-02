// Open space: a share of every site that isn't plots or roads, with one
// proper green in it on anything bigger than a handful of homes, for play,
// planting and rainwater. Taken where it costs fewest homes.
//
// This replaces holding back an even strip all round the edge, which used
// up the best land for back gardens and left no usable green anywhere.

import * as geo from "./geometry";
import * as rules from "./rules";
import type { PlacedHome } from "./userRoads";
import type { BNGPoint, BNGPolygon } from "./types";

export interface OpenSpaceRule {
  siteM2: number;
  /** Least land left clear of plots, roads and pavements, m2. */
  leastOpenM2: number;
  /** Land already set aside that works as a green, m2. */
  alreadyGreenM2: number;
  /** The real ground, when it's known: rain runs to the lowest green. */
  heights?: (p: BNGPoint) => number;
}

/** Is this keep-clear zone a usable green, rather than a hedge or a thin strip? */
export function worksAsGreen(zone: BNGPolygon): boolean {
  const longest = Math.max(...zone.map((a, i) => geo.length(geo.sub(a, zone[(i + 1) % zone.length]))));
  return longest > 0 && geo.area(zone) / longest >= rules.MIN_GREEN_WIDTH_M;
}

/** Size of the green still needed for this many homes, m2. 0 = none. */
export function greenNeededM2(homes: number, rule: OpenSpaceRule): number {
  if (homes < rules.GREEN_FROM_HOMES) return 0;
  const needed = rule.siteM2 * rules.GREEN_SHARE - rule.alreadyGreenM2;
  return needed < rules.MIN_GREEN_WIDTH_M ** 2 ? 0 : needed;
}

const middle = (r: BNGPolygon): BNGPoint => [(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2];
const radius = (r: BNGPolygon) => geo.length(geo.sub(r[0], r[2])) / 2;

/**
 * Give up the homes standing where a green costs least, then any more
 * needed to leave enough land open. Returns the homes kept and the greens.
 */
export function leaveOpenSpace(
  homes: PlacedHome[],
  /** Roads, pavements and turning bays, as rectangles, and their total area. */
  paved: { shapes: BNGPolygon[]; areaM2: number },
  site: BNGPolygon,
  barred: BNGPolygon[],
  rule: OpenSpaceRule,
  stepM: number
): { homes: PlacedHome[]; greens: BNGPolygon[] } {
  const plotsM2 = homes.map((h) => geo.area(h.plot));
  let openM2 = rule.siteM2 - paved.areaM2 - plotsM2.reduce((s, a) => s + a, 0);
  const greens: BNGPolygon[] = [];
  const lost = new Set<number>();
  const at = homes.map((h) => ({ c: middle(h.plot), r: radius(h.plot) }));
  const needed = greenNeededM2(homes.length, rule);
  if (needed > 0) {
    const green = cheapestGreen(homes, at, paved.shapes, barred, site, needed, stepM, stepM > 3 ? 4 : 40, stepM > 3 ? undefined : rule.heights);
    // One home short of needing a green beats losing more homes to one, or having nowhere to put it.
    const worthIt = green !== null && homes.length - green.costs.length >= rules.GREEN_FROM_HOMES - 1;
    if (worthIt) greens.push(green.square);
    for (const i of worthIt ? green.costs : homes.map((_, k) => k).slice(rules.GREEN_FROM_HOMES - 1)) {
      lost.add(i);
      openM2 += plotsM2[i];
    }
  }

  // Still not enough open land: grow the green by the nearest plots.
  if (openM2 < rule.leastOpenM2 && homes.length > lost.size) {
    const heart = greens[0] ? middle(greens[0]) : at[homes.length - 1].c;
    const nearest = homes.map((_, i) => i).filter((i) => !lost.has(i)).sort((a, b) => geo.length(geo.sub(at[a].c, heart)) - geo.length(geo.sub(at[b].c, heart)));
    for (const i of nearest) {
      if (openM2 >= rule.leastOpenM2) break;
      lost.add(i);
      openM2 += plotsM2[i];
    }
  }
  for (const i of lost) greens.push(homes[i].plot);
  return { homes: lost.size === 0 ? homes : regroup(homes.filter((_, i) => !lost.has(i))), greens };
}

/**
 * The spot for a green that costs fewest homes. Lines a grid up with the
 * homes, marks what stands on each cell, and adds the cells up once, so
 * every possible position can be scored at a glance. Only the most
 * promising few are then measured exactly.
 */
function cheapestGreen(
  homes: PlacedHome[],
  at: { c: BNGPoint; r: number }[],
  paved: BNGPolygon[],
  barred: BNGPolygon[],
  site: BNGPolygon,
  needed: number,
  cell: number,
  /** How many promising spots to measure exactly. */
  most: number,
  heights?: (p: BNGPoint) => number
): { square: BNGPolygon; costs: number[] } | null {
  const blocked = [...paved, ...barred];
  const round = (shape: BNGPolygon) => {
    const c = geo.scale(shape.reduce(geo.add), 1 / shape.length);
    return { shape, c, r: Math.max(...shape.map((p) => geo.length(geo.sub(p, c)))) };
  };
  const pavedNear = paved.map(round);
  const blockedNear = [...pavedNear, ...barred.map(round)];
  const angles = new Map<number, number>();
  for (const { plot } of homes) {
    const quarter = Math.PI / 2;
    const turn = Math.atan2(plot[1][1] - plot[0][1], plot[1][0] - plot[0][0]);
    const key = Math.round((((turn % quarter) + quarter) % quarter) * 10);
    angles.set(key, (angles.get(key) ?? 0) + 1);
  }
  const near = Math.ceil(rules.GREEN_TO_STREET_M / cell);
  const found: { cost: number; middle: BNGPoint; at: () => BNGPolygon }[] = [];
  let least = Infinity;
  for (const [key] of [...angles].sort((a, b) => b[1] - a[1]).slice(0, 2)) {
    const u: BNGPoint = [Math.cos(key / 10), Math.sin(key / 10)];
    const v: BNGPoint = [-u[1], u[0]];
    const turned = (p: BNGPoint): BNGPoint => [geo.dot(p, u), geo.dot(p, v)];
    const ring = site.map(turned);
    const x0 = Math.min(...ring.map((p) => p[0]));
    const y0 = Math.min(...ring.map((p) => p[1]));
    const w = Math.ceil((Math.max(...ring.map((p) => p[0])) - x0) / cell);
    const h = Math.ceil((Math.max(...ring.map((p) => p[1])) - y0) / cell);
    const no = new Uint8Array(w * h).fill(1);
    const sums = { no: new Int32Array((w + 1) * (h + 1)), homes: new Int32Array((w + 1) * (h + 1)), street: new Int32Array((w + 1) * (h + 1)) };
    // On site, one row at a time: between each pair of places the row crosses the boundary.
    for (let j = 0; j < h; j++) {
      const y = y0 + (j + 0.5) * cell;
      const cuts: number[] = [];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (a[1] > y !== b[1] > y) cuts.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      });
      cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.ceil((cuts[k] - x0) / cell); i < Math.floor((cuts[k + 1] - x0) / cell); i++) no[j * w + i] = 0;
    }
    const mark = (shape: BNGPolygon, on: Uint8Array) => {
      const s = geo.ensureCCW(shape.map(turned));
      const [i0, i1] = [Math.min(...s.map((p) => p[0])), Math.max(...s.map((p) => p[0]))].map((x) => Math.floor((x - x0) / cell));
      const [j0, j1] = [Math.min(...s.map((p) => p[1])), Math.max(...s.map((p) => p[1]))].map((y) => Math.floor((y - y0) / cell));
      for (let j = Math.max(0, j0); j <= Math.min(h - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(w - 1, i1); i++) {
          if (on[j * w + i]) continue;
          const x = x0 + (i + 0.5) * cell;
          const y = y0 + (j + 0.5) * cell;
          let covered = true;
          for (let k = 0; k < s.length && covered; k++) {
            const a = s[k];
            const b = s[k + 1 === s.length ? 0 : k + 1];
            covered = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0;
          }
          if (covered) on[j * w + i] = 1;
        }
      }
    };
    for (const shape of blocked) mark(shape, no);
    const street = new Uint8Array(w * h);
    for (const shape of paved) mark(shape, street);
    const heads = new Uint8Array(w * h);
    for (const { c } of at) {
      const [x, y] = turned(c);
      const i = Math.floor((x - x0) / cell);
      const j = Math.floor((y - y0) / cell);
      if (i >= 0 && j >= 0 && i < w && j < h) heads[j * w + i]++;
    }
    for (const [from, to] of [[no, sums.no], [heads, sums.homes], [street, sums.street]] as const) {
      for (let j = 0; j < h; j++) for (let i = 0, row = 0; i < w; i++) {
        row += from[j * w + i];
        to[(j + 1) * (w + 1) + i + 1] = to[j * (w + 1) + i + 1] + row;
      }
    }
    const W = w + 1;
    const total = (t: Int32Array, i: number, j: number, a: number, b: number) => t[(j + b) * W + i + a] - t[j * W + i + a] - t[(j + b) * W + i] + t[j * W + i];
    const { no: noSum, homes: homeSum, street: streetSum } = sums;
    for (const long of [1, 1.8, 1 / 1.8]) {
      const sx = Math.sqrt(needed * long);
      const sy = needed / sx;
      if (Math.min(sx, sy) < rules.MIN_GREEN_WIDTH_M) continue;
      const a = Math.ceil(sx / cell);
      const b = Math.ceil(sy / cell);
      for (let j = 0; j + b <= h; j++) {
        for (let i = 0; i + a <= w; i++) {
          const lo = j * W + i;
          const hi = lo + b * W;
          if (noSum[hi + a] - noSum[lo + a] - noSum[hi] + noSum[lo] > 0) continue;
          const cost = homeSum[hi + a] - homeSum[lo + a] - homeSum[hi] + homeSum[lo];
          if (cost > least + 2) continue;
          // On a street, not shut in behind back gardens.
          const [i0, j0] = [Math.max(0, i - near), Math.max(0, j - near)];
          if (total(streetSum, i0, j0, Math.min(w, i + a + near) - i0, Math.min(h, j + b + near) - j0) === 0) continue;
          least = Math.min(least, cost);
          const [x, y] = [x0 + (i + a / 2) * cell, y0 + (j + b / 2) * cell];
          const corner = (p: number, q: number): BNGPoint => geo.add(geo.scale(u, x + (p * sx) / 2), geo.scale(v, y + (q * sy) / 2));
          found.push({ cost, middle: geo.add(geo.scale(u, x), geo.scale(v, y)), at: () => [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] });
        }
      }
    }
  }
  // Rain runs downhill: of the spots that cost the same, the lowest makes the best pond.
  const low = heights ? new Map(found.filter((f) => f.cost <= least + 2).map((f) => [f, heights(f.middle)])) : null;
  found.sort((a, b) => a.cost - b.cost || (low ? (low.get(a) ?? 0) - (low.get(b) ?? 0) : 0));
  let best: { square: BNGPolygon; costs: number[] } | null = null;
  let measured = 0;
  for (const { cost, at: place } of found) {
    if (measured >= most || cost > least + 2 || best?.costs.length === 0) break;
    const square = place();
    const c = middle(square);
    const r = radius(square);
    const close = (list: typeof pavedNear, extra: number) => list.filter((o) => geo.length(geo.sub(o.c, c)) < r + o.r + extra);
    if (!geo.convexPolygonFullyInside(square, site) || close(blockedNear, 0).some((o) => geo.convexPolygonsOverlap(square, o.shape))) continue;
    if (!close(pavedNear, rules.GREEN_TO_STREET_M).some((o) => geo.minDistanceBetweenPolygons(square, o.shape) <= rules.GREEN_TO_STREET_M)) continue;
    measured++;
    const costs = homes.flatMap((home, i) => (geo.length(geo.sub(at[i].c, c)) < r + at[i].r && geo.convexPolygonsOverlap(square, home.plot) ? [i] : []));
    if (!best || costs.length < best.costs.length) best = { square, costs };
  }
  return best;
}

/** Number blocks again after losing homes: a terrace that loses its middle becomes two. */
export function regroup(homes: PlacedHome[]): PlacedHome[] {
  const out: PlacedHome[] = [];
  let run: PlacedHome[] = [];
  let block = 0;
  const close = () => {
    run.forEach((h, k) => out.push({ ...h, block, blockPosition: k, blockSize: run.length }));
    if (run.length > 0) block++;
    run = [];
  };
  for (const h of homes) {
    const last = run[run.length - 1];
    if (last && (last.block !== h.block || last.blockPosition + 1 !== h.blockPosition)) close();
    run.push(h);
  }
  close();
  return out;
}
