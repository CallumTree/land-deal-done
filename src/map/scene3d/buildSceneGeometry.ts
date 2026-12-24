// Converts the engine's existing BNG-metre output (LayoutResult, the
// boundary polygon) into three.js geometry for the 3D view. Pure
// geometry construction only — never touches generateLayout.ts or any
// engine file; this reads EngineOutput the same way SiteCanvas.tsx (2D)
// already does.
//
// Colours sit on the corners of each triangle; Scene3D lights them. Walls
// are plain render and the roof carries the home's own colour, so the view
// reads like the plan from above.

import * as THREE from "three";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import * as rules from "@/engine/rules";
import { pavementPolygons } from "@/engine/pavements";
import { homeColour, type MapPalette } from "../palette";
import { roadOutline } from "@/engine/roadPath";
import { bngToScene, type SceneOrigin } from "./coords";

/**
 * Storey-to-floor height, metres. A presentation-layer modelling choice
 * for this 3D view (NOT read from the engine, which only tracks STOREY
 * COUNT via rules.STOREYS, never a physical floor height) — 2.7m is a
 * standard UK residential floor-to-floor figure, stated as a modelling
 * assumption, not a citation, the same honesty bar rules.ts itself uses
 * for its own assumptions.
 */
const STOREY_HEIGHT_M = 2.7;
/** Ridge height above the eaves for a modest pitched roof — same modelling-choice status as STOREY_HEIGHT_M above. */
const ROOF_RISE_M = 2.0;
const GARAGE_WALL_M = 2.4;
const GARAGE_ROOF_RISE_M = 1.2;
/** Roofs overhang the walls a little. */
const EAVES_M = 0.3;

type Rgb = [number, number, number];

/** Vertex colours are read as linear light, so convert from the screen colour first. */
function rgb(hex: string): Rgb {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

interface TriBuilder {
  positions: number[];
  colors: number[];
}

function newBuilder(): TriBuilder {
  return { positions: [], colors: [] };
}

function pushTri(
  b: TriBuilder,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  color: [number, number, number]
) {
  b.positions.push(...p0, ...p1, ...p2);
  for (let i = 0; i < 3; i++) b.colors.push(...color);
}

/** p0,p1,p2,p3 in order around a planar, convex quad. */
function pushQuad(
  b: TriBuilder,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  color: [number, number, number]
) {
  pushTri(b, p0, p1, p2, color);
  pushTri(b, p0, p2, p3, color);
}

function finishGeometry(b: TriBuilder): THREE.BufferGeometry | null {
  if (b.positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(b.colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function dedupeClosingPoint(ring: BNGPolygon): BNGPolygon {
  if (ring.length > 1) {
    const [fx, fy] = ring[0];
    const [lx, ly] = ring[ring.length - 1];
    if (fx === lx && fy === ly) return ring.slice(0, -1);
  }
  return ring;
}

/** Walls and a pitched roof on a four-cornered footprint: the only shape the engine makes. */
function addBuilding(b: TriBuilder, footprint: BNGPolygon, origin: SceneOrigin, eaveY: number, riseM: number, wall: Rgb, roof: Rgb) {
  const ring = dedupeClosingPoint(footprint);
  if (ring.length !== 4) return;
  type P2 = [number, number];
  const corners = ring.map((p) => bngToScene(p, origin)) as [P2, P2, P2, P2];
  const at = (p: P2, y: number): [number, number, number] => [p[0], y, p[1]];

  for (let i = 0; i < 4; i++) {
    const [a, n] = [corners[i], corners[(i + 1) % 4]];
    pushQuad(b, at(a, 0), at(n, 0), at(n, eaveY), at(a, eaveY), wall);
  }

  // The ridge runs along the longer sides. Order the corners so c0-c1 is one of them.
  const [p0, p1, p2, p3] = corners;
  const long = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const [c0, c1, c2, c3] = long ? [p0, p1, p2, p3] : [p1, p2, p3, p0];
  const mid = (a: P2, c: P2): P2 => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const ridgeY = eaveY + riseM;
  // Gable walls, in render, up to the ridge.
  const [r0, r1] = [mid(c3, c0), mid(c1, c2)];
  pushTri(b, at(c3, eaveY), at(c0, eaveY), at(r0, ridgeY), wall);
  pushTri(b, at(c1, eaveY), at(c2, eaveY), at(r1, ridgeY), wall);
  // Roof slopes, pushed out past the long walls and down to match the pitch.
  const halfSpan = Math.hypot(c0[0] - r0[0], c0[1] - r0[1]) || 1;
  const out = (p: P2, r: P2): P2 => [p[0] + ((p[0] - r[0]) / halfSpan) * EAVES_M, p[1] + ((p[1] - r[1]) / halfSpan) * EAVES_M];
  const drop = (riseM / halfSpan) * EAVES_M;
  const lift = 0.05;
  pushQuad(b, at(out(c0, r0), eaveY - drop + lift), at(out(c1, r1), eaveY - drop + lift), at(r1, ridgeY + lift), at(r0, ridgeY + lift), roof);
  pushQuad(b, at(out(c2, r1), eaveY - drop + lift), at(out(c3, r0), eaveY - drop + lift), at(r0, ridgeY + lift), at(r1, ridgeY + lift), roof);
}

function addFlatPolygon(b: TriBuilder, ring: BNGPolygon, origin: SceneOrigin, color: [number, number, number], y = 0) {
  const pts = dedupeClosingPoint(ring).map((p) => bngToScene(p, origin));
  if (pts.length < 3) return;
  // Fan triangulation from vertex 0 — every ring here is convex
  // (rectangles from turning circles/plot gardens, or the user-drawn
  // boundary, which the engine already requires to place anything at
  // all), so a simple fan is correct and avoids pulling in an earcut
  // dependency for arbitrary concave polygons v0 never actually produces.
  for (let i = 1; i < pts.length - 1; i++) {
    pushTri(b, [pts[0][0], y, pts[0][1]], [pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], color);
  }
}

/** Any flat polygon, holes included (three.js carries its own triangulator). */
function addFlatShape(b: TriBuilder, rings: BNGPolygon[], origin: SceneOrigin, color: [number, number, number], y: number) {
  const [outer, ...holes] = rings.map((r) => dedupeClosingPoint(r).map((p) => new THREE.Vector2(...bngToScene(p, origin))));
  const all = [outer, ...holes].flat();
  for (const tri of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    const [p, q, r] = tri.map((i): [number, number, number] => [all[i].x, y, all[i].y]);
    pushTri(b, p, q, r, color);
  }
}

export interface SceneGeometries {
  homes: THREE.BufferGeometry | null;
  roads: THREE.BufferGeometry | null;
  gardens: THREE.BufferGeometry | null;
  /** Land kept clear, as a flat see-through patch. */
  restrictions: THREE.BufferGeometry | null;
  /** The red line round the site, as a flat ribbon on the ground. */
  siteLine: THREE.BufferGeometry | null;
}

const SITE_LINE_M = 0.9;

export function buildSceneGeometry(
  layout: LayoutResult | null,
  boundary: BNGPolygon,
  origin: SceneOrigin,
  c: MapPalette,
  restrictionZones: BNGPolygon[] = []
): SceneGeometries {
  const homesB = newBuilder();
  const roadsB = newBuilder();
  const gardensB = newBuilder();
  const restrictionsB = newBuilder();

  const wall = rgb("#f2ede4");
  const garage = rgb(c.garage);
  // Drawn a few centimetres apart, so stacked ground never flickers.
  for (const plot of layout?.plots ?? []) {
    addFlatPolygon(gardensB, plot.plotBng, origin, rgb(c.drive), 0.06);
    if (plot.gardenBng) addFlatPolygon(gardensB, plot.gardenBng, origin, rgb(c.garden), 0.1);
    addBuilding(homesB, plot.footprintBng, origin, rules.STOREYS[plot.houseType] * STOREY_HEIGHT_M, ROOF_RISE_M, wall, rgb(homeColour(c, plot.houseType)));
    if (plot.garageBng) addBuilding(homesB, plot.garageBng, origin, GARAGE_WALL_M, GARAGE_ROOF_RISE_M, wall, garage);
  }
  if (layout) {
    for (const rings of pavementPolygons(layout, boundary, restrictionZones)) addFlatShape(roadsB, rings, origin, rgb(c.pavement), 0.08);
    for (const green of layout.greensBng ?? []) addFlatShape(roadsB, [green], origin, rgb(c.green), 0.08);
    for (const head of layout.turningHeadsBng ?? []) addFlatShape(roadsB, [head], origin, rgb(c.road), 0.12);
    for (const road of layout.roads) {
      const outline = roadOutline(road.centerlineBng, road.widthM);
      if (outline) addFlatShape(roadsB, [outline], origin, rgb(c.road), 0.12);
    }
  }
  for (const zone of restrictionZones) addFlatShape(restrictionsB, [zone], origin, rgb(c.keepClear), 0.16);

  const siteLineB = newBuilder();
  boundary.forEach((p, i) => {
    const a = new THREE.Vector2(...bngToScene(p, origin));
    const b = new THREE.Vector2(...bngToScene(boundary[(i + 1) % boundary.length], origin));
    const along = b.clone().sub(a);
    if (along.length() < 0.01) return;
    along.setLength(SITE_LINE_M / 2);
    const side = new THREE.Vector2(-along.y, along.x);
    a.sub(along);
    b.add(along);
    const at = (v: THREE.Vector2, s: number): [number, number, number] => [v.x + side.x * s, 0.2, v.y + side.y * s];
    pushQuad(siteLineB, at(a, 1), at(b, 1), at(b, -1), at(a, -1), rgb(c.siteLine));
  });

  return {
    homes: finishGeometry(homesB),
    roads: finishGeometry(roadsB),
    gardens: finishGeometry(gardensB),
    restrictions: finishGeometry(restrictionsB),
    siteLine: finishGeometry(siteLineB),
  };
}
