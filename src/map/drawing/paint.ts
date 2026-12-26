// Puts a drawing on a canvas (the map) or into SVG paths (print and the
// small plans). Both go through the same list of parts in the same order.

import type { BNGPoint } from "@/engine/types";
import { CLOSE_UP, ROLES, trace, type Drawing, type Label, type Pen, type Role } from "./shapes";
import type { Paint, Style } from "./styles";

/** The parts worth drawing at this size, bottom first. */
function* partsOf(d: Drawing, style: Style, mPerPx: number): Generator<{ role: Role; paint: Paint; shapes: BNGPoint[][] }> {
  if (mPerPx <= CLOSE_UP && d.closeUp) {
    d.closeUp();
    d.closeUp = undefined;
  }
  for (const [role, rule] of ROLES) {
    const shapes = d.shapes.get(role);
    if (!shapes || (rule.upTo !== undefined && mPerPx > rule.upTo)) continue;
    const paint = style.paint(role);
    if (paint) yield { role, paint, shapes };
  }
}

const strokeM = (p: Paint, mPerPx: number) => Math.max(p.widthM ?? 0, (p.minPx ?? 0) * mPerPx);

const EVEN: ReadonlySet<Role> = new Set(["pavement"]);

/** A drawing measured from its own corner and ready to paint again and again, however the map moves. */
export interface Prepared {
  drawing: Drawing;
  style: Style;
  origin: BNGPoint;
  paths: Map<Role, Path2D>;
}

export function prepare(drawing: Drawing, style: Style, origin: BNGPoint): Prepared {
  return { drawing, style, origin, paths: new Map() };
}

/**
 * Paints on a canvas whose transform already takes metres from the
 * drawing's origin (north up) to pixels.
 */
export function paintCanvas(ctx: CanvasRenderingContext2D, p: Prepared, mPerPx: number, only?: (role: Role) => boolean) {
  ctx.lineJoin = ctx.lineCap = "round";
  for (const { role, paint, shapes } of partsOf(p.drawing, p.style, mPerPx)) {
    if (only && !only(role)) continue;
    let path = p.paths.get(role);
    if (!path) {
      path = new Path2D();
      trace(path, role, shapes, p.origin);
      p.paths.set(role, path);
    }
    if (paint.fill) {
      ctx.fillStyle = paint.fill;
      ctx.fill(path, EVEN.has(role) ? "evenodd" : "nonzero");
    }
    if (paint.stroke) {
      ctx.strokeStyle = paint.stroke;
      ctx.lineWidth = strokeM(paint, mPerPx);
      ctx.stroke(path);
    }
  }
}

/** Words that are big enough to read at this size. */
export const labelsAt = (d: Drawing, mPerPx: number): Label[] => d.labels.filter((l) => mPerPx <= l.upTo);

export interface SvgPart {
  role: Role;
  d: string;
  fill: string;
  evenOdd: boolean;
  stroke?: string;
  strokeWidth?: number;
}

/** The same parts as SVG paths, in metres from `origin`. */
export function svgParts(d: Drawing, style: Style, mPerPx: number, origin: BNGPoint, places = 2): SvgPart[] {
  return [...partsOf(d, style, mPerPx)].map(({ role, paint, shapes }) => {
    const out: string[] = [];
    const n = (v: number) => String(Number(v.toFixed(places)));
    const pen: Pen = {
      moveTo: (x, y) => out.push(`M${n(x)} ${n(y)}`),
      lineTo: (x, y) => out.push(`L${n(x)} ${n(y)}`),
      quadraticCurveTo: (a, b, x, y) => out.push(`Q${n(a)} ${n(b)} ${n(x)} ${n(y)}`),
    };
    trace(pen, role, shapes, origin);
    return { role, d: out.join(""), fill: paint.fill ?? "none", evenOdd: EVEN.has(role), ...(paint.stroke && { stroke: paint.stroke, strokeWidth: Number(strokeM(paint, mPerPx).toFixed(3)) }) };
  });
}
