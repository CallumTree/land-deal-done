// The site drawing as a layer of the map. It paints itself for every frame
// the map draws, so it stays sharp at any size and moves with the map.

import type Layer from "ol/layer/Layer";
import { labelsAt, paintCanvas, prepare, type Prepared } from "./drawing/paint";
import type { Drawing } from "./drawing/shapes";
import type { Style } from "./drawing/styles";
import type { BNGPoint } from "@/engine/types";

export interface PlanLayer {
  layer: Layer;
  show: (drawing: Drawing, style: Style, origin: BNGPoint) => void;
}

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
  let font = "";

  const layer = new Layer({
    zIndex,
    render: ({ size: [w, h], pixelRatio: screen, viewState: { center, resolution, rotation } }) => {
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
      paintCanvas(ctx, shown, resolution);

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
    show: (drawing, style, origin) => {
      shown = prepare(drawing, style, origin);
      layer.changed();
    },
  };
}
