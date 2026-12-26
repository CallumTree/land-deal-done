// Everything on one home's plot: roof, drive, cars, path, patio, planting.
// The engine decides the plot, the house, the garage and the garden. What
// is added here is only what such a plot usually looks like.

import type { BNGPoint, PlacedPlot } from "@/engine/types";
import * as rules from "@/engine/rules";
import { hull } from "../greens";
import { facing, garageRoof, roofOf, type P3, type Roof } from "./roof";
import { CAR_PAINTS, chance, once, put, type Drawing, type HomeKey, type Role, type Tone } from "./shapes";

/** Afternoon sun, from the south-west: shadows fall to the north-east. Flat on the ground, one long. */
export const SUN: BNGPoint = [-0.8, -0.6];
/** Shadow length for each metre of height. */
const SHADOW = 0.62;

export const homeKey = (p: PlacedPlot): HomeKey => (p.houseType === "3-bed-bungalow" ? "bungalow" : (p.houseType[0] as HomeKey));

/** A plot's own frame: x along the street, y away from it. */
export interface PlotFrame {
  at: (x: number, y: number) => BNGPoint;
  /** Which way x and y run. */
  u: BNGPoint;
  v: BNGPoint;
  widthM: number;
  depthM: number;
  /** Where the house starts and ends, m back from the pavement. */
  houseFrontM: number;
  houseBackM: number;
  houseWidthM: number;
}

export function frameOf(p: PlacedPlot): PlotFrame {
  const [a, b, , d] = p.plotBng;
  const [f0, f1, , f3] = p.footprintBng;
  const widthM = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const depthM = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1;
  const u: BNGPoint = [(b[0] - a[0]) / widthM, (b[1] - a[1]) / widthM];
  const v: BNGPoint = [(d[0] - a[0]) / depthM, (d[1] - a[1]) / depthM];
  const back = (q: BNGPoint) => (q[0] - a[0]) * v[0] + (q[1] - a[1]) * v[1];
  return {
    at: (x, y) => [a[0] + u[0] * x + v[0] * y, a[1] + u[1] * x + v[1] * y],
    u,
    v,
    widthM,
    depthM,
    houseFrontM: back(f0),
    houseBackM: back(f3),
    houseWidthM: Math.hypot(f1[0] - f0[0], f1[1] - f0[1]),
  };
}

/** The sun as this plot sees it. */
export const sunIn = (f: PlotFrame): [number, number] => [SUN[0] * f.u[0] + SUN[1] * f.u[1], SUN[0] * f.v[0] + SUN[1] * f.v[1]];

/** A car parked on a drive: its middle, and which end faces the house. */
export interface Car {
  x: number;
  y: number;
  noseIn: boolean;
  paint: number;
}

export interface Furniture {
  frame: PlotFrame;
  roof: Roof;
  /** The drive, across the front from `from` to `to`. */
  drive: { from: number; to: number };
  bays: number;
  cars: Car[];
  /** The front path's near edge, or null when parking takes the whole front. */
  pathX: number | null;
  shed: { x: number; y: number } | null;
  table: { x: number; y: number } | null;
  trees: { x: number; y: number; r: number }[];
  hedged: boolean;
}

/** What stands on a plot. Shared by the plan and the 3D view, so both show the same street. */
export function furnish(p: PlacedPlot, spaces: number): Furniture {
  const frame = frameOf(p);
  const { widthM: w, depthM, houseFrontM: hf, houseBackM: hb } = frame;
  const is = (salt: number, odds: number) => chance(p.id, salt) < odds;

  // Every space the engine counted, side by side in front of the house. In a
  // pair, the drives go to the outside; with a garage, in front of it.
  const bayW = Math.min(rules.PARKING_SPACE_WIDTH_M, w / spaces);
  const right = p.garageBng ? true : p.blockSize > 1 ? p.blockPosition % 2 === 1 : is(10, 0.5);
  const driveW = bayW * spaces;
  const drive = right ? { from: w - driveW, to: w } : { from: 0, to: driveW };
  const left = w - driveW;
  const pathX = left >= 1 ? (right ? drive.from - 1 : drive.to) : null;

  const cars: Car[] = [];
  for (let i = 0; i < spaces; i++) {
    if (!is(20 + i, i === 0 ? 0.72 : 0.42)) continue;
    cars.push({ x: drive.from + (i + 0.5) * bayW, y: Math.min(hf / 2, hf - 2.35), noseIn: is(30 + i, 0.6), paint: Math.floor(chance(p.id, 40 + i) * CAR_PAINTS) });
  }

  const gardenM = depthM - hb;
  const roomy = gardenM > 6 && w > 3.6;
  const shedLeft = is(50, 0.5);
  const trees: Furniture["trees"] = [];
  if (gardenM > 5 && is(51, 0.62)) {
    const r = 1.1 + chance(p.id, 52) * 1.1;
    trees.push({ x: shedLeft ? w - r - 0.3 : r + 0.3, y: depthM - r - 0.4, r });
  }
  return {
    frame,
    roof: roofOf(p, sunIn(frame)),
    drive,
    bays: spaces,
    cars,
    pathX,
    shed: roomy && is(53, 0.55) ? { x: shedLeft ? 0.5 : w - 2.5, y: depthM - 2.1 } : null,
    table: roomy && is(54, 0.38) ? { x: w * (0.35 + 0.3 * chance(p.id, 55)), y: hb + 1.7 } : null,
    trees,
    hedged: is(56, 0.45),
  };
}

const lumps = new Map<number, BNGPoint[][]>();
const SORTS = 16;

/** A lumpy round outline: a tree from above, or a bush. One of a few kept shapes, so hundreds cost nothing. */
export function blob([x, y]: BNGPoint, r: number, seed: string | number, lobes = 11): BNGPoint[] {
  let sorts = lumps.get(lobes);
  if (!sorts) {
    sorts = Array.from({ length: SORTS }, (_, s) =>
      Array.from({ length: lobes * 2 }, (_, i): BNGPoint => {
        const a = chance(s, 90) * Math.PI + (i / (lobes * 2)) * Math.PI * 2;
        const reach = i % 2 ? 0.9 : 1.06 + (chance(s, 91 + i) - 0.5) * 0.14;
        return [Math.cos(a) * reach, Math.sin(a) * reach];
      })
    );
    lumps.set(lobes, sorts);
  }
  return sorts[Math.floor(chance(seed, 90) * SORTS)].map(([dx, dy]): BNGPoint => [x + dx * r, y + dy * r]);
}

const away = (p: BNGPoint, m: number): BNGPoint => [p[0] - SUN[0] * m, p[1] - SUN[1] * m];

/** The ground in the shade of something standing on `ring`. */
export const shadowOf = (ring: BNGPoint[], heightM: number) => hull([...ring, ...ring.map((p) => away(p, heightM * SHADOW))]);

export function drawTree(d: Drawing, at: BNGPoint, r: number, seed: string | number) {
  once(d, `tree ${seed} ${at[0].toFixed(2)} ${at[1].toFixed(2)} ${r.toFixed(2)}`, (own) => paintTree(own, at, r, seed));
}

function paintTree(d: Drawing, at: BNGPoint, r: number, seed: string | number) {
  const second = chance(seed, 80) < 0.38;
  const role = (name: "treeDark" | "tree" | "treeLight"): Role => (second ? `${name}2` : name);
  put(d, "shadow", blob(away(at, r * 0.75), r * 1.02, seed));
  put(d, role("treeDark"), blob(at, r, seed));
  put(d, role("tree"), blob(away(at, -r * 0.12), r * 0.82, seed, 9));
  // Clumps of leaves catching the sun.
  const clumps = Math.round(3 + r);
  for (let i = 0; i < clumps; i++) {
    const a = (i / clumps) * Math.PI * 2 + chance(seed, 81) * 6;
    const reach = r * (0.2 + 0.3 * chance(seed, 82 + i));
    put(d, role("treeLight"), blob(away([at[0] + Math.cos(a) * reach, at[1] + Math.sin(a) * reach], -r * 0.2), r * (0.15 + 0.1 * chance(seed, 95 + i)), i, 4));
  }
}

/** A clipped hedge between two points. */
export function drawHedge(d: Drawing, from: BNGPoint, to: BNGPoint, thick: number, seed: string) {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (len < 0.8) return;
  const [ux, uy] = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
  const n = Math.max(2, Math.round(len / 0.9));
  const edge = (side: 1 | -1, scale: number) =>
    Array.from({ length: n + 1 }, (_, i): BNGPoint => {
      const t = (i / n) * len;
      const o = side * (thick / 2) * scale * (0.82 + 0.36 * chance(seed, i * 2 + (side > 0 ? 0 : 1)));
      return [from[0] + ux * t - uy * o, from[1] + uy * t + ux * o];
    });
  const ring = [...edge(1, 1), ...edge(-1, 1).reverse()];
  put(d, "shadow", ring.map((p) => away(p, 0.55)));
  put(d, "hedge", ring);
  put(d, "hedgeLight", [...edge(1, 0.45), ...edge(-1, 0.45).reverse()].map((p) => away(p, -0.12)));
}

const toneOf = (slope: P3[], sun: [number, number]): Tone => {
  const [x, y] = facing(slope);
  return Math.round((x * sun[0] + y * sun[1] + 1) * 2) as Tone;
};

export function drawPlot(d: Drawing, p: PlacedPlot, spaces: number) {
  // Two corners and the depth pin a plot down: it is always a rectangle.
  const [a, b, c] = p.plotBng;
  const where = [a, b, c].map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(" ");
  once(d, `${p.id} ${p.houseType} ${p.blockId} ${p.blockPosition}/${p.blockSize} ${p.garageBng ? "g" : ""}${spaces} ${where}`, (own) => paintPlot(own, p, spaces));
}

function paintPlot(d: Drawing, p: PlacedPlot, spaces: number) {
  const f = furnish(p, spaces);
  const { at, widthM: w, depthM, houseFrontM: hf, houseBackM: hb } = f.frame;
  const rect = (role: Role, x0: number, x1: number, y0: number, y1: number) => put(d, role, [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]);
  const line = (role: Role, x0: number, y0: number, x1: number, y1: number) => put(d, role, [at(x0, y0), at(x1, y1)]);
  const first = p.blockPosition === 0;
  const last = p.blockPosition === p.blockSize - 1;

  // --- In front
  put(d, "front", [at(0, 0), at(w, 0), at(w, hf), at(0, hf)]);
  rect("drive", f.drive.from, f.drive.to, 0, hf);
  for (let y = 0.5; y < hf && !d.coarse; y += 0.5) line("driveJoints", f.drive.from, y, f.drive.to, y);
  for (let i = 1; i < f.bays; i++) line("plotLine", f.drive.from + (i * (f.drive.to - f.drive.from)) / f.bays, 0.4, f.drive.from + (i * (f.drive.to - f.drive.from)) / f.bays, hf - 0.4);
  const bare: [number, number] = f.drive.from > 0.01 ? [0, f.drive.from] : [f.drive.to, w];
  if (f.pathX !== null) {
    rect("path", f.pathX, f.pathX + 1, 0, hf);
    const [g0, g1] = f.drive.from > 0.01 ? [bare[0], f.pathX] : [f.pathX + 1, bare[1]];
    if (g1 - g0 > 0.7) {
      rect("bed", g0 + 0.1, g1 - 0.1, hf - 0.9, hf - 0.1);
      drawHedge(d, at(g0 + 0.2, 0.45), at(g1 - 0.1, 0.45), 0.6, `${p.id}h`);
      if (g1 - g0 > 1.4) drawBush(d, at((g0 + g1) / 2, hf * 0.55), 0.55, `${p.id}f`);
    }
  } else if (bare[1] - bare[0] > 0.3) drawHedge(d, at((bare[0] + bare[1]) / 2, 0.5), at((bare[0] + bare[1]) / 2, hf - 0.4), Math.min(0.7, (bare[1] - bare[0]) * 0.8), `${p.id}h`);

  // --- Behind
  if (depthM - hb > 1) {
    rect("lawn", 0, w, hb, depthM);
    const patio = Math.min(2.6, (depthM - hb) * 0.3);
    rect("patio", 0.15, w - 0.15, hb, hb + patio);
    for (let x = 0.75; x < w - 0.2 && !d.coarse; x += 0.6) line("patioJoints", x, hb, x, hb + patio);
    for (let y = 0.6; y < patio && !d.coarse; y += 0.6) line("patioJoints", 0.15, hb + y, w - 0.15, hb + y);
    // Each fence is drawn once: by the home on its left, or by the first in the row.
    if (first) line("fence", 0, hb, 0, depthM);
    line("fence", w, hb, w, depthM);
    if (f.hedged) drawHedge(d, at(0.1, depthM - 0.45), at(w - 0.1, depthM - 0.45), 0.8, `${p.id}b`);
    else line("fence", 0, depthM, w, depthM);
    const side = chance(p.id, 57) < 0.5 ? 0.45 : w - 0.45;
    for (let i = 0; i < 3; i++) if (chance(p.id, 60 + i) < 0.7) drawBush(d, at(side, hb + patio + 0.9 + i * 1.5), 0.32 + 0.25 * chance(p.id, 64 + i), `${p.id}s${i}`);
  }
  if (f.table) {
    const c = at(f.table.x, f.table.y);
    put(d, "shadow", ring(away(c, 0.7), 1.05, 8));
    put(d, "table", ring(c, 1.15, 10));
    put(d, "parasol", ring(c, 0.95, 8));
  }
  if (f.shed) {
    const { x, y } = f.shed;
    put(d, "shadow", shadowOf([at(x, y), at(x + 2, y), at(x + 2, y + 1.6), at(x, y + 1.6)], 2));
    rect("shed", x, x + 2, y, y + 1.6);
    line("shedRidge", x, y + 0.8, x + 2, y + 0.8);
  }

  // --- The house
  const tall = rules.STOREYS[p.houseType] * 2.7;
  put(d, "shadow", shadowOf(p.footprintBng, tall));
  const key = homeKey(p);
  const paintRoof = (roof: Roof, ox: number, oy: number, sun: [number, number]) => {
    const g = (q: P3) => at(ox + q[0], oy + q[1]);
    for (const s of roof.slopes) put(d, `roof-${key}-${toneOf(s, sun)}`, s.map(g));
    for (const [a, b] of roof.lines) put(d, "ridge", [g(a), g(b)]);
    // Rows of tiles on the two main slopes.
    for (const [e0, e1, r1, r0] of d.coarse ? [] : roof.slopes.filter((s) => s.length === 4)) {
      const rows = Math.floor(Math.hypot(e0[0] - r0[0], e0[1] - r0[1]) / 0.42);
      for (let i = 1; i < rows; i++) {
        const t = i / rows;
        put(d, "tiles", [g([e0[0] + (r0[0] - e0[0]) * t, e0[1] + (r0[1] - e0[1]) * t, 0]), g([e1[0] + (r1[0] - e1[0]) * t, e1[1] + (r1[1] - e1[1]) * t, 0])]);
      }
    }
    if (roof.panels) {
      const [a, b, c, e] = roof.panels;
      put(d, "panels", roof.panels.map(g));
      const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.1));
      const mix = (p0: P3, p1: P3, t: number): P3 => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, 0];
      for (let i = 1; i < n; i++) put(d, "panelLines", [g(mix(a, b, i / n)), g(mix(e, c, i / n))]);
      put(d, "panelLines", [g(mix(a, e, 0.5)), g(mix(b, c, 0.5))]);
    }
    if (roof.chimney) {
      const { x, y } = roof.chimney;
      put(d, "shadow", shadowOf([g([x - 0.3, y - 0.45, 0]), g([x + 0.3, y + 0.45, 0])], 1.5));
      put(d, "chimney", [g([x - 0.32, y - 0.45, 0]), g([x + 0.32, y - 0.45, 0]), g([x + 0.32, y + 0.45, 0]), g([x - 0.32, y + 0.45, 0])]);
    }
  };
  const sun = sunIn(f.frame);
  paintRoof(f.roof, 0, hf, sun);
  put(d, "eaves", p.footprintBng);
  if (p.garageBng) {
    const [g0, g1, , g3] = p.garageBng;
    const gw = Math.hypot(g1[0] - g0[0], g1[1] - g0[1]);
    const gd = Math.hypot(g3[0] - g0[0], g3[1] - g0[1]);
    put(d, "shadow", shadowOf(p.garageBng, 2.6));
    paintRoof(garageRoof(gw, gd), w - gw, hf, sun);
    put(d, "eaves", p.garageBng);
  }

  for (const c of f.cars) drawCar(d, (x, y) => at(c.x + x, c.y + (c.noseIn ? y : -y)), c.paint);
  for (const t of f.trees) drawTree(d, at(t.x, t.y), t.r, `${p.id}t`);
  if (last || p.blockSize === 1) line("plotLine", w, 0, w, hf);
  line("plotLine", 0, 0, 0, hf);
}

const ring = ([x, y]: BNGPoint, r: number, n: number): BNGPoint[] => Array.from({ length: n }, (_, i): BNGPoint => [x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]);

function drawBush(d: Drawing, at: BNGPoint, r: number, seed: string) {
  if (d.coarse) return;
  put(d, "bushShadow", blob(away(at, 0.35), r, seed, 5));
  put(d, "bush", blob(at, r, seed, 5));
  put(d, "hedgeLight", blob(away(at, -r * 0.25), r * 0.5, seed, 4));
}

/** A car from above, 4.4 m by 1.8 m, nose towards +y. */
function drawCar(d: Drawing, at: (x: number, y: number) => BNGPoint, paint: number) {
  const both = (half: [number, number][]) => [...half.map(([x, y]) => at(x, y)), ...half.reverse().map(([x, y]) => at(-x, y))];
  const body = both([[0.62, 2.2], [0.8, 2.02], [0.88, 1.4], [0.9, -1.5], [0.82, -2.05], [0.66, -2.2]]);
  put(d, "shadow", body.map((p) => away(p, 0.6)));
  put(d, `car${paint}`, body);
  put(d, "carGlass", both([[0.6, 0.98], [0.76, 0.6], [0.76, -1.35], [0.62, -1.78]]));
  put(d, `carTop${paint}`, both([[0.56, 0.32], [0.62, 0.1], [0.62, -1.1], [0.56, -1.28]]));
}
