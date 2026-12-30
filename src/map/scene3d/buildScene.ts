// Stands the site up in 3D from the same furnishings as the plan: the same
// roofs, cars, trees and fences in the same places. Only reads the layout.
//
// Sizes off the ground (storey heights, windows, trees) are how such homes
// usually look. The engine knows a home's footprint and storeys, no more.

import * as THREE from "three";
import * as rules from "@/engine/rules";
import type { BNGPoint, BNGPolygon, LayoutResult, PlacedPlot } from "@/engine/types";
import { mix } from "../drawing/colour";
import { furnish, homeKey, type Furniture } from "../drawing/homes";
import { treesOn, type ClearLand } from "../drawing/land";
import { garageRoof, type P3, type Roof } from "../drawing/roof";
import { pathAt, pathLength, distanceToPath } from "@/engine/roadPath";
import { chance } from "../drawing/shapes";
import { spacesEach } from "../drawing/siteDrawing";
import { homeRoof, type MapPalette } from "../palette";
import { frontOf, travelTo } from "../drawing/arrival";
import { bngToScene, type SceneOrigin } from "./coords";
import type { When } from "./rise";
import type { Terrain } from "./terrain";

const STOREY_M = 2.7;
const GARAGE_M = 2.4;
const FENCE_M = 1.8;

/** Where something is, and the height of the ground it stands on when that isn't 0: already in its height, but kept so the land can rise under it. */
type V3 = [number, number, number, number?];

/** Triangles with a colour at each corner, and optionally where they sit on a repeating texture. */
class Mesh {
  /** `now` is when whatever is being built rises and lights up, shared by every mesh. */
  constructor(private readonly now: { when: When }) {}
  readonly at: number[] = [];
  readonly when: number[] = [];
  readonly colour: number[] = [];
  readonly uv: number[] = [];
  private readonly seen = new Map<string, V3>();

  private rgb(hex: string): V3 {
    let c = this.seen.get(hex);
    if (!c) {
      // Corner colours are read as light, not as screen colours.
      const { r, g, b } = new THREE.Color(hex);
      this.seen.set(hex, (c = [r, g, b]));
    }
    return c;
  }
  /**
   * A flat shape with its points in order. `inside` is any point behind it:
   * the light has to know which side is out, or things fall into their own
   * shadow. `shades` darkens each corner.
   */
  face(points: V3[], hex: string, inside: V3, { shades, uv }: { shades?: number[]; uv?: [number, number][] } = {}) {
    const [p, q, r] = points;
    const [ax, ay, az] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const [bx, by, bz] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const out = (ay * bz - az * by) * (p[0] - inside[0]) + (az * bx - ax * bz) * (p[1] - inside[1]) + (ax * by - ay * bx) * (p[2] - inside[2]);
    const c = this.rgb(hex);
    for (let i = 1; i < points.length - 1; i++)
      for (const k of out >= 0 ? [0, i, i + 1] : [0, i + 1, i]) {
        const [x, y, z, base = 0] = points[k];
        this.at.push(x, y, z);
        this.when.push(this.now.when[0], this.now.when[1], base);
        const s = shades?.[k] ?? 1;
        this.colour.push(c[0] * s, c[1] * s, c[2] * s);
        this.uv.push(...(uv?.[k] ?? [0, 0]));
      }
  }
  build(): THREE.BufferGeometry | null {
    if (this.at.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("when", new THREE.Float32BufferAttribute(this.when, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** Something there are many of: where each one stands and what colour it is. */
export interface Copies {
  matrices: THREE.Matrix4[];
  colours: THREE.Color[];
  whens: When[];
  /** Height of the ground under each. */
  bases: number[];
}
const none = (): Copies => ({ matrices: [], colours: [], whens: [], bases: [] });

export interface Scene {
  walls: THREE.BufferGeometry | null;
  /** Walls in brick rather than render. */
  brick: THREE.BufferGeometry | null;
  /** Doors, windows and other things flat on a wall. */
  openings: THREE.BufferGeometry | null;
  fences: THREE.BufferGeometry | null;
  roofs: THREE.BufferGeometry | null;
  /** Hedges, sheds, porches, chimneys. */
  extras: THREE.BufferGeometry | null;
  siteLine: THREE.BufferGeometry | null;
  /** After dark: windows with somebody home, and the heads of the street lamps. */
  lights: THREE.BufferGeometry | null;
  /** After dark: the pool of light under each lamp. */
  pools: Copies;
  cars: Copies;
  crowns: Copies;
  trunks: Copies;
}

/** Render first, then brick. */
const WALLS = ["#f3eee4", "#efe6d6", "#f6f3ec", "#e0c3a0", "#cf8f74", "#bb7660"];
const FIRST_BRICK = 3;
const FRAME = "#fbfaf7";
const GLASS = "#33444f";
/** A lit window: lamps aren't all the same white. */
const LIT = ["#ffc680", "#ffd59c", "#ffe3bb", "#ffb866"];
const POOL_M = 8.5;
const DOORS = ["#2f4a3f", "#3a3f45", "#7c2f2a", "#5a6b74", "#d8d3c6"];

export function buildScene(layout: LayoutResult | null, boundary: BNGPolygon, origin: SceneOrigin, c: MapPalette, zones: ClearLand[], dark: boolean, land: Terrain): Scene {
  const now: { when: When } = { when: [0, 0, 0] };
  const walls = new Mesh(now);
  const roofs = new Mesh(now);
  const extras = new Mesh(now);
  const brick = new Mesh(now);
  const openings = new Mesh(now);
  const fences = new Mesh(now);
  const lights = new Mesh(now);
  const scene: Scene = { walls: null, brick: null, openings: null, fences: null, roofs: null, extras: null, siteLine: ribbon(boundary, origin, c.siteLine, land), lights: null, pools: none(), cars: none(), crowns: none(), trunks: none() };
  const dim = (hex: string) => (dark ? mix(hex, "#0e171c", 0.22) : hex);
  if (layout) {
    const spaces = spacesEach(layout);
    // Out from the entrance, along the roads.
    const { to, furthest } = travelTo(layout, null);
    const next = (at: BNGPoint) => (now.when = [Math.min(1, to(at) / furthest), Math.min(1, to(at) / furthest), 0]);
    /** Whatever has been put out since the last one goes up with it. */
    const together = () => {
      for (const c of [scene.cars, scene.crowns, scene.trunks, scene.pools]) while (c.whens.length < c.matrices.length) c.whens.push([now.when[0], now.when[1], c.bases[c.whens.length] ?? 0]);
    };
    layout.plots.forEach((p, i) => {
      next(frontOf(p));
      standUp(p, furnish(p, spaces), { walls, brick, openings, fences, roofs, extras, lights: dark ? lights : null, scene, origin, c, dim, now, level: land.built, pad: land.levels ? land.levels.homes[i].pad - land.levels.datum : land.built(frontOf(p)) });
      together();
    });
    for (const w of land.levels?.walls ?? []) {
      next(w.a);
      retain(extras, w, land.built, origin, dim("#9a9288"));
    }
    const like = layout.roads[0];
    if (layout.plots.length > 0) {
      const roads = { lines: layout.roads.map((r) => r.centerlineBng), widthM: like?.widthM ?? rules.ROAD_WIDTH_M, pavementM: like?.pavementWidthM ?? rules.PAVEMENT_WIDTH_M };
      for (const t of treesOn(layout, roads, boundary, zones)) {
        next(t.at);
        plant(scene, t.at, t.r, t.seed, origin, dim, land.built(t.at));
        together();
      }
      if (dark)
        for (const l of lampsOn(roads)) {
          next(l.at);
          standLamp(scene, extras, lights, l, origin, land.built(l.at));
          together();
        }
    }
  }
  scene.walls = walls.build();
  scene.roofs = roofs.build();
  scene.extras = extras.build();
  scene.brick = brick.build();
  scene.openings = openings.build();
  scene.fences = fences.build();
  scene.lights = lights.build();
  return scene;
}

interface Kit {
  walls: Mesh;
  brick: Mesh;
  openings: Mesh;
  fences: Mesh;
  roofs: Mesh;
  extras: Mesh;
  /** Null by day. */
  lights: Mesh | null;
  scene: Scene;
  origin: SceneOrigin;
  c: MapPalette;
  dim: (hex: string) => string;
  now: { when: When };
  /** The finished ground anywhere, and right round this house. */
  level: (p: BNGPoint) => number;
  pad: number;
}

function standUp(p: PlacedPlot, f: Furniture, { walls, brick, openings, fences, roofs, extras, lights, scene, origin, c, dim, now, level, pad }: Kit) {
  const { frame, roof } = f;
  const hf = frame.houseFrontM;
  /** The plot's own metres, and height, to the scene. */
  const toHouse = (x: number, y: number, z: number): V3 => {
    const [sx, sz] = bngToScene(frame.at(x, y), origin);
    return [sx, z + pad, sz, pad];
  };
  /** The same for the garden and drive, which follow the ground. */
  const on = (x: number, y: number, z: number): V3 => {
    const p = frame.at(x, y);
    const [sx, sz] = bngToScene(p, origin);
    // Just inside the plot, or a fence would stand on next door's level.
    const base = level(frame.at(Math.max(0.05, Math.min(frame.widthM - 0.05, x)), Math.max(0.05, Math.min(frame.depthM - 0.05, y))));
    return [sx, z + base, sz, base];
  };
  /** The same for one thing that stands level in the garden. */
  const flatAt = (cx: number, cy: number) => {
    const base = on(cx, cy, 0)[3]!;
    return (x: number, y: number, z: number): V3 => {
      const [sx, sz] = bngToScene(frame.at(x, y), origin);
      return [sx, z + base, sz, base];
    };
  };
  const block = (m: Mesh, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: string, to: (x: number, y: number, z: number) => V3 = toHouse) => {
    const ring: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const inside = to((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % 4];
      m.face([to(ax, ay, z0), to(bx, by, z0), to(bx, by, z1), to(ax, ay, z1)], hex, inside);
    });
    m.face(ring.map(([x, y]) => to(x, y, z1)), hex, inside);
  };

  const to = toHouse;
  const finish = Math.floor(chance(p.blockId, 70) * WALLS.length);
  const wall = dim(WALLS[finish]);
  const face = finish >= FIRST_BRICK ? brick : walls;
  const tile = dim(homeRoof(c, homeKey(p)));
  /** Somewhere inside the house, or the garage beside it. */
  const middle = (ox: number) => to(ox + (ox > 0 ? 1.7 : frame.houseWidthM / 2), hf + (ox > 0 ? 3 : (frame.houseBackM - hf) / 2), 1.5);
  const cover = (r: Roof, ox: number, eaves: number, hex: string) => {
    const g = (q: P3): V3 => to(ox + q[0], hf + q[1], eaves + q[2]);
    for (const s of r.slopes) {
      // Tiles run along the eaves, so measure up and along each slope from its first edge.
      const along = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) || 1;
      const [ux, uy] = [(s[1][0] - s[0][0]) / along, (s[1][1] - s[0][1]) / along];
      const uv = s.map(([x, y, z]): [number, number] => [(x - s[0][0]) * ux + (y - s[0][1]) * uy, Math.hypot(Math.abs((x - s[0][0]) * uy - (y - s[0][1]) * ux), z - s[0][2])]);
      const under = to(ox + s[0][0], hf + s[0][1], -50);
      roofs.face(s.map(g), hex, under, { uv });
      // The board under the eaves gives the roof an edge.
      const [a, b] = s;
      if (Math.abs(a[2] - b[2]) < 0.01) walls.face([g(a), g(b), g([b[0], b[1], b[2] - 0.2]), g([a[0], a[1], a[2] - 0.2])], dim(FRAME), middle(ox));
    }
    for (const s of r.gables) {
      const across = (q: P3): [number, number] => [Math.hypot(q[0] - s[0][0], q[1] - s[0][1]), eaves + q[2]];
      face.face(s.map(g), wall, middle(ox), { uv: s.map(across) });
    }
  };

  // --- Walls, darker towards the ground so the house sits on it
  const w = frame.houseWidthM;
  const d = frame.houseBackM - hf;
  const eaves = rules.STOREYS[p.houseType] * STOREY_M - 0.2;
  const shell = (x0: number, x1: number, depth: number, top: number) => {
    const ring: [number, number][] = [[x0, hf], [x1, hf], [x1, hf + depth], [x0, hf + depth]];
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % 4];
      const long = Math.hypot(bx - ax, by - ay);
      face.face([to(ax, ay, 0), to(bx, by, 0), to(bx, by, top), to(ax, ay, top)], wall, to((x0 + x1) / 2, hf + depth / 2, top / 2), { shades: [0.86, 0.86, 1, 1], uv: [[0, 0], [long, 0], [long, top], [0, top]] });
    });
  };
  shell(0, w, d, eaves);
  cover(roof, 0, eaves, tile);

  // --- Windows and doors. `out` is just proud of the wall it's on.
  const pane = (x0: number, x1: number, y: number, z0: number, z1: number, hex: string, on: Mesh = openings) => on.face([to(x0, y, z0), to(x1, y, z0), to(x1, y, z1), to(x0, y, z1)], hex, middle(x0 >= frame.houseWidthM ? frame.houseWidthM : 0));
  const windowAt = (mid: number, wide: number, z0: number, tall: number, back: boolean, panes = 2) => {
    const y = back ? hf + d + 0.03 : hf - 0.03;
    const step = back ? 0.02 : -0.02;
    pane(mid - wide / 2, mid + wide / 2, y, z0, z0 + tall, dim(FRAME));
    const bar = 0.07;
    const each = (wide - bar * (panes + 1)) / panes;
    // More people are downstairs than up.
    const home = lights !== null && chance(p.id, 200 + Math.round(mid * 7 + z0 * 31 + (back ? 500 : 0))) < (z0 < STOREY_M ? 0.62 : 0.4);
    const glow = LIT[Math.floor(chance(p.id, 300 + Math.round(mid * 5 + z0 * 17)) * LIT.length)];
    // Nobody in a street puts the lights on in order.
    const plot = now.when;
    now.when = [plot[0], plot[1] * 0.7 + 0.3 * chance(p.id, 400 + Math.round(mid * 3 + z0 * 23 + (back ? 500 : 0))), 0];
    for (let i = 0; i < panes; i++) {
      const x0 = mid - wide / 2 + bar + i * (each + bar);
      pane(x0, x0 + each, y + step, z0 + bar, z0 + tall - bar, home ? glow : dim(GLASS), home ? lights : openings);
    }
    now.when = plot;
  };
  // The door is beside the path when there is one, else beside the wall the neighbour shares.
  const doorX = f.pathX !== null ? Math.max(0.8, Math.min(w - 0.8, f.pathX + 0.5)) : f.drive.from > 0.01 ? 0.85 : w - 0.85;
  const doorLeft = doorX < w / 2;
  const [r0, r1] = doorLeft ? [doorX + 0.8, w - 0.45] : [0.45, doorX - 0.8];
  pane(doorX - 0.52, doorX + 0.52, hf - 0.03, 0, 2.15, dim(FRAME));
  pane(doorX - 0.44, doorX + 0.44, hf - 0.05, 0.05, 2.08, dim(DOORS[Math.floor(chance(p.id, 71) * DOORS.length)]));
  block(extras, doorX - 0.75, doorX + 0.75, hf - 0.75, hf, 2.35, 2.47, dim("#4b5358"));
  const room = r1 - r0;
  if (p.houseType === "3-bed-bungalow") {
    const n = Math.max(1, Math.floor(room / 2.6));
    for (let i = 0; i < n; i++) windowAt(r0 + (room * (i + 0.5)) / n, Math.min(1.7, room / n - 0.5), 0.95, 1.2, false);
    windowAt(w * 0.3, 2.4, 0.1, 2.05, true, 3);
    windowAt(w * 0.72, 1.5, 0.95, 1.2, true);
  } else {
    if (room > 1) windowAt((r0 + r1) / 2, Math.min(2.1, room - 0.3), 0.85, 1.35, false, 3);
    const up = w > 7 ? 3 : 2;
    for (let i = 0; i < up; i++) {
      windowAt((w * (i + 0.5)) / up, Math.min(1.25, w / up - 0.7), STOREY_M + 0.85, 1.15, false);
      windowAt((w * (i + 0.5)) / up, Math.min(1.25, w / up - 0.7), STOREY_M + 0.85, 1.15, true);
    }
    windowAt(w * 0.36, Math.min(2.4, w * 0.45), 0.08, 2.08, true, 2);
    windowAt(w * 0.79, Math.min(1.2, w * 0.24), 1.05, 1.05, true, 1);
  }
  if (roof.chimney) {
    const { x, y, z } = roof.chimney;
    block(extras, x - 0.32, x + 0.32, hf + y - 0.45, hf + y + 0.45, eaves + z - 0.9, eaves + z + 0.95, dim("#a8604a"));
    for (const s of [-0.2, 0.2]) block(extras, x - 0.1, x + 0.1, hf + y + s - 0.1, hf + y + s + 0.1, eaves + z + 0.95, eaves + z + 1.25, dim("#c98a66"));
  }
  if (roof.panels) extras.face(roof.panels.map(([x, y, z]) => to(x, hf + y, eaves + z + 0.04)), "#1b2833", middle(0));

  if (p.garageBng) {
    const [g0, g1, , g3] = p.garageBng;
    const gw = Math.hypot(g1[0] - g0[0], g1[1] - g0[1]);
    const gd = Math.hypot(g3[0] - g0[0], g3[1] - g0[1]);
    shell(w, w + gw, gd, GARAGE_M);
    cover(garageRoof(gw, gd), w, GARAGE_M, tile);
    pane(w + gw / 2 - 1.25, w + gw / 2 + 1.25, hf - 0.03, 0, 2.15, dim("#e9e7e1"));
    for (let i = 1; i < 5; i++) pane(w + gw / 2 - 1.25, w + gw / 2 + 1.25, hf - 0.05, i * 0.43, i * 0.43 + 0.04, dim("#b9b6ae"));
  }

  // --- The garden
  const { widthM, depthM, houseBackM: hb } = frame;
  const timber = dim(mix("#c9ac86", "#ad8f6c", chance(p.id, 72)));
  /** A close-boarded fence: two faces and a capping rail. */
  const run = (x0: number, y0: number, x1: number, y1: number) => {
    const t = 0.04;
    const long = Math.hypot(x1 - x0, y1 - y0);
    const [ox, oy] = x0 === x1 ? [t, 0] : [0, t];
    for (const s of [-1, 1])
      fences.face([on(x0 + ox * s, y0 + oy * s, 0), on(x1 + ox * s, y1 + oy * s, 0), on(x1 + ox * s, y1 + oy * s, FENCE_M), on(x0 + ox * s, y0 + oy * s, FENCE_M)], timber, on((x0 + x1) / 2, (y0 + y1) / 2, 1), { shades: [0.8, 0.8, 1, 1], uv: [[0, 0], [long, 0], [long, 1], [0, 1]] });
    block(extras, x0 - ox * 1.6, x1 + ox * 1.6, y0 - oy * 1.6, y1 + oy * 1.6, FENCE_M - 0.02, FENCE_M + 0.04, timber, on);
  };
  const hedge = (x0: number, x1: number, y0: number, y1: number, tall: number) => block(extras, x0, x1, y0, y1, 0, tall, dim("#5d8a47"), on);
  if (depthM - hb > 1) {
    if (p.blockPosition === 0) run(0, hb, 0, depthM);
    run(widthM, hb, widthM, depthM);
    if (f.hedged) hedge(0.1, widthM - 0.1, depthM - 0.8, depthM - 0.1, 1.7);
    else run(0, depthM, widthM, depthM);
  }
  if (f.pathX !== null) {
    const [b0, b1] = f.drive.from > 0.01 ? [0, f.pathX] : [f.pathX + 1, widthM];
    if (b1 - b0 > 0.7) hedge(b0 + 0.2, b1 - 0.1, 0.2, 0.75, 0.8);
  }
  if (f.shed) {
    const { x, y } = f.shed;
    const to = flatAt(x + 1, y + 0.8);
    block(extras, x, x + 2, y, y + 1.6, 0, 1.9, dim("#a98c69"), to);
    extras.face([to(x - 0.1, y - 0.1, 1.85), to(x + 2.1, y - 0.1, 1.85), to(x + 2.1, y + 0.8, 2.3), to(x - 0.1, y + 0.8, 2.3)], dim("#5b5148"), to(x + 1, y + 0.8, 0));
    extras.face([to(x - 0.1, y + 1.7, 1.85), to(x + 2.1, y + 1.7, 1.85), to(x + 2.1, y + 0.8, 2.3), to(x - 0.1, y + 0.8, 2.3)], dim("#5b5148"), to(x + 1, y + 0.8, 0));
  }
  if (f.table) {
    const around = Array.from({ length: 9 }, (_, i) => (i / 8) * 2 * Math.PI);
    const { x, y } = f.table;
    const to = flatAt(x, y);
    for (let i = 0; i < 8; i++) extras.face([to(x + 1.1 * Math.cos(around[i]), y + 1.1 * Math.sin(around[i]), 2.1), to(x + 1.1 * Math.cos(around[i + 1]), y + 1.1 * Math.sin(around[i + 1]), 2.1), to(x, y, 2.6)], dim("#f4ecdc"), to(x, y, 0));
    block(extras, x - 0.03, x + 0.03, y - 0.03, y + 0.03, 0, 2.3, dim("#8b7355"), to);
    block(extras, x - 0.55, x + 0.55, y - 0.45, y + 0.45, 0.68, 0.74, dim("#b79a74"), to);
  }

  const paints = ["#f3f4f2", "#b9bfc3", "#3b4247", "#8b2f28", "#d8cfbd"];
  for (const car of f.cars) {
    const [cx, cz] = bngToScene(frame.at(car.x, car.y), origin);
    // Its nose points along the plot's own depth, or straight back out.
    const nose: BNGPoint = car.noseIn ? frame.v : [-frame.v[0], -frame.v[1]];
    // On a sloping drive it sits on the slope.
    const at = frame.at(car.x, car.y);
    const [ahead, behind] = [1, -1].map((s) => level([at[0] + nose[0] * 1.4 * s, at[1] + nose[1] * 1.4 * s]));
    const tilt = new THREE.Matrix4().makeRotationX(-Math.atan(Math.max(-0.12, Math.min(0.12, (ahead - behind) / 2.8))));
    scene.cars.matrices.push(new THREE.Matrix4().makeRotationY(Math.atan2(nose[0], -nose[1])).multiply(tilt).setPosition(cx, level(at) + 0.03, cz));
    scene.cars.bases.push(level(at));
    scene.cars.colours.push(new THREE.Color(dim(paints[car.paint])));
  }
  for (const t of f.trees) plant(scene, frame.at(t.x, t.y), t.r, Math.floor(chance(p.id, 73) * 1e6), origin, dim, level(frame.at(t.x, t.y)));
}

function plant(scene: Scene, at: BNGPoint, r: number, seed: number, origin: SceneOrigin, dim: (hex: string) => string, ground: number) {
  const [x, z] = bngToScene(at, origin);
  const second = chance(seed, 80) < 0.38;
  const base = new THREE.Color(dim(second ? "#93a352" : "#6f9e52")).offsetHSL(0, 0, (chance(seed, 84) - 0.5) * 0.06);
  const tall = r * (1.9 + chance(seed, 85) * 0.5);
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, chance(seed, 86) * 6, 0));
  // One large crown with smaller ones breaking up its outline.
  const crowns: [number, number, number, number][] = [[0, tall * 0.68, 0, r * 0.8]];
  for (let i = 0; i < 5; i++) {
    const a = chance(seed, 87) * 6 + i * 1.257;
    const out = r * (0.42 + 0.12 * chance(seed, 88 + i));
    crowns.push([Math.cos(a) * out, tall * (0.52 + 0.3 * chance(seed, 93 + i)), Math.sin(a) * out, r * (0.4 + 0.14 * chance(seed, 98 + i))]);
  }
  crowns.forEach(([dx, y, dz, s], i) => {
    scene.crowns.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x + dx, y + ground, z + dz), turn, new THREE.Vector3(s, s * 0.96, s)));
    scene.crowns.bases.push(ground);
    scene.crowns.colours.push(base.clone().offsetHSL(0, 0, i === 0 ? -0.02 : (chance(seed, 103 + i) - 0.4) * 0.05));
  });
  scene.trunks.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, tall * 0.25 + ground, z), turn, new THREE.Vector3(r * 0.09, tall * 0.5, r * 0.09)));
  scene.trunks.bases.push(ground);
  scene.trunks.colours.push(new THREE.Color(dim("#6b543f")));
}

interface Lamp {
  at: BNGPoint;
  /** Which way it leans: over the road. */
  over: BNGPoint;
}

/** Street lamps down alternate sides of each road, on the pavement. For show: the layout doesn't place any. */
function lampsOn({ lines, widthM, pavementM }: { lines: BNGPoint[][]; widthM: number; pavementM: number }): Lamp[] {
  const out: Lamp[] = [];
  for (const line of lines) {
    const long = pathLength(line);
    let side = 1;
    for (let m = 11; m < long - 3; m += 27) {
      const { point, dir } = pathAt(line, m);
      const over: BNGPoint = [dir[1] * side, -dir[0] * side];
      const off = widthM / 2 + pavementM * 0.85;
      const at: BNGPoint = [point[0] - over[0] * off, point[1] - over[1] * off];
      side = -side;
      if (lines.every((l) => distanceToPath(l, at) > widthM / 2 + 0.4)) out.push({ at, over });
    }
  }
  return out;
}

function standLamp(scene: Scene, extras: Mesh, lights: Mesh, { at, over }: Lamp, origin: SceneOrigin, base: number) {
  const up = 5.4;
  const spot = (along: number, across: number, z: number): V3 => {
    const [x, y] = bngToScene([at[0] + over[0] * along - over[1] * across, at[1] + over[1] * along + over[0] * across], origin);
    return [x, z + base, y, base];
  };
  const inside = spot(0, 0, up / 2);
  const t = 0.06;
  const ring: [number, number][] = [[-t, -t], [t, -t], [t, t], [-t, t]];
  ring.forEach(([a, b], i) => {
    const [c, d] = ring[(i + 1) % 4];
    extras.face([spot(a, b, 0), spot(c, d, 0), spot(c, d, up), spot(a, b, up)], "#20262a", inside);
  });
  extras.face([spot(-t, -t, up), spot(1, -t, up), spot(1, t, up), spot(-t, t, up)], "#20262a", inside);
  lights.face([spot(0.5, -0.12, up - 0.04), spot(1, -0.12, up - 0.04), spot(1, 0.12, up - 0.04), spot(0.5, 0.12, up - 0.04)], "#ffe6c2", spot(0.7, 0, up + 1));
  const [x, , z] = spot(0.8, 0, 0);
  scene.pools.matrices.push(new THREE.Matrix4().makeRotationX(-Math.PI / 2).scale(new THREE.Vector3(POOL_M * 2, POOL_M * 2, 1)).setPosition(x, 0.16 + base, z));
  scene.pools.bases.push(base);
  scene.pools.colours.push(new THREE.Color("#ffc98a"));
}

/** A retaining wall, from the lower ground to just above the higher. */
function retain(m: Mesh, w: { a: BNGPoint; b: BNGPoint }, level: (p: BNGPoint) => number, origin: SceneOrigin, hex: string) {
  const long = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  if (long < 0.05) return;
  const [ux, uy] = [(w.b[0] - w.a[0]) / long, (w.b[1] - w.a[1]) / long];
  const pieces = Math.max(1, Math.round(long / 2.5));
  const t = 0.14;
  const at = (k: number) => {
    const p: BNGPoint = [w.a[0] + (ux * long * k) / pieces, w.a[1] + (uy * long * k) / pieces];
    const sides = [1, -1].map((s) => level([p[0] - uy * 0.45 * s, p[1] + ux * 0.45 * s]));
    const [low, high] = [Math.min(...sides) - 0.15, Math.max(...sides) + 0.12];
    const on = (s: number, y: number): V3 => {
      const [x, z] = bngToScene([p[0] - uy * t * s, p[1] + ux * t * s], origin);
      return [x, y, z, low];
    };
    return { on, low, high };
  };
  for (let k = 0; k < pieces; k++) {
    const [a, b] = [at(k), at(k + 1)];
    const [x, y, z] = a.on(0, (a.low + a.high) / 2);
    for (const s of [1, -1]) m.face([a.on(s, a.low), b.on(s, b.low), b.on(s, b.high), a.on(s, a.high)], hex, [x, y, z], { shades: [0.8, 0.8, 1, 1] });
    m.face([a.on(1, a.high), b.on(1, b.high), b.on(-1, b.high), a.on(-1, a.high)], hex, [x, y - 5, z]);
  }
}

/** The red line round the site, as a flat ribbon on the ground. */
function ribbon(boundary: BNGPolygon, origin: SceneOrigin, hex: string, land: Terrain) {
  const m = new Mesh({ when: [0, 0, 0] });
  // Thick enough to follow from far off, without being a kerb on a small site.
  const reach = Math.max(...boundary.map((p) => Math.hypot(p[0] - origin.x, p[1] - origin.y)), 1);
  const widthM = Math.max(0.3, Math.min(0.9, reach / 190));
  boundary.forEach((p, i) => {
    const a = new THREE.Vector2(...bngToScene(p, origin));
    const b = new THREE.Vector2(...bngToScene(boundary[(i + 1) % boundary.length], origin));
    const along = b.clone().sub(a);
    if (along.length() < 0.01) return;
    along.setLength(widthM / 2);
    a.sub(along);
    b.add(along);
    // In short pieces, so it follows the ground up and down.
    const pieces = Math.max(1, Math.round(a.distanceTo(b) / 3));
    const at = (k: number, s: number): V3 => {
      const v = a.clone().lerp(b, k / pieces);
      const here: BNGPoint = [origin.x + v.x, origin.y - v.y];
      const base = Math.max(land.natural(here), land.built(here));
      return [v.x - along.y * s, 0.12 + base, v.y + along.x * s, base];
    };
    for (let k = 0; k < pieces; k++) m.face([at(k, 1), at(k + 1, 1), at(k + 1, -1), at(k, -1)], hex, [0, -5000, 0]);
  });
  return m.build();
}

/** A clump of leaves: a rough ball a metre in radius, lit softly as if it were round. */
export function crownShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const at = g.getAttribute("position");
  const normal = g.getAttribute("normal");
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    // The same corner is stored once for each triangle, so the bump has to come from where it is.
    const spot = Math.round((x * 7 + y * 131 + z * 1009) * 50);
    const bump = 0.9 + 0.2 * chance(spot, 1);
    at.setXYZ(i, x * bump, y * bump, z * bump);
    const n = new THREE.Vector3(x + (chance(spot, 2) - 0.5) * 0.7, y + (chance(spot, 3) - 0.5) * 0.7, z + (chance(spot, 4) - 0.5) * 0.7).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** A car, nose towards +z, on its wheels at y = 0. White where its own paint goes. */
export function carShape(): THREE.BufferGeometry {
  const m = new Mesh({ when: [0, 0, 0] });
  const white = "#ffffff";
  const glass = "#1c262d";
  type S = [number, number];
  /** A side view run across the car's width, narrower at the top. */
  const run = (side: S[], half: (y: number) => number, hex: (i: number) => string, cap: string) => {
    const core: V3 = [0, side.reduce((sum, p) => sum + p[1], 0) / side.length, 0];
    side.forEach(([z, y], i) => {
      const [z2, y2] = side[(i + 1) % side.length];
      m.face([[-half(y), y, z], [half(y), y, z], [half(y2), y2, z2], [-half(y2), y2, z2]], hex(i), core);
    });
    for (const s of [-1, 1]) m.face(side.map(([z, y]): V3 => [s * half(y), y, z]), cap, core);
  };
  run([[-2.15, 0.35], [2.15, 0.35], [2.2, 0.62], [1.95, 0.8], [0.95, 0.95], [-1.95, 0.98], [-2.18, 0.7]], (y) => (y < 0.7 ? 0.9 : 0.84), () => white, white);
  run([[-1.75, 0.96], [0.98, 0.94], [0.3, 1.42], [-1.15, 1.46]], (y) => (y > 1.2 ? 0.62 : 0.78), (i) => (i === 2 ? white : glass), glass);
  for (const [x, z] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) {
    const ring = Array.from({ length: 12 }, (_, i): V3 => [x, 0.32 + 0.32 * Math.sin((i / 12) * 2 * Math.PI), z + 0.32 * Math.cos((i / 12) * 2 * Math.PI)]);
    for (const s of [-0.11, 0.11]) m.face(ring.map(([rx, ry, rz]): V3 => [rx + s, ry, rz]), "#20262a", [x, 0.32, z]);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % 12];
      m.face([[p[0] - 0.11, p[1], p[2]], [p[0] + 0.11, p[1], p[2]], [q[0] + 0.11, q[1], q[2]], [q[0] - 0.11, q[1], q[2]]], "#20262a", [x, 0.32, z]);
    });
  }
  return m.build()!;
}
