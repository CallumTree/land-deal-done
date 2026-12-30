// The pictures on the front page are of a site Arnor really designed. This
// writes that site out, exactly as the 3D view builds it, for render.py to
// light and photograph:
//
//   npx tsx scripts/pictures/export.ts /tmp/scene.json
//   python3 scripts/pictures/render.py /tmp/scene.json public/pictures

import { writeFileSync } from "node:fs";
import * as THREE from "three";
import type { BNGPoint, BNGPolygon, LayoutResult } from "../../src/engine/types";
import * as rules from "../../src/engine/rules";
import { treesOn } from "../../src/map/drawing/land";
import { drawSite } from "../../src/map/drawing/siteDrawing";
import type { Role } from "../../src/map/drawing/shapes";
import { mapPalette } from "../../src/map/palette";
import { buildScene, carShape } from "../../src/map/scene3d/buildScene";
import { extentCenter, polygonExtent } from "../../src/map/scene3d/coords";
import { LEVEL_LAND } from "../../src/map/scene3d/terrain";
import plan from "../../src/front/plan.json";

const out = process.argv[2] ?? "/tmp/scene.json";
const boundary = plan.boundary as BNGPolygon;
const layout = plan.layout as unknown as LayoutResult;
const zones = [{ polygon: plan.pond as BNGPolygon, bars: "everything" as const }];
const origin = extentCenter(polygonExtent(boundary));
const scene = buildScene(layout, boundary, origin, mapPalette("light"), zones, false, LEVEL_LAND);
const flat = drawSite({ boundary, layout, zones }).shapes;

const round = (n: number) => Math.round(n * 1000) / 1000;
/** Easting and northing from the middle of the site. */
const here = ([x, y]: BNGPoint) => [round(x - origin.x), round(y - origin.y)];
const mesh = (g: THREE.BufferGeometry | null) => g && { at: Array.from(g.getAttribute("position").array, round), colour: Array.from(g.getAttribute("color").array, round), uv: Array.from(g.getAttribute("uv").array, round) };
const rings = (role: Role) => (flat.get(role) ?? []).map((r) => r.map(here));

const like = layout.roads[0];
const roads = { lines: layout.roads.map((r) => r.centerlineBng), widthM: like.widthM, pavementM: like.pavementWidthM ?? rules.PAVEMENT_WIDTH_M };
const gardenTrees: { at: number[]; r: number }[] = [];
const siteTrees = treesOn(layout, roads, boundary, zones).map((t) => ({ at: here(t.at), r: round(t.r) }));
// Six leaf clumps to a tree, the first of them in its middle.
scene.crowns.matrices.forEach((m, i) => {
  if (i % 6 || i / 6 >= scene.trunks.matrices.length) return;
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  const s = new THREE.Vector3().setFromMatrixScale(m);
  if (!siteTrees.some((t) => Math.hypot(t.at[0] - p.x, t.at[1] + p.z) < 0.01)) gardenTrees.push({ at: [round(p.x), round(-p.z)], r: round(s.x / 0.8) });
});

writeFileSync(
  out,
  JSON.stringify({
    boundary: boundary.map(here),
    pond: zones[0].polygon.map(here),
    meshes: { walls: mesh(scene.walls), brick: mesh(scene.brick), openings: mesh(scene.openings), fences: mesh(scene.fences), roofs: mesh(scene.roofs), extras: mesh(scene.extras) },
    cars: scene.cars.matrices.map((m, i) => ({ at: m.elements.map(round), paint: scene.cars.colours[i].toArray().map(round) })),
    car: mesh(carShape()),
    siteTrees,
    gardenTrees,
    roads: roads.lines.map((l) => l.map(here)),
    roadWidthM: roads.widthM,
    plots: layout.plots.map((p) => ({ plot: p.plotBng.map(here), house: p.footprintBng.map(here), garage: p.garageBng?.map(here) ?? null })),
    flat: Object.fromEntries((["green", "mown", "pavement", "road", "kerb", "roadMarks", "lawn", "front", "drive", "path", "patio"] as Role[]).map((r) => [r, rings(r)])),
  })
);
console.log(out, layout.plots.length, "homes,", siteTrees.length, "trees on the land,", gardenTrees.length, "in gardens,", scene.cars.matrices.length, "cars");
