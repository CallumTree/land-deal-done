// A quick guess at how many homes a set of roads would carry, so the search
// can look at thousands of road patterns and only work out the promising
// ones properly. It paints the site as squares: roads first, then a strip of
// average plots along each side of every road wherever the squares are free.
//
// It only decides what is worth a proper look. Every layout anyone sees has
// been filled and checked home by home (userRoads.ts).

import * as rules from "./rules";
import { greenNeededM2 } from "./openSpace";
import { SECOND_ENTRANCE } from "./roadPath";
import { needsTurningCircle, turnsOn, turnsWhereItLeaves, type PlacementRules } from "./userRoads";
import type { BNGPoint, BNGPolygon, SideRoad } from "./types";

const FRONT = rules.ROAD_WIDTH_M / 2 + rules.PAVEMENT_WIDTH_M;
const HEAD = rules.TURNING_HEAD_DIAMETER_M;
const BARRED = 255;

export interface AveragePlot {
  widthM: number;
  depthM: number;
}

export interface Estimator {
  homes: (paths: BNGPoint[][], sideRoads: SideRoad[]) => number;
  /** Somewhere in the open land the last set of roads estimated leaves unused, or null. */
  unused: (rand: () => number) => BNGPoint | null;
}

export function estimator(rule: PlacementRules, plot: AveragePlot, roadCost: number, headCost: number): Estimator {
  const site = rule.boundary;
  const xs = site.map((p) => p[0]);
  const ys = site.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [wide, tall] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const cell = wide * tall > 12000 ? 2 : 1;
  const w = Math.ceil(wide / cell) + 1;
  const h = Math.ceil(tall / cell) + 1;
  const ground = new Uint8Array(w * h).fill(BARRED);
  // Free squares, a row at a time, between each pair of places the row crosses the outline.
  const paint = (ring: BNGPolygon, value: number) => {
    for (let j = 0; j < h; j++) {
      const y = y0 + (j + 0.5) * cell;
      const cuts: number[] = [];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (a[1] > y !== b[1] > y) cuts.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      });
      cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const to = Math.min(w - 1, Math.ceil((cuts[k + 1] - x0) / cell - 0.5) - 1);
        for (let i = Math.max(0, Math.ceil((cuts[k] - x0) / cell - 0.5)); i <= to; i++) ground[j * w + i] = value;
      }
    }
  };
  paint(site, 0);
  for (const z of rule.noHomes) paint(z, BARRED);

  const now = new Uint8Array(w * h);
  const depths = Math.round(plot.depthM / cell);
  const step = cell;
  /** Room for less than this isn't a home. */
  const leastRun = Math.ceil((plot.widthM * 0.75) / step);
  const green = (homes: number) => greenNeededM2(homes, rule.openSpace);

  const homesOn = (paths: BNGPoint[][], sideRoads: SideRoad[]) => {
    now.set(ground);
    let pavedM2 = 0;
    let roadM = 0;
    const heads: { c: BNGPoint; d: BNGPoint }[] = [];
    const bar = (x: number, y: number) => {
      const i = Math.floor((x - x0) / cell);
      const j = Math.floor((y - y0) / cell);
      if (i >= 0 && j >= 0 && i < w && j < h) now[j * w + i] = BARRED;
    };
    for (let r = 0; r < paths.length; r++) {
      const path = paths[r];
      let lengthM = 0;
      let d: BNGPoint = [0, 1];
      for (let k = 1; k < path.length; k++) {
        const ex = path[k][0] - path[k - 1][0];
        const ey = path[k][1] - path[k - 1][1];
        const len = Math.sqrt(ex * ex + ey * ey);
        if (len === 0) continue;
        d = [ex / len, ey / len];
        for (let s = 0; s < len; s += cell * 0.9) {
          const x = path[k - 1][0] + d[0] * s;
          const y = path[k - 1][1] + d[1] * s;
          for (let o = -FRONT + cell * 0.7; o <= FRONT - cell * 0.7 + 1e-6; o += (2 * FRONT - 1.4 * cell) / Math.ceil((2 * FRONT - 1.4 * cell) / (cell * 0.9))) bar(x - d[1] * o, y + d[0] * o);
        }
        lengthM += len;
      }
      roadM += lengthM;
      const side = r > 0 && sideRoads[r - 1].from !== SECOND_ENTRANCE;
      if (needsTurningCircle(side && turnsWhereItLeaves(r - 1, sideRoads, paths), lengthM, turnsOn(r, sideRoads, paths))) {
        const end = path[path.length - 1];
        const c: BNGPoint = [end[0] - (d[0] * HEAD) / 2, end[1] - (d[1] * HEAD) / 2];
        heads.push({ c, d });
        for (let a = -HEAD / 2 + cell / 2; a < HEAD / 2; a += cell) for (let b = -HEAD / 2 + cell / 2; b < HEAD / 2; b += cell) bar(c[0] + d[0] * a - d[1] * b, c[1] + d[1] * a + d[0] * b);
        pavedM2 += HEAD * (HEAD - 2 * FRONT);
      }
    }
    pavedM2 += roadM * 2 * FRONT;

    let homes = 0;
    let id = 0;
    let run = 0;
    const endRun = () => {
      if (run >= leastRun) homes += Math.max(1, Math.floor((run * step) / plot.widthM + 0.15));
      run = 0;
    };
    /** One plot-deep column of squares, straight back from the front of a row. */
    const column = (x: number, y: number, nx: number, ny: number) => {
      for (let k = 0; k < depths; k++) {
        const t = (k + 0.5) * cell;
        const i = Math.floor((x + nx * t - x0) / cell);
        const j = Math.floor((y + ny * t - y0) / cell);
        if (i < 0 || j < 0 || i >= w || j >= h) return false;
        const v = now[j * w + i];
        if (v !== 0 && v !== id) return false;
      }
      for (let k = 0; k < depths; k++) {
        const t = (k + 0.5) * cell;
        now[Math.floor((y + ny * t - y0) / cell) * w + Math.floor((x + nx * t - x0) / cell)] = id;
      }
      return true;
    };
    for (let r = 0; r < paths.length; r++) {
      const path = paths[r];
      for (const s of [1, -1]) {
        id++;
        let carry = step / 2;
        for (let k = 1; k < path.length; k++) {
          const ex = path[k][0] - path[k - 1][0];
          const ey = path[k][1] - path[k - 1][1];
          const len = Math.sqrt(ex * ex + ey * ey);
          if (len === 0) continue;
          const ux = ex / len;
          const uy = ey / len;
          let a = carry;
          for (; a < len; a += step) {
            const nx = -uy * s;
            const ny = ux * s;
            if (column(path[k - 1][0] + ux * a + nx * FRONT, path[k - 1][1] + uy * a + ny * FRONT, nx, ny)) run++;
            else endRun();
          }
          carry = a - len;
        }
        endRun();
      }
    }
    // Roads outside: the near side only.
    for (const [a, b] of rule.frontRoads) {
      id = Math.min(254, id + 1);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (let s = step / 2; s < len; s += step) {
        if (column(a[0] + ux * s - uy * FRONT, a[1] + uy * s + ux * FRONT, -uy, ux)) run++;
        else endRun();
      }
      endRun();
    }
    for (const { c, d } of heads) {
      for (const [nx, ny] of [d, [-d[1], d[0]], [d[1], -d[0]]]) {
        id = Math.min(254, id + 1);
        for (let a = -HEAD / 2 + step / 2; a < HEAD / 2; a += step) {
          const out = HEAD / 2 + rules.PAVEMENT_WIDTH_M;
          if (column(c[0] + nx * out - ny * a, c[1] + ny * out + nx * a, nx, ny)) run++;
          else endRun();
        }
        endRun();
      }
    }
    // Land that has to stay open comes out of the plots if the leftovers aren't enough.
    const plotM2 = plot.widthM * plot.depthM;
    const openM2 = rule.openSpace.siteM2 - pavedM2 - homes * plotM2;
    const short = Math.max(rule.openSpace.leastOpenM2, green(homes)) - openM2;
    if (short > 0) homes -= short / plotM2;
    return homes - roadCost * roadM - headCost * heads.length;
  };

  /** How many squares in each direction must be free for a spot to be worth a road. */
  const around = Math.round(8 / cell);
  const unused = (rand: () => number): BNGPoint | null => {
    let best: BNGPoint | null = null;
    let most = 5;
    for (let n = 0; n < 40; n++) {
      const i = Math.floor(rand() * w);
      const j = Math.floor(rand() * h);
      if (now[j * w + i] !== 0) continue;
      let free = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const [p, q] = [i + a * around, j + b * around];
        if (p >= 0 && q >= 0 && p < w && q < h && now[q * w + p] === 0) free++;
      }
      if (free >= most) [best, most] = [[x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell], free + 1];
    }
    return best;
  };
  return { homes: homesOn, unused };
}

/** The average plot this mix asks for, with its share of the gaps between blocks. */
export function averagePlot(rule: PlacementRules): AveragePlot {
  let widthM = 0;
  let depthM = 0;
  for (const t of rule.mixCycle) {
    const s = rule.shapeOf(t);
    const gardenM = s.totalDepthM - s.drivewayDepthM - s.footprintDepthM;
    widthM += s.frontageWidthM + rule.sideGapM / rule.longestRun(t);
    // Short gardens back to back leave the houses too close, so the plots stand apart by the difference.
    depthM += s.totalDepthM + Math.max(0, rule.backToBackM / 2 - gardenM);
  }
  return { widthM: widthM / rule.mixCycle.length, depthM: depthM / rule.mixCycle.length };
}
