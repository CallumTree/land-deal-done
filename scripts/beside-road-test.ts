// Which parts of a red line have a real road against them. Homes are only
// ever faced outwards along these, so a wrong answer puts front doors on
// somebody else's field.
//
// Run with: npm run test:beside-road

import assert from "node:assert/strict";
import { geo, generateLayout, suggestEntrance } from "../src/engine";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import { metresToRoad, roadsBeside } from "../src/lib/roads/besideRoad";
import { areaRound, readArea } from "../src/lib/roads/types";
import { QUICK } from "./effort";
import { checkInvariants } from "./invariants";

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const at = (x: number, y: number): BNGPoint => [200000 + x, 200000 + y];
const box = (x0: number, y0: number, x1: number, y1: number): BNGPolygon => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
const site = box(0, 0, 120, 80);
const long = (streets: [BNGPoint, BNGPoint][]) => streets.map(([a, b]) => Math.round(geo.length(geo.sub(b, a))));

test("a road along one side: that side and no other", () => {
  const { streets, waysIn } = roadsBeside(site, [[box(-50, -8, 170, -2.5)]]);
  assert.deepEqual(streets, [[at(0, 0), at(120, 0)]]);
  assert.ok(waysIn.length >= 8 && waysIn.every((p) => p[1] === 200000));
});

test("the same whichever way round the site was drawn", () => {
  assert.deepEqual(long(roadsBeside([...site].reverse(), [[box(-50, -8, 170, -2.5)]]).streets), [120]);
});

test("a road with a field between isn't against the site", () => {
  const { streets, waysIn } = roadsBeside(site, [[box(-50, -30, 170, -24)]]);
  assert.deepEqual(streets, []);
  assert.ok(waysIn.length > 0 && waysIn.every((p) => p[1] === 200000), "the way in is suggested from the nearest side");
});

test("a wide verge is still the road's, and a garden's width isn't", () => {
  // Morston Road, Blakeney: 5.0m from the kerb to a strip that's there to bring a road in.
  assert.ok(roadsBeside(site, [[box(-50, -13, 170, -7)]]).touches);
  assert.ok(!roadsBeside(site, [[box(-50, -16, 170, -10)]]).touches);
});

test("a road that stops short only counts as far as it goes", () => {
  assert.deepEqual(long(roadsBeside(site, [[box(-50, -8, 40, -2)]]).streets), [40]);
});

test("a stub ending at the site gives a way in, not a street", () => {
  const { streets, waysIn } = roadsBeside(site, [[box(60, -40, 65.5, 0)]]);
  assert.deepEqual(streets, []);
  assert.equal(waysIn.length, 1);
  assert.ok(Math.abs(waysIn[0][0] - 200062.75) < 1);
});

test("a road that runs on into the site is a way in, not a street, however wide its mouth", () => {
  const { streets, waysIn } = roadsBeside(site, [[box(50, -40, 70, 60)]]);
  assert.deepEqual(streets, []);
  assert.ok(waysIn.length > 0);
});

test("a street with a road off it into the site is two streets", () => {
  assert.deepEqual(long(roadsBeside(site, [[box(-50, -8, 170, -2)], [box(50, -8, 60, 60)]]).streets), [50, 60]);
});

test("a road joined from several pieces is one street", () => {
  assert.deepEqual(long(roadsBeside(site, [[box(-50, -8, 60, -2)], [box(60.5, -8, 170, -2)]]).streets), [120]);
});

test("a red line drawn a little over the kerb still has its road", () => {
  assert.deepEqual(long(roadsBeside(site, [[box(-50, -8, 170, 0.6)]]).streets), [120]);
});

test("the grass in the middle of a road isn't road", () => {
  const loop = [box(-20, -60, 140, 100), box(-10, -30, 130, 90)];
  assert.deepEqual(roadsBeside(site, [loop]).streets, []);
});

test("nothing near: no streets and no guesses", () => assert.deepEqual(roadsBeside(site, []), { streets: [], waysIn: [], touches: false, nearly: [] }));

/** A field whose only touch with a road is the end of a strip `wide` metres across and 60 long. A second road passes 20 m off its far side. */
const onAStrip = (wide: number): BNGPolygon => [at(0, 0), at(140, 0), at(140, 110), at(0, 110), at(0, 20 + wide), at(-60, 20 + wide), at(-60, 20), at(0, 20)];
const strips = [[box(-70, -50, -62, 200)], [box(160, -50, 168, 200)]];

test("land on the end of a strip: the way in goes up it where a road fits, however little a glance finds", () => {
  const land = onAStrip(13);
  const { waysIn, nearly } = roadsBeside(land, strips);
  const { entrance, output } = suggestEntrance(land, { effort: QUICK }, waysIn, nearly);
  assert.ok(entrance[0] < at(-59, 0)[0], `the way in is at ${entrance}`);
  assert.ok(output.metrics.totalUnits > 15, `${output.metrics.totalUnits} homes`);
});

test("...and where none fits up it, from the nearest place to a road, which the app then says is short of one", () => {
  const land = onAStrip(5);
  const { waysIn, nearly } = roadsBeside(land, strips);
  assert.ok(nearly.length > 0 && nearly.every((p) => metresToRoad(p, strips) > 5));
  const { entrance, output } = suggestEntrance(land, { effort: QUICK }, waysIn, nearly);
  assert.ok(output.metrics.totalUnits > 15, `${output.metrics.totalUnits} homes`);
  assert.ok(metresToRoad(entrance, strips) < 25, `${metresToRoad(entrance, strips)} m from a road`);
});

test("how far the way in is from a road", () => {
  assert.equal(metresToRoad(at(60, 0), [[box(-50, -30, 170, -24)]]), 24);
  assert.equal(metresToRoad(at(60, -26), [[box(-50, -30, 170, -24)]]), 0);
  assert.equal(metresToRoad(at(60, 0), []), Infinity);
});

test("the road is brought in where a real one is", () => {
  const { waysIn } = roadsBeside(site, [[box(124, -50, 130, 130)]]);
  assert.equal(suggestEntrance(site, { effort: QUICK }, waysIn).entrance[0], 200120);
});

test("homes face outwards only along the streets", () => {
  const entrance = at(60, 0);
  const homesOut = (roadsOutside: [BNGPoint, BNGPoint][]) => {
    const inputs = { effort: QUICK, roadsOutside };
    const out = generateLayout(site, entrance, inputs);
    assert.deepEqual(checkInvariants(out, site, entrance, inputs).filter((r) => !r.pass), []);
    const middle = (ring: BNGPolygon) => geo.scale(ring.reduce((sum, p) => geo.add(sum, p), [0, 0]), 1 / ring.length);
    // Its garden straight behind it, away from that side, and nothing but its drive in front.
    const facing = (y: number) =>
      out.layout.plots.filter((p) => {
        const back = geo.normalize(geo.sub(middle(p.gardenBng!), middle(p.footprintBng)));
        return back[1] * (y > 200040 ? -1 : 1) > 0.95 && Math.min(...p.footprintBng.map((q) => Math.abs(q[1] - y))) < 9;
      }).length;
    return { homes: out.metrics.totalUnits, facing };
  };
  const none = homesOut([]);
  assert.equal(none.facing(200000), 0);
  assert.equal(none.facing(200080), 0);
  const top = homesOut([[at(120, 80), at(0, 80)]]);
  assert.ok(top.facing(200080) > 0, "a street on the far side is used");
  assert.equal(top.facing(200000), 0);
  console.log(`      ${none.homes} homes with no street outside, ${top.homes} with one along the top`);
});

test("where a road would earn less than it costs, the homes it would bring are still offered", () => {
  const strip = [at(0, 0), at(46, 0), at(46, 190), at(0, 190)];
  const out = generateLayout(strip, at(23, 0), { mix: { "3-bed-bungalow": 1 }, garages: true, effort: QUICK });
  const [first, more] = out.options!;
  assert.deepEqual([first.plan, first.homes, first.roadM, out.layout.roads.length], [null, out.metrics.totalUnits, 0, 0]);
  assert.equal(more.label, "Most homes");
  assert.ok(more.homes > first.homes + 1 && more.plan);
  assert.equal(generateLayout(strip, at(23, 0), { mix: { "3-bed-bungalow": 1 }, garages: true, ...more.plan }).metrics.totalUnits, more.homes);
});

test("areas asked for are whole squares, and nothing else is accepted", () => {
  assert.equal(areaRound(site), "199900,199900,200200,200200");
  assert.deepEqual(readArea(areaRound(site)), [199900, 199900, 200200, 200200]);
  for (const bad of [null, "", "1,2,3", "0,0,100,150", "0,0,9000,100", "100,0,0,100", "0,0,100,100;"]) assert.equal(readArea(bad), null);
});
