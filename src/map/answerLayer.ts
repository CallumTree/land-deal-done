// The drawing answering back. When someone asks where a figure comes from,
// the site goes dark except for what it was measured off. It moves for about
// a second, then holds still.

import type Layer from "ol/layer/Layer";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { lessMotion } from "@/ui/motion";

/** Where an answer paints: a canvas already moved and scaled to metres from the answer's own origin, down the page. */
export interface Sheet {
  ctx: CanvasRenderingContext2D;
  mPerPx: number;
  font: string;
}

export interface Answer {
  origin: BNGPoint;
  /** When it stops moving. */
  ms: number;
  paint: (sheet: Sheet, t: number) => void;
  /** Called once, when it has stopped. */
  then?: () => void;
}

export interface AnswerLayer {
  layer: Layer;
  show: (answer: Answer | null) => void;
}

/** One path from a lot of closed shapes. Like `trace`, it never uses closePath. */
export function pathOf(rings: BNGPolygon[], [ox, oy]: BNGPoint, into = new Path2D()): Path2D {
  for (const r of rings) {
    if (r.length < 3) continue;
    into.moveTo(r[0][0] - ox, oy - r[0][1]);
    for (let i = 1; i < r.length; i++) into.lineTo(r[i][0] - ox, oy - r[i][1]);
    into.lineTo(r[0][0] - ox, oy - r[0][1]);
  }
  return into;
}

/** Turns the site down, in the colour of the paper. The red line round it stays as it is. */
export function shade({ ctx, mPerPx }: Sheet, site: Path2D, dark: boolean, how: number) {
  ctx.globalAlpha = how;
  ctx.fillStyle = dark ? "#000" : "#fff";
  ctx.fill(site);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
  ctx.lineWidth = 5 * mPerPx;
  ctx.stroke(site);
  ctx.globalCompositeOperation = "source-over";
}

/** Lets the plan show through again. */
export function light({ ctx }: Sheet, what: Path2D, how = 1) {
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = how;
  ctx.fillStyle = "#000";
  ctx.fill(what);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

export async function createAnswerLayer(zIndex: number): Promise<AnswerLayer> {
  const { default: Layer } = await import("ol/layer/Layer");
  const box = document.createElement("div");
  box.className = "site-answer";
  const canvas = box.appendChild(document.createElement("canvas"));
  for (const e of [box, canvas]) Object.assign(e.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  box.style.pointerEvents = "none";
  const ctx = canvas.getContext("2d");
  let now: { answer: Answer; began: number; done: boolean } | null = null;

  const layer = new Layer({
    zIndex,
    render: ({ size: [w, h], pixelRatio: screen, viewState: { center, resolution, rotation } }) => {
      const ratio = Math.min(screen, 2);
      const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      } else {
        ctx?.setTransform(1, 0, 0, 1, 0, 0);
        ctx?.clearRect(0, 0, pw, ph);
      }
      if (!ctx || !now) return box;
      const { answer, began, done } = now;
      const t = done ? answer.ms : Math.min(answer.ms, performance.now() - began);
      ctx.setTransform(1, 0, 0, 1, pw / 2, ph / 2);
      ctx.rotate(rotation);
      ctx.scale(ratio / resolution, ratio / resolution);
      ctx.translate(answer.origin[0] - center[0], center[1] - answer.origin[1]);
      ctx.lineJoin = ctx.lineCap = "round";
      answer.paint({ ctx, mPerPx: resolution, font: getComputedStyle(canvas).fontFamily || "sans-serif" }, t);
      if (!done) {
        const mine = now;
        requestAnimationFrame(() => {
          if (now !== mine) return;
          if (t < answer.ms) layer.changed();
          else {
            mine.done = true;
            answer.then?.();
          }
        });
      }
      return box;
    },
  });
  return {
    layer,
    show: (answer) => {
      if (!answer && !now) return;
      now = answer && { answer, began: performance.now(), done: false };
      // Asked for less movement: straight to the end of it.
      if (now && lessMotion()) now.began = -1e9;
      layer.changed();
    },
  };
}
