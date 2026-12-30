"use client";

// The map round a site as one picture, for the floor in 3D and for paper. A
// second map is drawn out of sight in the same way as the one on screen, and
// its canvas is kept. The map the user has is never touched.

import type { BNGPolygon } from "@/engine/types";
import { ensureBngProjectionRegistered } from "@/lib/grid/bng";
import { baseMap } from "../baseMap/layers";
import { polygonExtent } from "./coords";

export interface GroundTextureResult {
  /** Null when any of the map didn't come: a picture with holes in it is worse than a plain floor. */
  canvas: HTMLCanvasElement | null;
  /** Half the width of ground it covers, in metres. The site's own middle is in the middle of it. */
  halfWidth: number;
  halfHeight: number;
}

const CANVAS_PX = 1024;
/** Some room round the site, so the ground doesn't end at its edge. */
const PADDING_FACTOR = 1.15;
const MIN_SPAN_M = 40;
/** A slow map isn't worth waiting for longer than this. */
const RENDER_TIMEOUT_MS = 6000;

interface Wanted {
  dark: boolean;
  /** For paper: only the open map, which is all that Ordnance Survey's terms allow there. */
  paper?: boolean;
  /** Metres across. The site and a little room when it isn't given. */
  spanM?: number;
  px?: number;
  /** How many of those pixels a line one wide is drawn with. More makes the names and lines bigger. */
  boldness?: number;
}

export async function captureGroundTexture(boundary: BNGPolygon, { dark, paper = false, spanM, px = CANVAS_PX, boldness }: Wanted): Promise<GroundTextureResult | null> {
  if (boundary.length < 3) return null;
  const { minX, minY, maxX, maxY } = polygonExtent(boundary);
  const span = spanM ?? Math.max((maxX - minX) * PADDING_FACTOR, (maxY - minY) * PADDING_FACTOR, MIN_SPAN_M);

  const across = px / (boldness ?? 1);
  const box = document.createElement("div");
  Object.assign(box.style, { position: "fixed", left: "-9999px", top: "-9999px", width: `${across}px`, height: `${across}px` });
  document.body.appendChild(box);
  try {
    const [{ default: Map }, { default: View }] = await Promise.all([import("ol/Map"), import("ol/View"), ensureBngProjectionRegistered()]);
    let came = 0;
    let giveUp = () => {};
    // One square missing is a hole, so there's no point waiting for the rest.
    const failed = new Promise<"failed">((resolve) => (giveUp = () => resolve("failed")));
    // Names lying on the ground in 3D are upside down from half the places you can stand.
    const { layers } = await baseMap({ dark, detail: !paper, names: paper, onLoad: () => came++, onFail: giveUp });
    const map = new Map({
      target: box,
      layers,
      view: new View({ projection: "EPSG:27700", center: [(minX + maxX) / 2, (minY + maxY) / 2], resolution: span / across }),
      pixelRatio: boldness,
      controls: [],
      interactions: [],
    });
    const drawn = new Promise<"drawn">((resolve) => {
      setTimeout(() => resolve("drawn"), RENDER_TIMEOUT_MS);
      map.once("rendercomplete", () => resolve("drawn"));
    });
    const canvas = (await Promise.race([failed, drawn])) === "drawn" && came > 0 ? map.getViewport()?.querySelector("canvas") ?? null : null;
    map.setTarget(undefined);
    return { canvas, halfWidth: span / 2, halfHeight: span / 2 };
  } catch {
    return null;
  } finally {
    box.remove();
  }
}
