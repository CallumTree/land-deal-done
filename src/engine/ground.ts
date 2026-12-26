// The shape of the real ground: heights on a square grid, in National Grid
// metres. Where it comes from is lib/ground's business.

import type { BNGPoint } from "./types";

export interface Ground {
  /** Which land this is. Stands in for the heights wherever inputs are compared. */
  key: string;
  /** The first height is here; the rest run east, then a row north at a time. */
  west: number;
  south: number;
  stepM: number;
  cols: number;
  rows: number;
  /** Metres above sea level. */
  z: Float32Array;
}

/** Height at a point, between the four nearest. Past the edge of the grid it stays at the edge's own. */
export function heightAt(g: Ground, [e, n]: BNGPoint): number {
  const x = Math.min(g.cols - 1.001, Math.max(0, (e - g.west) / g.stepM));
  const y = Math.min(g.rows - 1.001, Math.max(0, (n - g.south) / g.stepM));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const [u, v] = [x - i, y - j];
  const at = j * g.cols + i;
  const { z } = g;
  return (z[at] * (1 - u) + z[at + 1] * u) * (1 - v) + (z[at + g.cols] * (1 - u) + z[at + g.cols + 1] * u) * v;
}
