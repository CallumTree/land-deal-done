// The site drawing is dressing on a real layout, so it must never say
// anything the layout doesn't: no tree on a drive or a road, no parking the
// engine didn't count, every home numbered once.
//
//   npm run test:drawing

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateLayout, geo } from "../src/engine";
import { distanceToPath } from "../src/engine/roadPath";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import { frameOf, furnish } from "../src/map/drawing/homes";
import { treesOn, type ClearLand } from "../src/map/drawing/land";
import { svgParts } from "../src/map/drawing/paint";
import { facing } from "../src/map/drawing/roof";
import { drawSite, plotNumbers, spacesEach } from "../src/map/drawing/siteDrawing";
import { styleFor } from "../src/map/drawing/styles";

const SITES = ["fern-rise-neyland", "beaconing-fields-milford-haven", "slade-lane-haverfordwest", "sageston-hays-lane"];
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;

for (const id of SITES) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  const boundary: BNGPolygon = site.boundaryBng;
  for (const garages of [false, true]) {
    const { layout } = generateLayout(boundary, site.entranceBng, { ...site.inputs, garages, effort: { tries: 300, timeBudgetMs: Infinity } });
    assert.ok(layout.plots.length > 0, `${id}: no homes to draw`);
    const zones: ClearLand[] = (site.inputs?.restrictions ?? []).map((r: { polygon: BNGPolygon; bars?: ClearLand["bars"] }) => ({ polygon: r.polygon, bars: r.bars ?? "everything" }));
    const roads = { lines: layout.roads.map((r) => r.centerlineBng), widthM: layout.roads[0].widthM, pavementM: layout.roads[0].pavementWidthM };

    const trees = treesOn(layout, roads, boundary, zones);
    for (const { at, r } of trees) {
      assert.ok(geo.pointInPolygon(at, boundary), `${id}: a tree outside the site`);
      assert.ok(!layout.plots.some((p) => geo.pointInPolygon(at, p.plotBng)), `${id}: a tree on somebody's plot`);
      assert.ok(roads.lines.every((l) => distanceToPath(l, at) - r >= roads.widthM / 2), `${id}: a tree over a road`);
      assert.ok(!(layout.turningHeadsBng ?? []).some((h) => geo.pointInPolygon(at, h)), `${id}: a tree in a turning place`);
      assert.ok(!zones.some((z) => geo.pointInPolygon(at, z.polygon)), `${id}: a tree on land kept clear`);
    }

    const spaces = spacesEach(layout);
    assert.equal(spaces * layout.plots.length, layout.parkingSpacesBng.length, `${id}: parking drawn isn't the parking counted`);
    const numbers = [...plotNumbers(layout).values()].sort((a, b) => a - b);
    assert.deepEqual(numbers, layout.plots.map((_, i) => i + 1), `${id}: plot numbers`);

    for (const p of layout.plots) {
      const f = furnish(p, spaces);
      const { widthM, houseFrontM, houseWidthM, houseBackM } = frameOf(p);
      assert.ok(f.drive.from >= -0.01 && f.drive.to <= widthM + 0.01, `${id} ${p.id}: the drive leaves its plot`);
      assert.ok(f.cars.length <= spaces, `${id} ${p.id}: more cars than spaces`);
      for (const c of f.cars) {
        assert.ok(c.x - 0.9 >= f.drive.from - 0.05 && c.x + 0.9 <= f.drive.to + 0.05, `${id} ${p.id}: a car off its drive`);
        assert.ok(c.y + 2.2 <= houseFrontM + 0.05, `${id} ${p.id}: a car in the front room`);
      }
      // Seen from above, the slopes cover the house: their outline is its walls plus the eaves.
      const across = f.roof.slopes.flat();
      const span = (k: 0 | 1) => [Math.min(...across.map((q) => q[k])), Math.max(...across.map((q) => q[k]))];
      const [[x0, x1], [y0, y1]] = [span(0), span(1)];
      assert.ok(x0 <= 0.001 && x1 >= houseWidthM - 0.001 && near(x0, 0, 0.4) && near(x1, houseWidthM, 0.4), `${id} ${p.id}: the roof doesn't fit the house across`);
      assert.ok(y0 <= 0.001 && y1 >= houseBackM - houseFrontM - 0.001 && near(y1, houseBackM - houseFrontM, 0.4), `${id} ${p.id}: the roof doesn't fit the house front to back`);
      assert.ok(f.roof.slopes.every((s) => facing(s).every(Number.isFinite)), `${id} ${p.id}: a slope that faces nowhere`);
    }

    // Every part has paint in both looks, and nothing is drawn at a place that isn't a number.
    const origin: BNGPoint = [Math.min(...boundary.map((q) => q[0])), Math.max(...boundary.map((q) => q[1]))];
    for (const look of ["colour", "lines"] as const)
      for (const theme of ["light", "dark"] as const) {
        const parts = svgParts(drawSite({ boundary, layout, zones }), styleFor(look, theme), 0.05, origin);
        assert.ok(parts.length > 30, `${id}: only ${parts.length} parts in ${look}`);
        assert.ok(parts.every((q) => !/NaN|undefined|Infinity/.test(q.d + q.fill + (q.stroke ?? ""))), `${id}: a broken shape in ${look}`);
      }
    console.log(`PASS  ${id}${garages ? " with garages" : ""}: ${layout.plots.length} homes, ${trees.length} trees`);
  }
}

// The same layout is drawn the same way every time, or it would flicker.
const site = JSON.parse(readFileSync("test-sites/fern-rise-neyland.json", "utf8"));
const { layout } = generateLayout(site.boundaryBng, site.entranceBng, { ...site.inputs, effort: { tries: 200, timeBudgetMs: Infinity } });
const once = () => JSON.stringify(svgParts(drawSite({ boundary: site.boundaryBng, layout: structuredClone(layout), zones: [] }), styleFor("colour", "light"), 0.05, site.entranceBng));
assert.equal(once(), once());
console.log("PASS  the same layout is drawn the same way twice");
