// Land a council has set aside, lit up on the map. Red is land somebody could
// still go after, with a village in it: our engine's own design for the
// council's number of homes, worked out beforehand. Green is land that's
// already built, with the buildings really there, and quieter, because green
// says "go" to most people and this is the one that isn't on offer.
//
// This is the one place red and green don't mean not met and met.

import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { ROAD_WIDTH_M } from "@/engine/rules";
import type { Inside, SetAside } from "@/lib/find/land";
import { pathOf } from "./answerLayer";

interface Lights {
  /** The line, and the hot middle of it. */
  line: string;
  hot: string;
  /** Homes waiting, and lit. */
  homes: string;
  lit: string;
  glow: string;
}
const RED: Record<"dark" | "light", Lights> = {
  dark: { line: "255,74,64", hot: "255,196,189", homes: "205,225,235", lit: "255,244,214", glow: "255,214,150" },
  light: { line: "211,32,47", hot: "211,32,47", homes: "40,62,74", lit: "174,90,52", glow: "217,142,99" },
};
const GREEN: Record<"dark" | "light", Lights> = {
  dark: { line: "47,190,116", hot: "150,225,180", homes: "150,225,180", lit: "190,255,215", glow: "120,255,175" },
  light: { line: "24,128,72", hot: "24,128,72", homes: "24,110,64", lit: "24,110,64", glow: "90,180,130" },
};

/** Metres per pixel: nothing inside from the first, all of it by the second. Any further out it's only speckle. */
const INSIDE_FROM = 6.5;
const INSIDE_ALL = 3.5;
/** Each pass round the edge, widest first: how wide in pixels, how strong, and whether it's the hot middle. */
const EDGE = [[13, 0.07], [8, 0.11], [4.5, 0.2], [2, 1], [0.8, 1, true]] as const;

export interface LitLand {
  /** `as`: picked on its own, out of the way while another is, or neither. */
  draw: (ctx: CanvasRenderingContext2D, a: SetAside, how: { resolution: number; dark: boolean; as: "picked" | "faded" | null; inside?: Inside }) => void;
}

/** Shapes are worked out once for each piece: they're asked for on every frame. */
export function litLand(): LitLand {
  const edges = new Map<number, Path2D>();
  const insides = new WeakMap<Inside, { homes: Path2D; roads: Path2D }>();
  const insideOf = (inside: Inside, origin: BNGPoint) => {
    let paths = insides.get(inside);
    if (!paths) {
      const roads = new Path2D();
      for (const line of inside.kind === "village" ? inside.roads : []) line.forEach(([e, n], i) => roads[i ? "lineTo" : "moveTo"](e - origin[0], origin[1] - n));
      insides.set(inside, (paths = { roads, homes: pathOf(inside.kind === "built" ? inside.buildings : inside.homes, origin) }));
    }
    return paths;
  };

  return {
    /** The canvas is already in metres, from the first corner of the outline. */
    draw(ctx, a, { resolution, dark, as, inside }) {
      const c = (a.built ? GREEN : RED)[dark ? "dark" : "light"];
      const origin = a.rings[0][0];
      let edge = edges.get(a.id);
      if (!edge) edges.set(a.id, (edge = pathOf(a.rings as BNGPolygon[], origin)));
      const isPicked = as === "picked";
      const strength = (as === "faded" ? 0.35 : 1) * (a.built && !isPicked ? 0.7 : 1);
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.globalAlpha = strength;
      ctx.fillStyle = `rgba(${c.line},${isPicked ? 0.12 : 0.08})`;
      ctx.fill(edge, "evenodd");

      const showing = Math.min(1, (INSIDE_FROM - resolution) / (INSIDE_FROM - INSIDE_ALL));
      if (inside && showing > 0) {
        const { homes, roads } = insideOf(inside, origin);
        ctx.globalAlpha = strength * showing;
        ctx.lineWidth = ROAD_WIDTH_M;
        ctx.strokeStyle = `rgba(${c.homes},${isPicked ? 0.34 : 0.2})`;
        ctx.stroke(roads);
        if (isPicked) {
          ctx.shadowColor = `rgba(${c.glow},0.9)`;
          ctx.shadowBlur = 14;
        }
        ctx.fillStyle = isPicked ? `rgba(${c.lit},0.95)` : `rgba(${c.homes},${a.built ? 0.6 : 0.5})`;
        ctx.fill(homes);
        ctx.shadowBlur = 0;
      }

      ctx.globalAlpha = strength;
      // Not adopted yet, so not a solid line yet.
      if (a.plan.draft) ctx.setLineDash([9 * resolution, 6 * resolution]);
      for (const [px, alpha, isHot] of EDGE) {
        ctx.lineWidth = px * resolution * (isPicked ? 1.25 : 1);
        ctx.strokeStyle = `rgba(${isHot ? c.hot : c.line},${alpha})`;
        ctx.stroke(edge);
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    },
  };
}
