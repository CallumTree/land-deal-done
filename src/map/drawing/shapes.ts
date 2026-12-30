// What a site drawing is made of. Every part has a role ("lawn", "kerb"),
// and a style says how each role is painted, so the same drawing can be a
// colour plan or a black-and-white one, on the map or in print.

import type { BNGPoint } from "@/engine/types";

/** Roofs are coloured by the size of home, the same as everywhere else. */
export const HOME_KEYS = ["2", "3", "4", "5", "bungalow"] as const;
export type HomeKey = (typeof HOME_KEYS)[number];
/** How much sun a slope gets: 0 faces away, 4 faces it. */
export type Tone = 0 | 1 | 2 | 3 | 4;
const TONES: Tone[] = [0, 1, 2, 3, 4];
export const CAR_PAINTS = 5;

export type Role =
  | "ground" | "tufts" | "green" | "mown" | "greenPath"
  | "pavement" | "kerb" | "lit" | "road" | "broken" | "roadMarks"
  | "lawn" | "front" | "drive" | "driveJoints" | "path" | "patio" | "patioJoints" | "bed" | "plotLine" | "fence"
  | "shadow" | "bushShadow" | "bush" | "hedge" | "hedgeLight" | "shed" | "shedRidge" | "table" | "parasol"
  | `car${number}` | "carGlass" | `carTop${number}`
  | `roof-${HomeKey}-${Tone}` | "tiles" | "panels" | "panelLines" | "ridge" | "eaves" | "chimney"
  | "treeDark" | "tree" | "treeLight" | "treeDark2" | "tree2" | "treeLight2";

interface RoleRule {
  /** Metres per pixel past which it is too small to be worth drawing. */
  upTo?: number;
  /** A line rather than an area. */
  open?: boolean;
  /** Drawn with soft curves through its points. */
  soft?: boolean;
}

const FINE = { upTo: 0.13 };
const roofs = HOME_KEYS.flatMap((k) => TONES.map((t) => [`roof-${k}-${t}`, {}] as const));
const cars = Array.from({ length: CAR_PAINTS }, (_, i) => [`car${i}`, { upTo: 0.6 }] as const);
const carTops = Array.from({ length: CAR_PAINTS }, (_, i) => [`carTop${i}`, { upTo: 0.3 }] as const);

/** Every role, in the order they go down on the paper. */
export const ROLES = new Map<Role, RoleRule>([
  ["ground", {}],
  ["tufts", { ...FINE, open: true }],
  ["green", {}],
  ["mown", { upTo: 0.6 }],
  ["greenPath", { upTo: 0.8 }],
  ["pavement", {}],
  ["kerb", { upTo: 0.5 }],
  ["lit", {}],
  ["road", {}],
  ["broken", {}],
  ["roadMarks", { upTo: 0.3, open: true }],
  ["lawn", {}],
  ["front", {}],
  ["drive", {}],
  ["driveJoints", { ...FINE, open: true }],
  ["path", { upTo: 0.6 }],
  ["patio", { upTo: 0.8 }],
  ["patioJoints", { ...FINE, open: true }],
  ["bed", { upTo: 0.4 }],
  ["plotLine", { open: true }],
  ["fence", { upTo: 0.6, open: true }],
  ["shadow", {}],
  ["bushShadow", { upTo: 0.26 }],
  ["hedge", { upTo: 0.6, soft: true }],
  ["bush", { upTo: 0.26, soft: true }],
  ["hedgeLight", { upTo: 0.2, soft: true }],
  ["shed", { upTo: 0.4 }],
  ["shedRidge", { ...FINE, open: true }],
  ["table", { upTo: 0.2, soft: true }],
  ["parasol", { upTo: 0.3 }],
  ...cars,
  ["carGlass", { upTo: 0.3 }],
  ...carTops,
  ...roofs,
  ["tiles", { upTo: 0.11, open: true }],
  ["panels", { upTo: 0.5 }],
  ["panelLines", { upTo: 0.1, open: true }],
  ["ridge", { upTo: 0.5, open: true }],
  ["eaves", { upTo: 0.8 }],
  ["chimney", { upTo: 0.35 }],
  ["treeDark", { soft: true }],
  ["tree", { soft: true }],
  ["treeLight", { upTo: 0.5, soft: true }],
  ["treeDark2", { soft: true }],
  ["tree2", { soft: true }],
  ["treeLight2", { upTo: 0.5, soft: true }],
] as [Role, RoleRule][]);

/** Words on the drawing: plot numbers and what a piece of land is. */
export interface Label {
  at: BNGPoint;
  text: string;
  /** Height of the capitals on the ground, m. */
  sizeM: number;
  kind: "plot" | "detail" | "land";
  upTo: number;
}

export interface Drawing {
  shapes: Map<Role, BNGPoint[][]>;
  labels: Label[];
  /** Leave out what is too small to see from where the whole site fits: used while something is being dragged. */
  coarse?: boolean;
  /** Adds what can only be seen close up. Run once, the first time somebody looks that close. */
  closeUp?: () => void;
}

/** Metres per pixel at which `closeUp` is wanted. */
export const CLOSE_UP = 0.13;

export const newDrawing = (): Drawing => ({ shapes: new Map(), labels: [] });

export function put(d: Drawing, role: Role, points: BNGPoint[]) {
  if (points.length < 2) return;
  const had = d.shapes.get(role);
  if (had) had.push(points);
  else d.shapes.set(role, [points]);
}

const kept = new Map<string, Drawing["shapes"]>();
const KEEP = 3000;

/**
 * Draws one thing, or puts back what was drawn for it last time. Most of a
 * site stays exactly where it is from one moment of a drag to the next.
 * `key` has to say everything that changes how it looks.
 */
export function once(d: Drawing, key: string, draw: (d: Drawing) => void) {
  const k = d.coarse ? `${key}~` : key;
  let shapes = kept.get(k);
  if (!shapes) {
    const own: Drawing = { ...newDrawing(), coarse: d.coarse };
    draw(own);
    shapes = own.shapes;
    if (kept.size >= KEEP) kept.clear();
    kept.set(k, shapes);
  }
  for (const [role, list] of shapes) {
    const had = d.shapes.get(role);
    if (had) for (const points of list) had.push(points);
    else d.shapes.set(role, [...list]);
  }
}

/** The same number, 0 to 1, every time for the same thing: nothing flickers when the drawing is made again. */
export function chance(id: string | number, salt: number): number {
  let h = 2166136261 ^ Math.imul(salt + 1, 0x9e3779b1);
  if (typeof id === "number") h = Math.imul(h ^ id, 16777619);
  else for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Both a canvas and an SVG path can be written this way. */
export interface Pen {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
}

/**
 * Draws shapes with north up the page, measured from `origin` (its top
 * left). A closed shape ends with a line back to its start, never
 * closePath: Chrome is very slow at that on a path this big, and it was the
 * slowest single step of a drag.
 */
export function trace(pen: Pen, role: Role, shapes: BNGPoint[][], origin: BNGPoint) {
  const { open, soft } = ROLES.get(role) ?? {};
  const [ox, oy] = origin;
  for (const pts of shapes) {
    const n = pts.length;
    if (soft && !open && n > 2) {
      const mid = (i: number): [number, number] => {
        const [p, q] = [pts[i % n], pts[(i + 1) % n]];
        return [(p[0] + q[0]) / 2 - ox, oy - (p[1] + q[1]) / 2];
      };
      pen.moveTo(...mid(n - 1));
      for (let i = 0; i < n; i++) pen.quadraticCurveTo(pts[i][0] - ox, oy - pts[i][1], ...mid(i));
    } else {
      pen.moveTo(pts[0][0] - ox, oy - pts[0][1]);
      for (let i = 1; i < n; i++) pen.lineTo(pts[i][0] - ox, oy - pts[i][1]);
      if (!open) pen.lineTo(pts[0][0] - ox, oy - pts[0][1]);
    }
  }
}
