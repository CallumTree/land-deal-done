// The site drawing as a layer of the map. It paints itself for every frame
// the map draws, so it stays sharp at any size and moves with the map.

import type Layer from "ol/layer/Layer";
import { easeOut } from "@/ui/motion";
import type { Arrival, Landing } from "./drawing/arrival";
import { labelsAt, paintCanvas, prepare, type Prepared } from "./drawing/paint";
import type { Drawing } from "./drawing/shapes";
import type { Style } from "./drawing/styles";
import type { BNGPoint } from "@/engine/types";

export interface PlanLayer {
  layer: Layer;
  /** `faint` is a pencil sketch: the first idea, before there's a design worth looking at. */
  show: (drawing: Drawing, style: Style, origin: BNGPoint, faint?: boolean) => void;
  /** Let a design draw itself. `then` is called when it's all there, but not if something else is shown first. */
  arrive: (arrival: Arrival, style: Style, origin: BNGPoint, then: () => void) => void;
}

const FAINT = 0.2;

/** Height of a capital letter as a share of the font size. */
export const CAPS = 0.72;

export async function createPlanLayer(zIndex: number): Promise<PlanLayer> {
  const { default: Layer } = await import("ol/layer/Layer");
  // In a box of its own: OpenLayers draws the next layer straight onto a bare canvas.
  const box = document.createElement("div");
  box.className = "site-drawing";
  const canvas = box.appendChild(document.createElement("canvas"));
  for (const e of [box, canvas]) Object.assign(e.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  const ctx = canvas.getContext("2d");
  let shown: Prepared | null = null;
  let strength = 1;
  let font = "";
  /** A design on its way in, and the sketch it takes over from. */
  let arriving: { arrival: Arrival; style: Style; origin: BNGPoint; began: number; then: () => void; sketch: Prepared | null; pieces: Map<string, Prepared>; landing: Landing[] } | null = null;

  /** Where the arriving design has got to by now. */
  const step = () => {
    if (!arriving) return;
    const { arrival, style, origin, began, then } = arriving;
    const t = performance.now() - began;
    const now = arrival.at(t);
    if (shown?.drawing !== now.drawing) shown = prepare(now.drawing, style, origin);
    arriving.landing = now.landing;
    if (t < arrival.ms) requestAnimationFrame(() => layer.changed());
    else {
      arriving = null;
      // Not from inside a paint.
      requestAnimationFrame(then);
    }
  };

  /** Homes on their way down, each a little small and see-through until it's there. */
  const paintLanding = (ctx: CanvasRenderingContext2D, resolution: number) => {
    if (!arriving) return;
    const { landing, pieces, style, origin } = arriving;
    const at = ctx.getTransform();
    for (const { id, drawing, middle, done } of landing) {
      let piece = pieces.get(id);
      if (!piece) pieces.set(id, (piece = prepare(drawing, style, middle)));
      const size = 0.8 + 0.2 * easeOut(done);
      ctx.setTransform(at);
      ctx.translate(middle[0] - origin[0], origin[1] - middle[1]);
      ctx.scale(size, size);
      ctx.globalAlpha = Math.min(1, done * 2.5);
      paintCanvas(ctx, piece, resolution);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(at);
  };

  const layer = new Layer({
    zIndex,
    render: ({ size: [w, h], pixelRatio: screen, viewState: { center, resolution, rotation } }) => {
      step();
      // Fewer pixels while something is being dragged, so it keeps up with the finger on any screen.
      const pixelRatio = Math.min(screen, shown?.drawing.coarse ? 1.5 : 2);
      const [pw, ph] = [Math.round(w * pixelRatio), Math.round(h * pixelRatio)];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      } else {
        ctx?.setTransform(1, 0, 0, 1, 0, 0);
        ctx?.clearRect(0, 0, pw, ph);
      }
      if (!ctx || !shown) return box;
      const { origin, drawing, style } = shown;
      const zoom = pixelRatio / resolution;
      ctx.setTransform(1, 0, 0, 1, pw / 2, ph / 2);
      ctx.rotate(rotation);
      ctx.scale(zoom, zoom);
      ctx.translate(origin[0] - center[0], center[1] - origin[1]);
      // Too small to tell a roof from a road needs less paint than a close look.
      const sketch = arriving?.sketch;
      if (sketch && arriving) {
        ctx.globalAlpha = FAINT * Math.max(0, 1 - (performance.now() - arriving.began) / (arriving.arrival.ms * 0.6));
        paintCanvas(ctx, sketch, resolution, (role) => role !== "ground");
      }
      ctx.globalAlpha = strength;
      paintCanvas(ctx, shown, resolution);
      ctx.globalAlpha = 1;
      paintLanding(ctx, resolution);

      const words = labelsAt(drawing, resolution);
      if (words.length > 0) {
        const at = ctx.getTransform();
        font ||= getComputedStyle(canvas).fontFamily || "sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const l of words) {
          const p = at.transformPoint({ x: l.at[0] - origin[0], y: origin[1] - l.at[1] });
          if (p.x < -60 || p.y < -60 || p.x > pw + 60 || p.y > ph + 60) continue;
          const { ink, halo, weight } = style.label[l.kind];
          ctx.setTransform(1, 0, 0, 1, p.x, p.y);
          ctx.font = `${weight} ${((l.sizeM * zoom) / CAPS).toFixed(1)}px ${font}`;
          ctx.strokeStyle = halo;
          ctx.lineWidth = l.sizeM * zoom * 0.3;
          ctx.strokeText(l.text, 0, 0);
          ctx.fillStyle = ink;
          ctx.fillText(l.text, 0, 0);
        }
      }
      return box;
    },
  });
  return {
    layer,
    show: (drawing, style, origin, faint = false) => {
      arriving = null;
      shown = prepare(drawing, style, origin);
      strength = faint ? FAINT : 1;
      layer.changed();
    },
    arrive: (arrival, style, origin, then) => {
      arriving = { arrival, style, origin, then, began: performance.now(), sketch: strength < 1 && shown?.origin === origin ? shown : null, pieces: new Map(), landing: [] };
      strength = 1;
      layer.changed();
    },
  };
}
