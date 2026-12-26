// The two pictures the 3D view lays over its shapes: the plan itself on
// the ground, and rows of tiles on the roofs.

import * as THREE from "three";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import { paintCanvas, prepare } from "../drawing/paint";
import { drawSite } from "../drawing/siteDrawing";
import { styleFor } from "../drawing/styles";
import type { ClearLand } from "../drawing/land";
import { chance, type Role } from "../drawing/shapes";
import { mapPalette } from "../palette";
import { polygonExtent } from "./coords";

/** Stands up in 3D, so it isn't painted on the ground as well. */
const STANDS: ReadonlySet<Role> = new Set<Role>(["shadow", "bushShadow", "bush", "hedge", "hedgeLight", "shed", "shedRidge", "table", "parasol", "carGlass", "tiles", "panels", "panelLines", "ridge", "eaves", "chimney", "treeDark", "tree", "treeLight", "treeDark2", "tree2", "treeLight2", "fence"]);
const onGround = (role: Role) => !STANDS.has(role) && !role.startsWith("roof-") && !/^car\d|^carTop/.test(role);

const EDGE_M = 1;

export interface GroundPicture {
  texture: THREE.CanvasTexture;
  widthM: number;
  heightM: number;
}

export function groundPicture(boundary: BNGPolygon, layout: LayoutResult | null, zones: ClearLand[], theme: "light" | "dark", maxPx: number): GroundPicture | null {
  if (boundary.length < 3) return null;
  const e = polygonExtent(boundary);
  const [widthM, heightM] = [e.maxX - e.minX + 2 * EDGE_M, e.maxY - e.minY + 2 * EDGE_M];
  // Sharp enough for the joints in a drive, unless the site is too big for that.
  const mPerPx = Math.max(0.05, Math.max(widthM, heightM) / maxPx);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(widthM / mPerPx);
  canvas.height = Math.ceil(heightM / mPerPx);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(1 / mPerPx, 1 / mPerPx);
  ctx.translate(EDGE_M, EDGE_M);
  // Cut to the red line: pavements and drives stop there in life too.
  ctx.beginPath();
  boundary.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x - e.minX, e.maxY - y));
  ctx.closePath();
  ctx.clip();
  paintCanvas(ctx, prepare(drawSite({ boundary, layout, zones }), styleFor("colour", theme), [e.minX, e.maxY]), mPerPx, onGround);
  // Land kept clear, washed over so what's under it still shows.
  ctx.fillStyle = mapPalette(theme).keepClear;
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  for (const { polygon } of zones) polygon.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x - e.minX, e.maxY - y));
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 12;
  return { texture, widthM, heightM };
}

/** A picture that repeats every `across` by `up` metres. */
function repeating(px: number, across: number, up: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, px, px);
  draw(ctx);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / across, 1 / up);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Rows of roof tiles, each a little darker under the one above. */
export const tilePicture = () =>
  repeating(128, 1, 1, (ctx) => {
    const tall = 128 / 3;
    for (let r = 0; r < 3; r++) {
      const shade = ctx.createLinearGradient(0, r * tall, 0, (r + 1) * tall);
      shade.addColorStop(0, "rgba(0,0,0,0.3)");
      shade.addColorStop(0.14, "rgba(0,0,0,0.1)");
      shade.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, r * tall, 128, tall);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      for (let i = 0; i < 4; i++) ctx.fillRect(((i + (r % 2) / 2) * 32) % 128, r * tall, 1.5, tall);
    }
  });

/** Brickwork: courses of 75mm, bricks of 225mm, with pale joints and no two bricks quite alike. */
export const brickPicture = () =>
  repeating(256, 0.9, 0.6, (ctx) => {
    const [w, h] = [256 / 4, 256 / 8];
    for (let r = 0; r < 8; r++)
      for (let i = -1; i < 4; i++) {
        const n = chance(r * 4 + ((i + 4) % 4), 5);
        ctx.fillStyle = `rgba(60,20,5,${(0.04 + n * 0.2).toFixed(2)})`;
        ctx.fillRect((i + (r % 2) / 2) * w + 2, r * h + 2, w - 4, h - 4);
      }
  });

/** Upright fence boards. */
export const boardPicture = () =>
  repeating(128, 0.8, 1, (ctx) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `rgba(50,28,8,${(0.05 + chance(i, 6) * 0.16).toFixed(2)})`;
      ctx.fillRect(i * 16, 0, 16, 128);
      ctx.fillStyle = "rgba(30,15,4,0.45)";
      ctx.fillRect(i * 16, 0, 2, 128);
    }
  });

/** Light on the ground under a lamp, brightest in the middle. */
export function poolPicture(): THREE.CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Falls away the way light does, rather than evenly.
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,255,255,${(0.62 * (1 - i / 8) ** 2.4).toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const EVENING_HAZE = "#4b4458";
export const DAY_HAZE = "#e3ecef";
/** From straight up down to the horizon, where it's the same haze the far ground fades into. */
const EVENING: [number, string][] = [[0, "#070d1f"], [0.45, "#122349"], [0.78, "#33477a"], [0.93, "#5c5f86"], [1, EVENING_HAZE]];
const DAY: [number, string][] = [[0, "#5f97c4"], [0.5, "#86b3d4"], [0.85, "#bcd4e2"], [1, DAY_HAZE]];

/** The sky, wrapped round everything. After sunset it's warm where the sun went down (`sunAt`, 0 to 1 round the picture). */
export function skyPicture(dark: boolean, sunAt: number): THREE.CanvasTexture | null {
  const [w, h] = [512, 256];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const haze = dark ? EVENING_HAZE : DAY_HAZE;
  // The top half is sky; everything below the horizon is haze.
  const sky = ctx.createLinearGradient(0, 0, 0, h / 2);
  for (const [at, c] of dark ? EVENING : DAY) sky.addColorStop(at, c);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h / 2);
  // Drawn three times, so it joins up where the picture meets itself.
  for (const x of dark ? [-1, 0, 1] : []) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h / 2);
    ctx.clip();
    ctx.translate((sunAt + x) * w, h / 2);
    ctx.scale(1, 0.24);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.3);
    glow.addColorStop(0, "rgba(255,164,112,0.95)");
    glow.addColorStop(0.35, "rgba(240,138,112,0.55)");
    glow.addColorStop(1, "rgba(200,110,120,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-w, -h * 4, w * 2, h * 4);
    ctx.restore();
  }
  // The sky has to rise out of that haze, or there's a hard line along the horizon.
  const mist = ctx.createLinearGradient(0, h / 2 - 11, 0, h / 2 - 1);
  mist.addColorStop(0, `${haze}00`);
  mist.addColorStop(1, haze);
  ctx.fillStyle = mist;
  ctx.fillRect(0, h / 2 - 11, w, 11);
  ctx.fillStyle = haze;
  ctx.fillRect(0, h / 2, w, h / 2);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
