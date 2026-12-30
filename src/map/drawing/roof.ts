// The roof over each home, worked out once for the plan and the 3D view.
// Measured in the home's own frame: x along the street, y away from it, z
// up from the eaves. Only the look of a home: the engine knows its
// footprint and its storeys, never its roof.

import type { PlacedPlot } from "@/engine/types";
import { chance } from "./shapes";

export type P3 = [number, number, number];

export interface Roof {
  /** Slopes, as flat polygons. */
  slopes: P3[][];
  /** Triangles of wall under a gable. */
  gables: P3[][];
  /** Ridges, hips and valleys. */
  lines: [P3, P3][];
  chimney: { x: number; y: number; z: number } | null;
  /** A block of solar panels lying on a slope, or null. */
  panels: P3[] | null;
}

/** Rise for each metre in from the eaves: a pitch of about 37 degrees. */
export const PITCH = 0.75;
export const EAVES_M = 0.35;

/** A simple roof over w by d with its ridge along x. A hipped end slopes in; a gabled one is wall to the top. */
function alongX(w: number, d: number, hipLeft: boolean, hipRight: boolean, overLeft: number, overRight: number): Roof {
  const half = d / 2;
  const top = half * PITCH;
  const [x0, x1, y0, y1] = [-overLeft, w + overRight, -EAVES_M, d + EAVES_M];
  const drop = -EAVES_M * PITCH;
  // Two hips on a narrow home would cross: they meet in the middle instead.
  const hip = Math.min(half, w / (hipLeft && hipRight ? 2.3 : 1.35));
  const rl: P3 = [hipLeft ? hip : x0, half, top];
  const rr: P3 = [hipRight ? w - hip : x1, half, top];
  const c: P3[] = [[x0, y0, drop], [x1, y0, drop], [x1, y1, drop], [x0, y1, drop]];
  const slopes: P3[][] = [[c[0], c[1], rr, rl], [c[2], c[3], rl, rr]];
  const gables: P3[][] = [];
  const lines: [P3, P3][] = [[rl, rr]];
  if (hipLeft) {
    slopes.push([c[3], c[0], rl]);
    lines.push([c[0], rl], [c[3], rl]);
  } else gables.push([[0, d, 0], [0, 0, 0], [0, half, top]]);
  if (hipRight) {
    slopes.push([c[1], c[2], rr]);
    lines.push([c[1], rr], [c[2], rr]);
  } else gables.push([[w, 0, 0], [w, d, 0], [w, half, top]]);
  return { slopes, gables, lines, chimney: null, panels: null };
}

/** Turns a roof a quarter, so its ridge runs away from the street. */
function turned(r: Roof): Roof {
  const t = (p: P3): P3 => [p[1], p[0], p[2]];
  // Swapping x and y turns a shape over, so its points go back in order, eaves first.
  const flip = (ps: P3[]) => {
    const r = ps.map(t).reverse();
    return r.length === 4 ? [r[2], r[3], r[0], r[1]] : r;
  };
  return { slopes: r.slopes.map(flip), gables: r.gables.map(flip), lines: r.lines.map(([a, b]) => [t(a), t(b)]), chimney: null, panels: null };
}

/** A small gable on the front slope, `g` wide with its left edge at `x`. */
function addFrontGable(r: Roof, x: number, g: number) {
  const front = -EAVES_M;
  const drop = front * PITCH;
  const top: P3 = [x + g / 2, front, drop + (g / 2) * PITCH];
  const back: P3 = [x + g / 2, front + g / 2, drop + (g / 2) * PITCH];
  const l: P3 = [x, front, drop];
  const rr: P3 = [x + g, front, drop];
  const lift = (p: P3): P3 => [p[0], p[1], p[2] + 0.03];
  r.slopes.push([l, top, back].map(lift).reverse(), [rr, back, top].map(lift).reverse());
  r.gables.push([[x + 0.1, 0, 0], [x + g - 0.1, 0, 0], [x + g / 2, 0, (g / 2) * PITCH - EAVES_M * PITCH]]);
  r.lines.push([top, back], [l, back], [rr, back]);
}

const size = (p: PlacedPlot) => {
  const [a, b, , d] = p.footprintBng;
  return { w: Math.hypot(b[0] - a[0], b[1] - a[1]), d: Math.hypot(d[0] - a[0], d[1] - a[1]) };
};

/** `sun`: which way the light comes from, in the home's own frame. Panels go on the slope that gets most of it. */
export function roofOf(plot: PlacedPlot, sun: [number, number]): Roof {
  const { w, d } = size(plot);
  const beds = plot.houseType[0];
  let roof: Roof;
  let fronted = false;
  const gable = (x: number, g: number) => {
    addFrontGable(roof, x, g);
    fronted = true;
  };
  if (plot.blockSize > 1) {
    // One roof along the whole row, so only its two ends are different.
    const first = plot.blockPosition === 0;
    const last = plot.blockPosition === plot.blockSize - 1;
    const hipped = plot.blockSize === 2 && chance(plot.blockId, 1) < 0.55;
    roof = alongX(w, d, first && hipped, last && hipped, first ? 0.2 : 0, last ? 0.2 : 0);
    if (!hipped && beds !== "2" && chance(plot.blockId, 2) < 0.7) {
      const g = w * 0.52;
      // Pairs mirror each other about the wall they share.
      gable(first && plot.blockSize === 2 ? 0.25 : w - g - 0.25, g);
    }
  } else if (plot.houseType === "3-bed-bungalow") {
    const hipped = chance(plot.id, 1) < 0.6;
    roof = alongX(w, d, hipped, hipped, 0.2, 0.2);
    if (chance(plot.id, 2) < 0.75) gable(chance(plot.id, 3) < 0.5 ? 0.5 : w - w * 0.36 - 0.5, w * 0.36);
  } else if (beds === "5" || chance(plot.id, 1) < 0.35) {
    roof = alongX(w, d, false, false, 0.2, 0.2);
    const g = w * (beds === "5" ? 0.34 : 0.5);
    gable(0.25, g);
    if (beds === "5") gable(w - g - 0.25, g);
  } else {
    const hipped = chance(plot.id, 2) < 0.5;
    roof = turned(alongX(d, w, hipped, hipped, 0.2, 0.2));
  }
  if (chance(plot.id, 4) < 0.45) {
    const [p, q] = roof.lines[0];
    const t = plot.blockSize > 1 ? 0.08 : 0.25;
    roof.chimney = { x: p[0] + (q[0] - p[0]) * t, y: p[1] + (q[1] - p[1]) * t, z: p[2] };
  }
  if (chance(plot.blockId, 5) < 0.4) roof.panels = panelsOn(roof, sun, fronted);
  return roof;
}

/** The garage's roof, ridge running back from the road. */
export function garageRoof(w: number, d: number): Roof {
  return turned(alongX(d, w, false, false, 0.2, 0.2));
}

/** Which way a slope faces, flat on the ground. */
export function facing(slope: P3[]): [number, number] {
  const [a, b, c] = slope;
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let [nx, ny] = [uy * vz - uz * vy, uz * vx - ux * vz];
  if (ux * vy - uy * vx < 0) [nx, ny] = [-nx, -ny];
  const len = Math.hypot(nx, ny) || 1;
  return [nx / len, ny / len];
}

/** Two rows of panels laid on whichever of the two main slopes gets more sun, if either gets enough. */
function panelsOn(roof: Roof, sun: [number, number], fronted: boolean): P3[] | null {
  const best = roof.slopes.slice(0, 2).map((s) => ({ s, sun: facing(s)[0] * sun[0] + facing(s)[1] * sun[1] })).sort((a, b) => b.sun - a.sun)[0];
  if (best.sun < 0.25) return null;
  // A gable on the front leaves no room for them there.
  if (best.s === roof.slopes[0] && fronted) return null;
  // Slopes run eaves, eaves, ridge, ridge. The panels stay square however the slope tapers.
  const [e0, e1, r1, r0] = best.s;
  if (!r0) return null;
  const mid = (p: P3, q: P3): P3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  const [low, high] = [mid(e0, e1), mid(r0, r1)];
  const base = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
  const top = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]);
  const half = Math.min(3.4, (top + (base - top) * 0.22) / 2 - 0.45);
  if (half < 1) return null;
  const along = [(e1[0] - e0[0]) / base, (e1[1] - e0[1]) / base];
  const on = (x: number, t: number): P3 => [low[0] + (high[0] - low[0]) * t + along[0] * x, low[1] + (high[1] - low[1]) * t + along[1] * x, low[2] + (high[2] - low[2]) * t + 0.08];
  return [on(-half, 0.28), on(half, 0.28), on(half, 0.78), on(-half, 0.78)];
}
