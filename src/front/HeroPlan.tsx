"use client";

// The front page's plan, drawing itself once in the order a layout is made:
// the red line, the roads and the green, then the homes along each road.
// The same drawing as the map, on a canvas so the page itself stays light.

import { useEffect, useRef } from "react";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { drawPlot } from "@/map/drawing/homes";
import { paintCanvas, prepare } from "@/map/drawing/paint";
import { newDrawing } from "@/map/drawing/shapes";
import { drawSite, spacesEach } from "@/map/drawing/siteDrawing";
import { styleFor } from "@/map/drawing/styles";
import { extentOf } from "@/map/PlanSvg";
import { LIGHT_MAP } from "@/map/palette";

const WAVES = 14;
/** Seconds: the red line, then the ground, then the homes. */
const LINE_S = 1.1;
const GROUND_S = 0.8;
const HOMES_S = 1.4;
const FADE_S = 0.35;
const END_S = HOMES_S + 1.8;
const MARGIN_M = 7;

export function HeroPlan({ boundary, pond, layout, label, className }: { boundary: BNGPolygon; pond: BNGPolygon; layout: LayoutResult; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const e = extentOf(boundary);
    const origin: BNGPoint = [e.minX, e.maxY];
    const style = styleFor("colour", "light");
    const zones = [{ polygon: pond, bars: "everything" as const }];
    const ground = prepare(drawSite({ boundary, layout: { ...layout, plots: [] }, zones }), style, origin);
    const whole = prepare(drawSite({ boundary, layout, zones }), style, origin);
    // Homes appear outwards from the entrance.
    const start = layout.roads[0].centerlineBng[0];
    const far = Math.max(...layout.plots.map((p) => Math.hypot(p.plotBng[0][0] - start[0], p.plotBng[0][1] - start[1]))) + 1;
    const drawings = Array.from({ length: WAVES }, newDrawing);
    for (const p of layout.plots) drawPlot(drawings[Math.floor((Math.hypot(p.plotBng[0][0] - start[0], p.plotBng[0][1] - start[1]) / far) * WAVES)], p, spacesEach(layout));
    const waves = drawings.map((d) => prepare(d, style, origin));

    const line = new Path2D();
    boundary.forEach(([x, y], i) => line[i ? "lineTo" : "moveTo"](x - e.minX, e.maxY - y));
    line.closePath();
    const lineM = boundary.reduce((sum, p, i) => sum + Math.hypot(p[0] - boundary[(i + 1) % boundary.length][0], p[1] - boundary[(i + 1) % boundary.length][1]), 0);
    const water = new Path2D();
    pond.forEach(([x, y], i) => {
      const [nx, ny] = pond[(i + 1) % pond.length];
      if (i === 0) water.moveTo((pond[pond.length - 1][0] + x) / 2 - e.minX, e.maxY - (pond[pond.length - 1][1] + y) / 2);
      water.quadraticCurveTo(x - e.minX, e.maxY - y, (x + nx) / 2 - e.minX, e.maxY - (y + ny) / 2);
    });

    const fade = (t: number, from: number) => Math.max(0, Math.min(1, (t - from) / FADE_S));
    const draw = (t: number) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const zoom = Math.min(w / (e.width + 2 * MARGIN_M), h / (e.height + 2 * MARGIN_M));
      ctx.setTransform(zoom * dpr, 0, 0, zoom * dpr, ((w - e.width * zoom) / 2) * dpr, ((h - e.height * zoom) / 2) * dpr);
      const mPerPx = 1 / (zoom * dpr);
      const pondOver = (a: number) => {
        ctx.globalAlpha = a;
        ctx.fillStyle = "#8fb7bd";
        ctx.fill(water);
        ctx.strokeStyle = "#dfe9dc";
        ctx.lineWidth = 0.7;
        ctx.stroke(water);
      };
      if (t >= END_S) {
        ctx.globalAlpha = 1;
        paintCanvas(ctx, whole, mPerPx);
        pondOver(1);
      } else {
        ctx.globalAlpha = fade(t, GROUND_S);
        if (ctx.globalAlpha > 0) {
          paintCanvas(ctx, ground, mPerPx);
          pondOver(ctx.globalAlpha);
        }
        waves.forEach((wave, i) => {
          ctx.globalAlpha = fade(t, HOMES_S + (i / WAVES) * (END_S - HOMES_S - FADE_S));
          if (ctx.globalAlpha > 0) paintCanvas(ctx, wave, mPerPx);
        });
      }
      ctx.globalAlpha = 1;
      const drawn = Math.min(1, t / LINE_S);
      ctx.setLineDash([lineM * drawn * (2 - drawn), lineM]);
      ctx.strokeStyle = LIGHT_MAP.siteLine;
      ctx.lineWidth = Math.max(1, 2.2 / zoom);
      ctx.stroke(line);
      ctx.setLineDash([]);
    };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    let now = still ? END_S : 0;
    let raf = 0;
    const step = () => {
      now = (performance.now() - began) / 1000;
      draw(now);
      if (now < END_S) raf = requestAnimationFrame(step);
    };
    if (still) draw(END_S);
    else raf = requestAnimationFrame(step);
    const resized = new ResizeObserver(() => now >= END_S && draw(now));
    resized.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      resized.disconnect();
    };
  }, [boundary, pond, layout]);
  const e = extentOf(boundary);
  return <canvas ref={ref} role="img" aria-label={label} className={className} style={{ aspectRatio: (e.width + 2 * MARGIN_M) / (e.height + 2 * MARGIN_M) }} />;
}
