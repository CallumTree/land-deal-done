// What the Levels view writes on the plan: contours of the real ground,
// every floor, how steep each road is, and the walls.

import type { Ground } from "@/engine/ground";
import { LEAST_WALL_M, type Levels, type Wall } from "@/engine/levels";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { oneIn, type Slope } from "@/lib/ground/slope";
import { contoursIn, contourStep, labelAt, type Contour } from "./contours";

export interface GroundPicture {
  contours: (Contour & { bold: boolean; label: BNGPoint | null })[];
  walls: Wall[];
  /** Finished floor of each home, metres above sea level. */
  floors: { p: BNGPoint; text: string; turn: number }[];
  /** How steep a road is, written every so often along it. */
  slopes: { p: BNGPoint; text: string }[];
}

/** Metres between slopes written on a road. */
const SLOPE_EVERY_M = 45;

export function groundPicture(ground: Ground, site: BNGPolygon, slope: Slope, layout: LayoutResult | null, levels: Levels | null): GroundPicture {
  const step = contourStep(slope.high.z - slope.low.z);
  const contours = contoursIn(ground, site, step).map((c) => {
    const bold = Math.abs(c.z / (step * 5) - Math.round(c.z / (step * 5))) < 1e-6;
    return { ...c, bold, label: bold || slope.high.z - slope.low.z < step * 6 ? labelAt(c, slope.low.p, slope.high.p) : null };
  });
  const floors = (levels && layout ? levels.homes : []).map((h, i) => {
    const { footprintBng: f, plotBng: [a, b] } = layout!.plots[i];
    // Written up the house where it's too narrow to write across.
    const across = Math.atan2(b[1] - a[1], b[0] - a[0]) + (Math.hypot(b[0] - a[0], b[1] - a[1]) < 8.5 ? Math.PI / 2 : 0);
    // Never upside down. The map turns clockwise.
    const turn = -Math.atan(Math.tan(across));
    return { p: [f.reduce((s, p) => s + p[0], 0) / f.length, f.reduce((s, p) => s + p[1], 0) / f.length] as BNGPoint, text: h.floor.toFixed(2), turn };
  });
  const slopes = (levels?.roads ?? []).flatMap(({ stations }) => {
    const long = stations[stations.length - 1].at;
    const n = Math.max(1, Math.round(long / SLOPE_EVERY_M));
    return Array.from({ length: n }, (_, k) => {
      const [from, to] = [(k / n) * long, ((k + 1) / n) * long];
      const part = stations.filter((s) => s.at >= from && s.at <= to);
      // Clear of the handle in the middle of the road.
      const middle = part[Math.floor(part.length * 0.3)] ?? stations[0];
      const [a, b] = [part[0] ?? stations[0], part[part.length - 1] ?? stations[stations.length - 1]];
      return { p: middle.p, text: oneIn(Math.abs(b.z - a.z) / Math.max(1, b.at - a.at)) };
    });
  });
  return { contours, walls: (levels?.walls ?? []).filter((w) => w.tallestM >= LEAST_WALL_M), floors, slopes };
}
