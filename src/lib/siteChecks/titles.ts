// How many registered freeholds a piece of land is in, from HM Land
// Registry's outlines. The outlines only show roughly where a title is, and
// a red line drawn by hand clips the neighbours, so it goes by how much of
// the land each one holds and not by which ones it touches.

import proj4 from "proj4";
import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { EPSG_27700_PROJ4 } from "@/map/osTiles";

/** Pieces, each an outline and then any holes in it. */
export type Shape = BNGPolygon[][];

/** From the text Planning Data sends, in longitude and latitude. */
export function shapeOf(wkt: string): Shape {
  const nested = JSON.parse(wkt.slice(wkt.indexOf("(")).replace(/(-?[\d.]+) (-?[\d.]+)/g, "[$1,$2]").replaceAll("(", "[").replaceAll(")", "]"));
  const pieces: [number, number][][][] = wkt.startsWith("MULTI") ? nested : [nested];
  return pieces.map((rings) => rings.map((ring) => ring.map((p) => proj4("WGS84", EPSG_27700_PROJ4, p) as BNGPoint)));
}

const holds = (shape: Shape, p: BNGPoint) => shape.some(([outer, ...holes]) => geo.pointInPolygon(p, outer) && !holes.some((h) => geo.pointInPolygon(p, h)));

/** A title with less of the land than this is a neighbour's, clipped by the line. */
const LEAST_PCT = 2;
const POINTS = 900;
/** How far off the line to look: the two maps don't agree to the metre. */
const OFF_THE_LINE_M = 3;

export function titlesOn(site: BNGPolygon, shapes: Shape[]): { titles: number; unregisteredPct: number } {
  const step = Math.sqrt(geo.area(site) / POINTS);
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const inside: BNGPoint[] = [];
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) {
    for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) if (geo.pointInPolygon([x, y], site)) inside.push([x, y]);
  }
  const clear = inside.filter((p) => site.every((a, i) => geo.distancePointToSegment(p, a, site[(i + 1) % site.length]) >= OFF_THE_LINE_M));
  const points = clear.length > 0 ? clear : inside;
  if (points.length === 0) return { titles: 0, unregisteredPct: 100 };
  const share = (n: number) => (100 * n) / points.length;
  return {
    titles: shapes.filter((s) => share(points.filter((p) => holds(s, p)).length) >= LEAST_PCT).length,
    unregisteredPct: share(points.filter((p) => !shapes.some((s) => holds(s, p))).length),
  };
}
