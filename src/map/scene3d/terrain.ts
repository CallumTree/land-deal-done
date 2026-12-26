// The lie of the land in 3D. Heights are measured from the middle of the
// site, so the view is always set up about the same place. Past the ground
// we have heights for, it eases off to level.

import * as THREE from "three";
import { heightAt, type Ground } from "@/engine/ground";
import type { Levels, Wall } from "@/engine/levels";
import type { BNGPoint } from "@/engine/types";
import { bngToScene, type SceneOrigin } from "./coords";

export interface Terrain {
  /** The finished ground: roads, plots and gardens at their new levels. */
  built: (p: BNGPoint) => number;
  /** The land as it is today. */
  natural: (p: BNGPoint) => number;
  levels: (Levels & { datum: number }) | null;
}

export const LEVEL_LAND: Terrain = { built: () => 0, natural: () => 0, levels: null };
/** How far past the measured ground it takes to ease off to level, m. */
const EASE_M = 260;

export function terrainOf(g: Ground, levels: Levels | null, origin: SceneOrigin): Terrain {
  const datum = heightAt(g, [origin.x, origin.y]);
  const [w, s, e, n] = [g.west, g.south, g.west + (g.cols - 1) * g.stepM, g.south + (g.rows - 1) * g.stepM];
  let edge = 0;
  const around = 24;
  for (let k = 0; k < around; k++) {
    const t = k / around;
    for (const p of [[w + t * (e - w), s], [e, s + t * (n - s)], [e - t * (e - w), n], [w, n - t * (n - s)]] as BNGPoint[]) edge += (heightAt(g, p) - datum) / (4 * around);
  }
  const natural = (p: BNGPoint) => {
    const out = Math.hypot(Math.max(w - p[0], 0, p[0] - e), Math.max(s - p[1], 0, p[1] - n));
    const z = heightAt(g, p) - datum;
    return out === 0 ? z : z + (edge - z) * THREE.MathUtils.smoothstep(out, 0, EASE_M);
  };
  return { natural, levels: levels && { ...levels, datum }, built: levels ? (p) => levels.surface(p) - datum : natural };
}

/**
 * A sheet of ground, `wide` by `tall` metres about a middle, bent to the
 * land. `lift` keeps one sheet clear of another. Where there's a retaining
 * wall the ground drops all at once, which a grid of squares can only draw
 * as teeth. So the corners beside a wall are moved up to it, each on its own
 * side, and the drop happens inside the wall.
 */
export function sheet(wide: number, tall: number, middle: BNGPoint, origin: SceneOrigin, height: (p: BNGPoint) => number, lift: number, mostAcross: number, walls: Pick<Wall, "a" | "b">[] = []): THREE.BufferGeometry {
  const cell = Math.max(1, Math.max(wide, tall) / mostAcross);
  const g = new THREE.PlaneGeometry(wide, tall, Math.ceil(wide / cell), Math.ceil(tall / cell));
  g.rotateX(-Math.PI / 2);
  const [cx, cz] = bngToScene(middle, origin);
  g.translate(cx, 0, cz);
  const at = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  const when = new Float32Array(at.count * 3);
  const beside = besideWalls(walls, cell);
  for (let i = 0; i < at.count; i++) {
    const p: BNGPoint = [origin.x + at.getX(i), origin.y - at.getZ(i)];
    const by = beside(p);
    const base = height(by?.level ?? p);
    if (by) {
      const [x, z] = bngToScene(by.at, origin);
      at.setXYZ(i, x, base + lift, z);
      uv.setXY(i, (x - cx) / wide + 0.5, 0.5 - (z - cz) / tall);
    } else at.setY(i, base + lift);
    when[i * 3 + 2] = base;
  }
  g.setAttribute("when", new THREE.BufferAttribute(when, 3));
  g.computeVertexNormals();
  return g;
}

/** Just inside a wall's face, and just clear of it, m. */
const IN_WALL_M = 0.08;
const CLEAR_OF_WALL_M = 0.45;

/** For a place within `reach` of a wall: the same place moved up to it on the same side, and where to read that side's level. */
function besideWalls(walls: Pick<Wall, "a" | "b">[], reach: number) {
  const size = 10;
  const squares = new Map<string, Pick<Wall, "a" | "b">[]>();
  for (const w of walls) {
    const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(w.a[k], w.b[k]) - reach, Math.max(w.a[k], w.b[k]) + reach]).map((v) => Math.floor(v / size));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) (squares.get(`${x},${y}`) ?? squares.set(`${x},${y}`, []).get(`${x},${y}`)!).push(w);
  }
  return (p: BNGPoint): { at: BNGPoint; level: BNGPoint } | null => {
    let best: { off: number; on: BNGPoint; side: BNGPoint } | null = null;
    for (const { a, b } of squares.get(`${Math.floor(p[0] / size)},${Math.floor(p[1] / size)}`) ?? []) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      const along = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
      const out = (p[1] - a[1]) * ux - (p[0] - a[0]) * uy;
      if (along < 0 || along > long || Math.abs(out) > (best?.off ?? reach)) continue;
      const s = out < 0 ? -1 : 1;
      best = { off: Math.abs(out), on: [a[0] + ux * along, a[1] + uy * along], side: [-uy * s, ux * s] };
    }
    if (!best) return null;
    const { on, side } = best;
    const from = (m: number): BNGPoint => [on[0] + side[0] * m, on[1] + side[1] * m];
    return { at: from(IN_WALL_M), level: from(CLEAR_OF_WALL_M) };
  };
}
