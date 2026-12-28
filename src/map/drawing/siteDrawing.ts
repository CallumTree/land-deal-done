// Puts a whole site drawing together. The map, the report and the front
// page all show what this returns.

import * as rules from "@/engine/rules";
import { nearestOnPath, pathAt, pathLength } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { drawPlot, frameOf } from "./homes";
import { drawGreens, drawRoads, drawTrees, drawTufts, treesOn, type ClearLand, type RoadLines } from "./land";
import { newDrawing, put, type Drawing } from "./shapes";

export interface DrawingInputs {
  boundary: BNGPolygon;
  layout: LayoutResult | null;
  zones: ClearLand[];
  /** Roads as they are under the finger, when that is ahead of the layout. */
  roadLines?: BNGPoint[][] | null;
  lit?: (road: number) => boolean;
  /** The road that breaks a rule, or -1. Then only the roads are drawn. */
  broken?: number;
  /** Something is being dragged: leave out what takes longest and is seen least. */
  quick?: boolean;
  /** Homes to leave a gap for, by plot. */
  leaveOut?: (plotId: string) => boolean;
}

/** Spaces each home was given. */
export const spacesEach = (layout: LayoutResult) => Math.max(1, Math.round(layout.parkingSpacesBng.length / Math.max(1, layout.plots.length)) || rules.PARKING_SPACES_PER_UNIT);

/** Numbered as on a real plan: out along one side of each road and back along the other. */
export function plotNumbers(layout: LayoutResult): Map<string, number> {
  const roads = layout.roads.map((r) => r.centerlineBng);
  const placed = layout.plots.map((p) => {
    const front: BNGPoint = [(p.plotBng[0][0] + p.plotBng[1][0]) / 2, (p.plotBng[0][1] + p.plotBng[1][1]) / 2];
    const near = roads.map((path, road) => ({ road, path, ...nearestOnPath(path, front) })).sort((a, b) => a.distanceM - b.distanceM)[0];
    if (!near) return { id: p.id, road: 0, side: 0, at: front[0] };
    const { point, dir } = pathAt(near.path, near.at * pathLength(near.path));
    const side = dir[0] * (front[1] - point[1]) - dir[1] * (front[0] - point[0]) > 0 ? 0 : 1;
    // Homes round the end of a road share the same nearest point, so go by how far past it they are.
    const past = (front[0] - point[0]) * dir[0] + (front[1] - point[1]) * dir[1];
    return { id: p.id, road: near.road, side, at: near.at * pathLength(near.path) + past };
  });
  placed.sort((a, b) => a.road - b.road || a.side - b.side || (a.side ? b.at - a.at : a.at - b.at));
  return new Map(placed.map((p, i) => [p.id, i + 1]));
}

export function drawSite({ boundary, layout, zones, roadLines, lit, broken = -1, quick = false, leaveOut }: DrawingInputs): Drawing {
  const d = newDrawing();
  d.coarse = quick;
  if (boundary.length < 3) return d;
  put(d, "ground", boundary);
  if (!layout) return d;
  const like = layout.roads[0];
  const roads: RoadLines = {
    lines: like ? (roadLines ?? layout.roads.map((r) => r.centerlineBng)) : [],
    widthM: like?.widthM ?? rules.ROAD_WIDTH_M,
    pavementM: like?.pavementWidthM ?? rules.PAVEMENT_WIDTH_M,
    lit,
    broken,
  };
  const nothingHere = zones.filter((z) => z.bars === "everything").map((z) => z.polygon);
  if (broken < 0) {
    drawGreens(d, layout);
    const spaces = spacesEach(layout);
    // Numbers chase each other about mid-drag, so they wait until it is let go.
    const numbers = quick ? null : plotNumbers(layout);
    layout.plots.forEach((p) => {
      if (leaveOut?.(p.id)) return;
      drawPlot(d, p, spaces);
      if (!numbers) return;
      const f = frameOf(p);
      d.labels.push({ at: f.at(f.widthM / 2, f.houseBackM + (f.depthM - f.houseBackM) * 0.52), text: String(numbers.get(p.id)), sizeM: 1.7, kind: "plot", upTo: 0.32 });
    });
    if (layout.plots.length > 0) {
      drawTrees(d, treesOn(layout, roads, boundary, zones));
      d.closeUp = () => drawTufts(d, layout, roads, boundary, zones);
    }
  }
  drawRoads(d, layout, roads, boundary, nothingHere, quick);
  return d;
}
