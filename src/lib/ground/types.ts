// How /api/ground sends a grid of heights: whole centimetres above the
// lowest, each as its difference from the one before, so it packs small.

import type { Ground } from "@/engine/ground";

export interface PackedGround {
  status: "ok";
  west: number;
  south: number;
  stepM: number;
  cols: number;
  rows: number;
  lowestM: number;
  steps: number[];
  source: { name: string; date: string };
}
export type GroundResponse = PackedGround | { status: "unavailable"; reason: "outside-coverage" | "too-large" | "bad-input" | "upstream-failed" };

export function packHeights(z: ArrayLike<number>): { lowestM: number; steps: number[] } {
  let lowestM = Infinity;
  for (let i = 0; i < z.length; i++) lowestM = Math.min(lowestM, z[i]);
  const steps: number[] = [];
  let was = 0;
  for (let i = 0; i < z.length; i++) {
    const cm = Math.round((z[i] - lowestM) * 100);
    steps.push(cm - was);
    was = cm;
  }
  return { lowestM, steps };
}

export function unpackGround(p: PackedGround, key: string): Ground {
  const z = new Float32Array(p.steps.length);
  let cm = 0;
  for (let i = 0; i < z.length; i++) z[i] = p.lowestM + (cm += p.steps[i]) / 100;
  return { key, west: p.west, south: p.south, stepM: p.stepM, cols: p.cols, rows: p.rows, z };
}

/** The box asked for: the site and room round it, on round numbers so a nudge of a corner asks for the same one again. */
export function groundBox(boundary: [number, number][]): string {
  const [xs, ys] = [boundary.map((p) => p[0]), boundary.map((p) => p[1])];
  const out = (v: number, up: boolean) => (up ? Math.ceil((v + ROOM_M) / 20) : Math.floor((v - ROOM_M) / 20)) * 20;
  return [out(Math.min(...xs), false), out(Math.min(...ys), false), out(Math.max(...xs), true), out(Math.max(...ys), true)].join();
}
/** Enough past the red line for the 3D view to have ground to stand on. */
const ROOM_M = 60;
