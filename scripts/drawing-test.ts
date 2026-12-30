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
import { ARRIVAL_MS, arrivalOf, CHANGE_MS, changeOf } from "../src/map/drawing/arrival";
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

    // The first design draws itself. It must end as exactly what the map shows, and put no home down before its road is there.
    const arrival = arrivalOf({ boundary, layout, zones }, site.entranceBng);
    const whole = drawSite({ boundary, layout, zones, quick: true });
    const tally = (d: typeof whole) => JSON.stringify([...d.shapes].map(([role, shapes]) => [role, shapes.length]).sort());
    const last = arrival.at(ARRIVAL_MS);
    assert.equal(last.landing.length, 0, `${id}: something never landed`);
    assert.equal(tally(last.drawing), tally(whole), `${id}: the design that drew itself isn't the one on the map`);
    const seen = new Set<string>();
    for (let t = 0; t <= ARRIVAL_MS; t += 40) {
      const { drawing, landing } = arrival.at(t);
      const surface = drawing.shapes.get("road") ?? [];
      for (const { id: what } of landing) {
        const plot = layout.plots.find((p) => p.id === what);
        if (!plot || seen.has(what)) continue;
        seen.add(what);
        const front: BNGPoint = [(plot.plotBng[0][0] + plot.plotBng[1][0]) / 2, (plot.plotBng[0][1] + plot.plotBng[1][1]) / 2];
        // As close to the road as it will ever be. A home facing the road outside has none of ours by it.
        const reach = (rings: BNGPolygon[]) => Math.min(...rings.map((r) => distanceToPath([...r, r[0]], front)));
        assert.ok(reach(surface) <= Math.max(15, reach(whole.shapes.get("road") ?? []) + 1), `${id}: a home landed before its road`);
      }
    }
    assert.equal(seen.size, layout.plots.length, `${id}: a home turned up without landing`);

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

// From one design to the next, only what changed moves, and it ends as the drawing the map shows.
{
  const s = JSON.parse(readFileSync("test-sites/gibbas-way-pembroke.json", "utf8"));
  const design = (tries: number) => generateLayout(s.boundaryBng, s.entranceBng, { ...s.inputs, effort: { tries, timeBudgetMs: Infinity } }).layout;
  const was = design(150);
  const next = { ...was, plots: was.plots.slice(0, -3) };
  const inputs = (layout: typeof was) => ({ boundary: s.boundaryBng, layout, zones: [] });
  assert.equal(changeOf(was, inputs({ ...was }), s.entranceBng), null, "nothing changed, so nothing should move");
  assert.equal(changeOf(was, inputs(next), s.entranceBng), null, "homes that go just go");
  const back = changeOf(next, inputs(was), s.entranceBng)!;
  const gone = was.plots.slice(-3).map((p) => p.id).sort();
  const landed = new Set<string>();
  for (let t = 0; t <= CHANGE_MS; t += 20) for (const l of back.at(t).landing) landed.add(l.id);
  assert.deepEqual([...landed].sort(), gone, "only the homes that came back should land");
  assert.ok(back.at(CHANGE_MS).landing.every((l) => l.done === 1));
  const other = design(700);
  const all = changeOf(was, inputs(other), s.entranceBng);
  assert.ok(all && all.at(CHANGE_MS).landing.length > 0 && all.at(CHANGE_MS).landing.length <= other.plots.length);
  console.log("PASS  only what changed moves");
}

// The same layout is drawn the same way every time, or it would flicker.
const site = JSON.parse(readFileSync("test-sites/fern-rise-neyland.json", "utf8"));
const { layout } = generateLayout(site.boundaryBng, site.entranceBng, { ...site.inputs, effort: { tries: 200, timeBudgetMs: Infinity } });
const once = () => JSON.stringify(svgParts(drawSite({ boundary: site.boundaryBng, layout: structuredClone(layout), zones: [] }), styleFor("colour", "light"), 0.05, site.entranceBng));
assert.equal(once(), once());
console.log("PASS  the same layout is drawn the same way twice");
console.log("PASS  the first design draws itself, and ends as the one on the map");
