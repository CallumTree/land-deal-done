// The first time a piece of land gets a design, it draws itself: the roads
// run out from the entrance and the homes land along them as they pass.
// Once for each piece of land, and never on a drag. The last frame is the
// same drawing the map shows from then on.
//
// After that, going from one design to another only moves what changed.

import * as rules from "@/engine/rules";
import { nearestOnPath, pathAt, pathLength } from "@/engine/roadPath";
import type { BNGPoint, LayoutResult, PlacedPlot } from "@/engine/types";
import { drawPlot, drawTree } from "./homes";
import { drawGreens, drawRoads, treesOn, type RoadLines } from "./land";
import { newDrawing, put, type Drawing } from "./shapes";
import { drawSite, spacesEach, type DrawingInputs } from "./siteDrawing";

/** How long the roads take to reach their ends. */
const ROADS_MS = 900;
/** How long one home takes to land. */
const LAND_MS = 240;
export const ARRIVAL_MS = ROADS_MS + LAND_MS;
/** Fast away from the entrance, easing into the far end. */
const POWER = 1.7;
const reached = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t / ROADS_MS))) ** POWER;
const reachedAt = (share: number) => ROADS_MS * (1 - (1 - Math.min(1, share)) ** (1 / POWER));

/** Something still on its way down: drawn on its own, about its own middle. */
export interface Landing {
  id: string;
  drawing: Drawing;
  middle: BNGPoint;
  /** 0 when it starts, 1 when it's down. */
  done: number;
}

export interface Arrival {
  ms: number;
  at: (t: number) => { drawing: Drawing; landing: Landing[] };
}

/** How far along the roads each road starts, measured from the entrance. */
export function roadStarts(lines: BNGPoint[][]): number[] {
  const starts: (number | null)[] = lines.map((_, i) => (i === 0 ? 0 : null));
  for (let again = true; again; ) {
    again = false;
    lines.forEach((line, i) => {
      if (starts[i] !== null) return;
      lines.forEach((parent, j) => {
        const from = starts[j];
        if (starts[i] !== null || j === i || from === null || parent.length < 2) return;
        const near = nearestOnPath(parent, line[0]);
        if (near.distanceM > 0.3) return;
        starts[i] = from + near.at * pathLength(parent);
        again = true;
      });
    });
  }
  return starts.map((s) => s ?? 0);
}

/** The first `m` metres of a road. */
export function upTo(line: BNGPoint[], m: number): BNGPoint[] {
  const out: BNGPoint[] = [line[0]];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const step = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (run + step >= m) return [...out, pathAt(line, m).point];
    run += step;
    out.push(line[i]);
  }
  return out;
}

const middleOf = (ring: BNGPoint[]): BNGPoint => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];

/** The middle of a plot's front edge: the road it's on is the one there, whatever it backs on to. */
export const frontOf = (p: PlacedPlot): BNGPoint => [(p.plotBng[0][0] + p.plotBng[1][0]) / 2, (p.plotBng[0][1] + p.plotBng[1][1]) / 2];

/** How far you'd travel from the entrance to be outside each point, m. */
export function travelTo(layout: LayoutResult, entrance: BNGPoint | null): { to: (p: BNGPoint) => number; starts: number[]; furthest: number } {
  const lines = layout.roads.map((r) => r.centerlineBng).filter((l) => l.length > 1);
  const starts = roadStarts(lines);
  const lengths = lines.map(pathLength);
  const from = entrance ?? layout.plots[0]?.plotBng[0] ?? [0, 0];
  const to = (p: BNGPoint) => {
    if (lines.length === 0) return Math.hypot(p[0] - from[0], p[1] - from[1]);
    const near = lines.map((l, i) => ({ i, ...nearestOnPath(l, p) })).reduce((a, b) => (b.distanceM < a.distanceM ? b : a));
    return starts[near.i] + near.at * lengths[near.i];
  };
  const furthest = lines.length > 0 ? Math.max(...lines.map((_, i) => starts[i] + lengths[i])) : Math.max(1, ...layout.plots.map((p) => to(frontOf(p))));
  return { to, starts, furthest };
}

export function arrivalOf({ boundary, layout, zones }: DrawingInputs & { layout: LayoutResult }, entrance: BNGPoint | null): Arrival {
  const like = layout.roads[0];
  const size = { widthM: like?.widthM ?? rules.ROAD_WIDTH_M, pavementM: like?.pavementWidthM ?? rules.PAVEMENT_WIDTH_M };
  const lines = layout.roads.map((r) => r.centerlineBng).filter((l) => l.length > 1);
  const roads: RoadLines = { lines, ...size };
  const { to, starts, furthest } = travelTo(layout, entrance);
  const lengths = lines.map(pathLength);
  const spaces = spacesEach(layout);
  const nothingHere = zones.filter((z) => z.bars === "everything").map((z) => z.polygon);

  const one = (id: string, middle: BNGPoint, draw: (d: Drawing) => void, by = middle) => {
    const own = { ...newDrawing(), coarse: true };
    draw(own);
    // A home lands just after the road has gone past it.
    return { id, middle, draw, drawing: own, starts: reachedAt((to(by) + 5) / furthest) };
  };
  const green = layout.greensBng?.[0];
  const things = [
    ...(green && green.length > 2 ? [one("green", middleOf(green), (d) => drawGreens(d, layout))] : []),
    ...layout.plots.map((p) => one(p.id, middleOf(p.plotBng), (d) => drawPlot(d, p, spaces), frontOf(p))),
    ...treesOn(layout, roads, boundary, zones).map((t) => one(`tree ${t.seed}`, t.at, (d) => drawTree(d, t.at, t.r, t.seed))),
  ];
  const heads = (layout.turningHeadsBng ?? []).map((h) => ({ h, at: to(middleOf(h)) }));

  return {
    ms: ARRIVAL_MS,
    at: (t) => {
      const d: Drawing = { ...newDrawing(), coarse: true };
      put(d, "ground", boundary);
      const landing: Landing[] = [];
      for (const { id, middle, draw, drawing, starts: from } of things) {
        if (t < from) continue;
        const done = (t - from) / LAND_MS;
        if (done >= 1) draw(d);
        else landing.push({ id, middle, drawing, done });
      }
      // Words wait until it's all there.
      d.labels = [];
      const front = reached(t) * furthest;
      const built = lines.map((l, i) => ({ l, m: Math.min(lengths[i], front - starts[i]) })).filter((r) => r.m > 1);
      if (built.length > 0) {
        const laid = { ...layout, turningHeadsBng: heads.filter((x) => x.at <= front + 1).map((x) => x.h) };
        drawRoads(d, laid, { lines: built.map((r) => upTo(r.l, r.m)), ...size }, boundary, nothingHere, true);
      }
      return { drawing: d, landing };
    },
  };
}

/** How long the homes that changed take, first to last. */
const SPREAD_MS = 240;
export const CHANGE_MS = SPREAD_MS + LAND_MS;
/** The same home in the same place. */
const homeKeyOf = (p: PlacedPlot) => `${p.houseType} ${p.plotBng.slice(0, 3).map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" ")}`;

/**
 * From one design to the next on the same land. Homes that haven't moved
 * stay exactly where they are; the new ones land, nearest the entrance
 * first. Null when it's all the same, or there's nothing to compare.
 */
export function changeOf(was: LayoutResult, inputs: DrawingInputs & { layout: LayoutResult }, entrance: BNGPoint | null): Arrival | null {
  const { layout } = inputs;
  const had = new Set(was.plots.map(homeKeyOf));
  const fresh = layout.plots.filter((p) => !had.has(homeKeyOf(p)));
  if (fresh.length === 0 || was.plots.length === 0) return null;
  const { to, furthest } = travelTo(layout, entrance);
  const spaces = spacesEach(layout);
  const isNew = new Set(fresh.map((p) => p.id));
  // Everything else, drawn once. The new homes go over the gaps left for them.
  const drawing = drawSite({ ...inputs, leaveOut: (id) => isNew.has(id) });
  const things = fresh.map((p) => {
    const own: Drawing = { ...newDrawing(), coarse: true };
    drawPlot(own, p, spaces);
    return { id: p.id, middle: middleOf(p.plotBng), drawing: own, starts: SPREAD_MS * Math.min(1, to(frontOf(p)) / furthest) };
  });
  return {
    ms: CHANGE_MS,
    at: (t) => ({ drawing, landing: things.filter((x) => t >= x.starts).map(({ starts, ...x }) => ({ ...x, done: Math.min(1, (t - starts) / LAND_MS) })) }),
  };
}
