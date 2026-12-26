// The lie of the land in 3D. Heights are measured from the middle of the
// site, so the view is always set up about the same place. Past the ground
// we have heights for, it eases off to level.

import * as THREE from "three";
import { heightAt, type Ground } from "@/engine/ground";
import type { Levels } from "@/engine/levels";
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

/** A sheet of ground, `wide` by `tall` metres about a middle, bent to the land. `lift` keeps one sheet clear of another. */
export function sheet(wide: number, tall: number, middle: BNGPoint, origin: SceneOrigin, height: (p: BNGPoint) => number, lift: number, mostAcross: number): THREE.BufferGeometry {
  const cell = Math.max(1, Math.max(wide, tall) / mostAcross);
  const g = new THREE.PlaneGeometry(wide, tall, Math.ceil(wide / cell), Math.ceil(tall / cell));
  g.rotateX(-Math.PI / 2);
  const [cx, cz] = bngToScene(middle, origin);
  g.translate(cx, 0, cz);
  const at = g.getAttribute("position");
  const when = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const base = height([origin.x + at.getX(i), origin.y - at.getZ(i)]);
    at.setY(i, base + lift);
    when[i * 3 + 2] = base;
  }
  g.setAttribute("when", new THREE.BufferAttribute(when, 3));
  g.computeVertexNormals();
  return g;
}
