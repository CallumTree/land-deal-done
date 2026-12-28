// The ground between the plots: roads with real corners and kerbs, the
// green, and planting on whatever land is left over.

import { clipToSite } from "@/engine/clip";
import * as geo from "@/engine/geometry";
import * as rules from "@/engine/rules";
import { distanceToPath, nearestOnPath, pathLength, roadOutline } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult, RestrictionBars } from "@/engine/types";
import { greenShapes } from "../greens";
import { drawTree, frameOf } from "./homes";
import { chance, newDrawing, put, type Drawing } from "./shapes";

/** Radius of the kerb where two roads meet, m. */
const CORNER_M = 4;
/** Turning places are drawn round-cornered. The engine keeps the whole square clear. */
const HEAD_CORNER_M = 5.5;

const middle = (r: BNGPolygon): BNGPoint => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
const discOf = ([x, y]: BNGPoint, r: number, n = 44): BNGPolygon => Array.from({ length: n }, (_, i): BNGPoint => [x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]);

/** A turning place made `grow` bigger all round, its corners rounded except where the road itself runs through one. */
function rounded(ring: BNGPolygon, grow: number, lines: BNGPoint[][], widthM: number): BNGPolygon {
  const c = middle(ring);
  const [u, v] = [geo.sub(ring[1], ring[0]), geo.sub(ring[3], ring[0])];
  const [hw, hd] = [geo.length(u) / 2 + grow, geo.length(v) / 2 + grow];
  const [ux, vx] = [geo.normalize(u), geo.normalize(v)];
  const out: BNGPolygon = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    const corner = geo.add(c, geo.add(geo.scale(ux, sx * hw), geo.scale(vx, sy * hd)));
    const r = lines.some((l) => distanceToPath(l, corner) < widthM / 2 + grow + 2.5) ? 0.01 : HEAD_CORNER_M + grow;
    for (let i = 0; i <= 8; i++) {
      const a = ((from + i / 8) * Math.PI) / 2;
      out.push(geo.add(c, geo.add(geo.scale(ux, sx * (hw - r) + Math.cos(a) * r), geo.scale(vx, sy * (hd - r) + Math.sin(a) * r))));
    }
  }
  return out;
}

/** The rounded corners where a side road leaves another road. */
function cornersOf(side: BNGPoint[], parent: BNGPoint[], widthM: number): BNGPolygon[] {
  const from = side[0];
  const s = geo.normalize(geo.sub(side[1], from));
  let k = 1;
  for (let i = 1; i < parent.length; i++) if (geo.distancePointToSegment(from, parent[i - 1], parent[i]) < geo.distancePointToSegment(from, parent[k - 1], parent[k])) k = i;
  const t = geo.normalize(geo.sub(parent[k], parent[k - 1]));
  const n: BNGPoint = geo.dot([-t[1], t[0]], s) >= 0 ? [-t[1], t[0]] : [t[1], -t[0]];
  const lean = geo.dot(n, s);
  if (lean < 0.35) return [];
  const half = widthM / 2;
  const out: BNGPolygon[] = [];
  for (const way of [1, -1]) {
    const d1 = geo.scale(t, way);
    // Off the end of the parent there is no corner to round.
    const end = way > 0 ? parent[parent.length - 1] : parent[0];
    const m: BNGPoint = geo.dot([-s[1], s[0]], d1) >= 0 ? [-s[1], s[0]] : [s[1], -s[0]];
    const e0 = geo.add(from, geo.scale(n, half));
    const f0 = geo.add(from, geo.scale(m, half));
    const p = geo.lineIntersection(e0, geo.add(e0, t), f0, geo.add(f0, s));
    if (!p) continue;
    const open = Math.acos(Math.max(-1, Math.min(1, geo.dot(d1, s))));
    const along = CORNER_M / Math.tan(open / 2);
    if (geo.dot(geo.sub(end, from), d1) < half + along || along > pathLength(side) / 2) continue;
    const centre = geo.add(p, geo.scale(geo.normalize(geo.add(d1, s)), CORNER_M / Math.sin(open / 2)));
    const a = geo.sub(geo.add(p, geo.scale(d1, along)), centre);
    const b = geo.sub(geo.add(p, geo.scale(s, along)), centre);
    const turn = Math.atan2(a[0] * b[1] - a[1] * b[0], geo.dot(a, b));
    // Started a little inside the road, so no hairline shows where they meet.
    const inside = geo.sub(p, geo.scale(geo.add(d1, s), 0.4));
    out.push([inside, geo.sub(geo.add(p, geo.scale(d1, along)), geo.scale(s, 0.4)), ...Array.from({ length: 9 }, (_, i) => geo.rotateAround(geo.add(centre, a), centre, (turn * i) / 8)), geo.sub(geo.add(p, geo.scale(s, along)), geo.scale(d1, 0.4))]);
  }
  return out;
}

/** "Give way" lines across the side a car leaves on. */
function giveWay(d: Drawing, at: BNGPoint, out: BNGPoint, widthM: number) {
  // Driving on the left, towards the junction.
  const left: BNGPoint = [out[1], -out[0]];
  for (const row of [0, 0.45])
    for (let x = 0.3; x + 0.55 < widthM / 2; x += 0.85) {
      const p = geo.add(at, geo.add(geo.scale(out, row), geo.scale(left, x)));
      put(d, "roadMarks", [p, geo.add(p, geo.scale(left, 0.55))]);
    }
}

export interface RoadLines {
  lines: BNGPoint[][];
  widthM: number;
  pavementM: number;
  /** Highlighted roads. */
  lit?: (road: number) => boolean;
  /** The road that breaks a rule, or -1. */
  broken?: number;
}

/** `quick`: pavements as plain strips, for while something is being dragged. */
export function drawRoads(d: Drawing, layout: LayoutResult | null, roads: RoadLines, boundary: BNGPolygon, nothingHere: BNGPolygon[], quick: boolean) {
  const { widthM, pavementM, lit = () => false, broken = -1 } = roads;
  // Where a road turns into another at its very end, the bend goes round
  // rather than leaving a square corner sticking out.
  const bends: { road: number; at: BNGPoint }[] = [];
  const lines = roads.lines.map((line, i) => {
    const total = pathLength(line);
    const turnsOff = roads.lines.flatMap((l, j) => (j > i && l.length > 1 && geo.length(geo.sub(l[0], line[line.length - 1])) < widthM && distanceToPath(line, l[0]) < 0.05 ? [l[0]] : []))[0];
    if (!turnsOff) return line;
    bends.push({ road: i, at: turnsOff });
    const { at } = nearestOnPath(line, turnsOff);
    const kept = line.filter((_, k) => k === 0 || pathLength(line.slice(0, k + 1)) < at * total - 0.01);
    return [...kept, turnsOff];
  });
  const outlines = lines.map((l) => roadOutline(l, widthM));
  const squares = broken >= 0 ? [] : (layout?.turningHeadsBng ?? []).filter((h) => h.length >= 4);
  const heads = squares.map(middle);
  const circles = squares.map((h) => rounded(h, 0, lines, widthM));
  const corners: { road: number; ring: BNGPolygon }[] = [];
  lines.forEach((line, i) => {
    if (i === 0 || line.length < 2) return;
    const parent = lines.find((l, j) => j !== i && distanceToPath(l, line[0]) < 0.05);
    if (!parent) return;
    for (const ring of cornersOf(line, parent, widthM)) corners.push({ road: i, ring });
    giveWay(d, geo.add(line[0], geo.scale(geo.normalize(geo.sub(line[1], line[0])), widthM / 2 + 0.35)), geo.normalize(geo.sub(line[1], line[0])), widthM);
  });
  if (lines[0]?.length > 1) giveWay(d, geo.add(lines[0][0], geo.scale(geo.normalize(geo.sub(lines[0][1], lines[0][0])), 0.4)), geo.normalize(geo.sub(lines[0][1], lines[0][0])), widthM);

  if (broken < 0) {
    const wide = [...lines.map((l) => roadOutline(l, widthM + 2 * pavementM)).filter((r) => r !== null), ...squares.map((h) => rounded(h, pavementM, lines, widthM)), ...bends.map((b) => discOf(b.at, widthM / 2 + pavementM))];
    if (quick || !layout) for (const r of wide) put(d, "pavement", geo.ensureCCW(r));
    else {
      const cut = [...outlines.filter((r) => r !== null), ...circles, ...bends.map((b) => discOf(b.at, widthM / 2)), ...nothingHere.filter((z) => z.length >= 3), ...layout.plots.map((p) => p.plotBng)];
      for (const rings of clipToSite(wide, boundary, cut) ?? []) rings.forEach((r, i) => put(d, "pavement", i === 0 ? geo.ensureCCW(r) : geo.ensureCCW(r).reverse()));
    }
  }
  const tarmac = (ring: BNGPolygon, road: number) => {
    const r = geo.ensureCCW(ring);
    put(d, "kerb", r);
    if (lit(road)) put(d, "lit", r);
    put(d, road === broken ? "broken" : "road", r);
  };
  outlines.forEach((o, i) => o && tarmac(o, i));
  for (const c of corners) tarmac(c.ring, c.road);
  for (const b of bends) tarmac(discOf(b.at, widthM / 2), b.road);
  circles.forEach((c, i) => tarmac(c, lines.findIndex((l) => Math.hypot(l[l.length - 1][0] - heads[i][0], l[l.length - 1][1] - heads[i][1]) < 12)));
}

/**
 * The roads exactly as they're drawn, for anything that has to match them: rounded corners, bends and turning places included.
 * With the site, pavements stop at the red line and at homes. A hole in one runs the other way round.
 */
export function roadShapes(layout: LayoutResult, site?: BNGPolygon): { tarmac: BNGPolygon[]; pavement: BNGPolygon[]; joins: BNGPolygon[] } {
  const like = layout.roads[0];
  if (!like) return { tarmac: [], pavement: [], joins: [] };
  const d = newDrawing();
  const lines = layout.roads.map((r) => r.centerlineBng).filter((l) => l.length > 1);
  drawRoads(d, layout, { lines, widthM: like.widthM, pavementM: like.pavementWidthM }, site ?? [], [], !site);
  const tarmac = d.shapes.get("road") ?? [];
  // The roads themselves go down first, one shape each. What's after them is where they meet, bend and end.
  return { tarmac, pavement: d.shapes.get("pavement") ?? [], joins: tarmac.slice(lines.length) };
}

/** The part of a polygon on the left of a line through `p` running along `dir`. */
function cutBy(poly: BNGPolygon, p: BNGPoint, dir: BNGPoint): BNGPolygon {
  const side = (q: BNGPoint) => dir[0] * (q[1] - p[1]) - dir[1] * (q[0] - p[0]);
  const out: BNGPolygon = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const [sa, sb] = [side(a), side(b)];
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) out.push(geo.add(a, geo.scale(geo.sub(b, a), sa / (sa - sb))));
  });
  return out;
}

const STRIPE_M = 2.6;

export function drawGreens(d: Drawing, layout: LayoutResult) {
  for (const ring of greenShapes(layout)) put(d, "green", geo.ensureCCW(ring));
  const main = layout.greensBng?.[0];
  if (!main || main.length < 3) return;
  let [a, b] = [main[0], main[1]];
  main.forEach((p, i) => {
    const q = main[(i + 1) % main.length];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) > Math.hypot(b[0] - a[0], b[1] - a[1])) [a, b] = [p, q];
  });
  const dir = geo.normalize(geo.sub(b, a));
  const across: BNGPoint = [-dir[1], dir[0]];
  const reach = main.map((p) => geo.dot(geo.sub(p, a), across));
  for (let s = Math.min(...reach); s < Math.max(...reach); s += 2 * STRIPE_M) {
    const strip = cutBy(cutBy(main, geo.add(a, geo.scale(across, s)), dir), geo.add(a, geo.scale(across, s + STRIPE_M)), geo.scale(dir, -1));
    if (strip.length > 2) put(d, "mown", strip);
  }
  const m2 = geo.area(main);
  const [w, h] = [0, 1].map((k) => Math.max(...main.map((p) => p[k])) - Math.min(...main.map((p) => p[k])));
  if (Math.min(w, h) > 12) {
    const at = middle(main);
    d.labels.push({ at: [at[0], at[1] + 1.3], text: "Green", sizeM: 2, kind: "land", upTo: 0.45 });
    d.labels.push({ at: [at[0], at[1] - 1.5], text: `${(Math.round(m2 / 10) * 10).toLocaleString("en-GB")} m²`, sizeM: 1.6, kind: "land", upTo: 0.45 });
  }
}

export interface ClearLand {
  polygon: BNGPolygon;
  bars: RestrictionBars;
}

const toEdge = (p: BNGPoint, ring: BNGPolygon) => {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) best = Math.min(best, geo.distancePointToSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return best;
};

/** Measures how far a point on the site is from everything built, m. Negative = on it. */
function spareLand(layout: LayoutResult, roads: RoadLines, zones: ClearLand[]) {
  const plots = layout.plots.map((p) => {
    const f = frameOf(p);
    return { a: p.plotBng[0], ...f, c: f.at(f.widthM / 2, f.depthM / 2), far: (Math.hypot(f.widthM, f.depthM) / 2 + 5) ** 2 };
  });
  const heads = (layout.turningHeadsBng ?? []).map(middle);
  const clearOf = zones.map((z) => ({ ring: z.polygon, m: z.bars === "buildings" ? 1.5 : 1 })).filter((z) => z.ring.length >= 3);
  return (p: BNGPoint): number => {
    let room = Infinity;
    for (const { a, u, v, widthM, depthM, c, far } of plots) {
      if ((p[0] - c[0]) * (p[0] - c[0]) + (p[1] - c[1]) * (p[1] - c[1]) > far) continue;
      const [dx, dy] = [p[0] - a[0], p[1] - a[1]];
      const x = dx * u[0] + dy * u[1];
      const y = dx * v[0] + dy * v[1];
      const [ox, oy] = [Math.max(-x, x - widthM, 0), Math.max(-y, y - depthM, 0)];
      if (ox === 0 && oy === 0) return -1;
      room = Math.min(room, Math.hypot(ox, oy) + 0.3);
    }
    for (const l of roads.lines) room = Math.min(room, distanceToPath(l, p) - roads.widthM / 2 - roads.pavementM);
    for (const h of heads) room = Math.min(room, Math.hypot(p[0] - h[0], p[1] - h[1]) - rules.TURNING_HEAD_DIAMETER_M / 2 - roads.pavementM);
    for (const z of clearOf) {
      if (geo.pointInPolygon(p, z.ring)) return -1;
      room = Math.min(room, toEdge(p, z.ring) - z.m);
    }
    return room;
  };
}

const TREE_GRID_M = 6;
const TUFT_GRID_M = 2.6;

export interface Tree {
  at: BNGPoint;
  r: number;
  seed: number;
}

/** One spot in each square of a fixed grid laid over the country, so what stands there stays put while roads and homes move about. */
function* spots(boundary: BNGPolygon, step: number, salt: number): Generator<{ p: BNGPoint; seed: number }> {
  const xs = boundary.map((p) => p[0]);
  const ys = boundary.map((p) => p[1]);
  const [x1, y0, y1] = [Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let i = Math.floor(Math.min(...xs) / step); i * step < x1; i++)
    for (let j = Math.floor(y0 / step); j * step < y1; j++) {
      const seed = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
      const p: BNGPoint = [(i + chance(seed, salt)) * step, (j + chance(seed, salt + 1)) * step];
      if (geo.pointInPolygon(p, boundary)) yield { p, seed };
    }
}

/** Trees on land nothing is built on: along the edges mostly, and round the green rather than on it. */
export function treesOn(layout: LayoutResult, roads: RoadLines, boundary: BNGPolygon, zones: ClearLand[]): Tree[] {
  const room = spareLand(layout, roads, zones);
  const green = layout.greensBng?.[0];
  const trees: Tree[] = [];
  for (const { p, seed } of spots(boundary, TREE_GRID_M, 1)) {
    const roll = chance(seed, 3);
    if (roll > 0.8) continue;
    const edge = toEdge(p, boundary);
    if (edge < 0.5) continue;
    const odds = green && geo.pointInPolygon(p, green) ? (toEdge(p, green) < 4.5 ? 0.6 : 0.03) : edge < 7 ? 0.8 : 0.3;
    if (roll > odds) continue;
    const free = Math.min(room(p), edge + 1);
    if (free >= 1.2) trees.push({ at: p, r: Math.min(free, 1.9 + chance(seed, 4) * 2.2), seed });
  }
  return trees;
}

/** Rough grass, only seen close up. */
export function drawTufts(d: Drawing, layout: LayoutResult, roads: RoadLines, boundary: BNGPolygon, zones: ClearLand[]) {
  const room = spareLand(layout, roads, zones);
  const green = layout.greensBng?.[0];
  for (const { p } of spots(boundary, TUFT_GRID_M, 5)) {
    if (room(p) < 0.4 || (green && geo.pointInPolygon(p, green))) continue;
    put(d, "tufts", [[p[0] - 0.22, p[1] + 0.3], p, [p[0] + 0.05, p[1] + 0.42]]);
    put(d, "tufts", [p, [p[0] + 0.28, p[1] + 0.26]]);
  }
}

export const drawTrees = (d: Drawing, trees: Tree[]) => trees.forEach((t) => drawTree(d, t.at, t.r, t.seed));
