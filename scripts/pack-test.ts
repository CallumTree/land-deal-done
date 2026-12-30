// Checks the planning pack's own sums: the schedule, the slices through the
// site, the rules measured off the layout, and the CAD file. Each is worked
// out again here from the finished shapes, on recorded real ground.
//
// Run with: npm run test:pack

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { generateLayout, geo } from "../src/engine";
import { heightAt } from "../src/engine/ground";
import { levelsOf } from "../src/engine/levels";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import { unpackGround, type PackedGround } from "../src/lib/ground/types";
import { joinUp, siteDxf } from "../src/lib/pack/dxf";
import { callsToMake, planningFee, priceOf } from "../src/lib/pack/jobs";
import { needsOf } from "../src/lib/pack/needs";
import { CHECK_IDS } from "../src/lib/siteChecks/types";
import { TITLES, type Finding } from "../src/lib/siteChecks/what";
import { plotRows } from "../src/lib/pack/schedule";
import { fallOf, gradesOf, sectionsOf } from "../src/lib/pack/sections";
import { nearestBacks } from "../src/lib/measure";
import { standardsOf } from "../src/lib/pack/standards";
import { contourStep, contoursIn } from "../src/map/contours";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.log(`FAIL  ${name}`);
    console.log(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

const EFFORT = { tries: 250, timeBudgetMs: Infinity };
mkdirSync("/tmp/pack", { recursive: true });

for (const file of ["fern-rise-neyland", "gibbas-way-pembroke", "beaconing-fields-milford-haven"]) {
  const { boundaryBng: site, entranceBng: entrance } = JSON.parse(readFileSync(`test-sites/${file}.json`, "utf8")) as { boundaryBng: BNGPolygon; entranceBng: BNGPoint };
  const g = unpackGround(JSON.parse(readFileSync(`test-sites/ground/${file}.json`, "utf8")) as PackedGround, file);
  const ground = (p: BNGPoint) => heightAt(g, p);
  const { layout } = generateLayout(site, entrance, { localAuthority: "pembrokeshire", garages: true, ground: g, effort: EFFORT });
  const levels = levelsOf(layout, site, ground);
  const rows = plotRows(layout, levels);

  test(`${file}: a row for every home, numbered from 1, gardens measured right`, () => {
    assert.equal(rows.length, layout.plots.length);
    rows.forEach((r, i) => {
      const p = layout.plots.find((q) => q.id === r.id)!;
      assert.equal(r.no, i + 1);
      // The garden is everything behind the back wall: the plot less the strip the house and its front take.
      const [a, b, , d] = p.plotBng;
      const deep = geo.length(geo.sub(d, a));
      const back = Math.max(...p.footprintBng.map((q) => geo.distancePointToSegment(q, a, b)));
      assert.ok(Math.abs(r.gardenDeepM - (deep - back)) < 0.05, `plot ${r.no} garden ${r.gardenDeepM} not ${deep - back}`);
      assert.ok(r.gardenM2 < r.plotM2 && r.gardenM2 > 0);
      assert.equal(r.floorM, levels.homes.find((h) => h.id === r.id)!.floor);
    });
  });

  test(`${file}: 4-bed homes with fewer than three spaces are pointed out, and a garage counts as one`, () => {
    const said = (more: Partial<(typeof rows)[number]>) =>
      standardsOf({ layout, site, rows: rows.map((r) => ({ ...r, beds: 4, spaces: 2, garage: false, ...more })), levels: null, view: null, openPercent: null, garageInsideM: 3.6 }).find((x) => x.what.startsWith("Parking for"));
    assert.equal(said({})!.met, null);
    assert.match(said({})!.here, new RegExp(`^${rows.length} homes have`));
    assert.equal(said({ garage: true }), undefined);
    assert.equal(said({ beds: 3 }), undefined);
  });

  test(`${file}: both slices show the real ground, inside the site they show the new levels, and homes stand where they are`, () => {
    const two = sectionsOf(site, layout, ground, levels);
    assert.equal(two.length, 2);
    const dirs = two.map((s) => geo.normalize(geo.sub(s.to, s.from)));
    assert.ok(Math.abs(geo.dot(dirs[0], dirs[1])) < 1e-6, "the slices don't cross square");
    const fall = fallOf(site, ground)!;
    assert.ok(Math.abs(geo.dot(dirs[0], fall)) > 0.999, "slice A doesn't run down the slope");
    for (const s of two) {
      assert.ok(s.homes.length >= 2, `slice ${s.name} meets ${s.homes.length} homes`);
      assert.ok(s.edges.length >= 2);
      const at = (m: number) => geo.add(s.from, geo.scale(geo.normalize(geo.sub(s.to, s.from)), m));
      for (const p of s.points) {
        assert.ok(Math.abs(p.was - ground(at(p.at))) < 1e-6);
        if (!geo.pointInPolygon(at(p.at), site)) assert.equal(p.now, p.was);
      }
      for (const h of s.homes) {
        const row = rows.find((r) => r.no === h.no)!;
        const p = layout.plots.find((q) => q.id === row.id)!;
        assert.ok(geo.pointInPolygon(at((h.from + h.to) / 2), p.footprintBng), `plot ${h.no} isn't under the slice`);
        assert.equal(h.floor, row.floorM);
        assert.ok(h.floor + h.storeys * 2.7 < s.high);
      }
      for (const r of s.roads) assert.ok(r.to - r.from >= 5.48, `a road only ${(r.to - r.from).toFixed(1)}m across at ${r.from.toFixed(0)}m of ${s.name}`);
    }
  });

  test(`${file}: the road's slopes add up to its rise`, () => {
    for (const [i, { stations }] of levels.roads.entries()) {
      const rise = gradesOf(levels).filter((x) => x.road === i).reduce((s, x) => s + x.rise * (x.to - x.from), 0);
      assert.ok(Math.abs(rise - (stations[stations.length - 1].z - stations[0].z)) < 0.02, `${rise}`);
      for (const x of gradesOf(levels)) assert.ok(Math.abs(x.rise) <= 0.0805);
    }
  });

  test(`${file}: every rule is met, and the nearest backs are right`, () => {
    const rules = standardsOf({ layout, site, rows, levels, view: null, openPercent: 30, garageInsideM: 3.6 });
    assert.deepEqual(rules.filter((r) => r.met === false).map((r) => `${r.what}: ${r.here}`), []);
    // Rays straight back from each house, looking for another one facing away.
    let near = Infinity;
    for (const p of layout.plots) {
      const [a, b, , d] = p.plotBng;
      const v = geo.normalize(geo.sub(d, a));
      const u = geo.normalize(geo.sub(b, a));
      const back = p.footprintBng.map((q) => geo.dot(geo.sub(q, a), v));
      const from = p.footprintBng.map((q) => geo.dot(geo.sub(q, a), u));
      for (let x = Math.min(...from); x <= Math.max(...from); x += 0.25)
        for (let y = Math.max(...back) + 0.1; y < Math.max(...back) + 40; y += 0.1) {
          const q = geo.add(a, geo.add(geo.scale(u, x), geo.scale(v, y)));
          const hit = layout.plots.find((o) => o !== p && geo.pointInPolygon(q, o.footprintBng));
          if (!hit) continue;
          if (geo.dot(geo.normalize(geo.sub(hit.plotBng[3], hit.plotBng[0])), v) < -0.7) near = Math.min(near, y - Math.max(...back));
          break;
        }
    }
    const said = nearestBacks(layout)?.m ?? null;
    if (near < 40) assert.ok(said !== null && said <= near + 0.2 && said >= 20.9, `${said} but a ray finds ${near}`);
  });

  test(`${file}: the CAD file has everything, once, where it is`, () => {
    const dxf = siteDxf({ title: "Tŷ’r “site” 12 m²", date: "26 December 2026", site, layout, rows, levels, contours: contoursIn(g, site, contourStep(10)), clear: [], pipes: [{ kind: "sewer", line: [site[0], site[2]] }] });
    writeFileSync(`/tmp/pack/${file}.dxf`, dxf);
    assert.ok(/^[\x20-\x7e\r\n]*$/.test(dxf), "letters CAD can't read");
    const lines = dxf.split("\r\n");
    assert.equal(lines.pop(), "");
    assert.equal(lines.length % 2, 0);
    const pairs = Array.from({ length: lines.length / 2 }, (_, i) => [Number(lines[2 * i]), lines[2 * i + 1]] as const);
    assert.deepEqual(pairs[pairs.length - 1], [0, "EOF"]);
    // Read it back: every line, with its layer and points.
    const read: { layer: string; closed: boolean; points: number[][] }[] = [];
    pairs.forEach(([code, value], i) => {
      if (code !== 0) return;
      const own = new Map<number, string>();
      for (let k = i + 1; k < pairs.length && pairs[k][0] !== 0; k++) own.set(pairs[k][0], pairs[k][1]);
      if (value === "POLYLINE") read.push({ layer: own.get(8)!, closed: (Number(own.get(70)) & 1) === 1, points: [] });
      if (value === "VERTEX") read[read.length - 1].points.push([10, 20, 30].map((c) => Number(own.get(c))));
    });
    const on = (layer: string) => read.filter((r) => r.layer === layer);
    assert.equal(on("SITE-BOUNDARY").length, 1);
    on("SITE-BOUNDARY")[0].points.forEach((p, i) => assert.ok(Math.hypot(p[0] - site[i][0], p[1] - site[i][1]) < 0.002));
    for (const [layer, shapes] of [["PLOT", layout.plots.map((p) => p.plotBng)], ["HOUSE", layout.plots.map((p) => p.footprintBng)]] as const) {
      assert.equal(on(layer).length, shapes.length);
      const sum = (rs: BNGPolygon[]) => rs.reduce((s, r) => s + geo.area(r), 0);
      assert.ok(Math.abs(sum(on(layer).map((r) => r.points.map((p): BNGPoint => [p[0], p[1]]))) - sum([...shapes])) < 1, layer);
    }
    assert.equal(on("PARKING").length, layout.parkingSpacesBng.length);
    for (const [i, r] of on("PARKING").entries()) assert.ok(r.points.every((p) => geo.pointInPolygon([p[0], p[1]], layout.plots[Math.floor(i / rows[0].spaces)].plotBng) || Math.min(...layout.plots[Math.floor(i / rows[0].spaces)].plotBng.map((a, k, all) => geo.distancePointToSegment([p[0], p[1]], a, all[(k + 1) % all.length]))) < 0.02), `space ${i} is off its plot`);
    assert.equal(on("ROAD-CENTRE-3D").length, layout.roads.length);
    // One outline for joined-up roads, the size of the roads and turning places.
    if (layout.roads.length > 0) assert.ok(on("ROAD-KERB").length <= 1 + layout.roads.length && on("ROAD-KERB").every((r) => r.closed));
    assert.ok(on("CONTOURS-EXISTING-3D").every((r) => r.points.every((p) => Math.abs(p[2] - ground([p[0], p[1]])) < 0.75)));
  });
}

test("pieces of line join into one, whichever way round they come", () => {
  const joined = joinUp([[[0, 0], [1, 0]], [[3, 0], [2, 0]], [[1, 0], [2, 0]], [[9, 9], [8, 8]]]);
  assert.equal(joined.length, 2);
  assert.equal(joined[0].length, 4);
});

test("what's needed follows the country and the size", () => {
  const list = (nation: "E" | "W" | "S", homes: number, areaHa: number) => needsOf({ nation, homes, areaHa, found: [], newRoad: homes > 3, levels: true }).map((x) => x.what);
  assert.ok(list("W", 12, 0.6).includes("Pre-application consultation report") && !list("W", 9, 0.6).includes("Pre-application consultation report"));
  assert.ok(list("W", 9, 1.1).includes("Pre-application consultation report"), "a hectare is major in Wales");
  assert.ok(list("W", 1, 0.1).includes("Green infrastructure statement") && !list("E", 1, 0.1).includes("Green infrastructure statement"));
  assert.ok(list("E", 3, 0.19).includes("Reason for no biodiversity net gain") && list("E", 3, 0.21).includes("Biodiversity net gain figures"));
  assert.ok(!list("E", 12, 0.6).includes("Drainage approval (SAB)") && !list("E", 12, 0.6).includes("Pre-application consultation report"));
});

const thing = (id: Finding["id"], more: Partial<Finding> = {}): Finding => ({ id, title: TITLES[id], couldStop: false, means: "", needs: "something", source: { name: "", url: "" }, ...more });

test("every kind of thing on the land has somebody to ring about it", () => {
  for (const id of CHECK_IDS) assert.equal(callsToMake([thing(id)], 12, new Date(2026, 11, 29))[0].jobs.length, 1, id);
});

test("one call a person, and whoever has a season to catch comes first", () => {
  const found = [thing("flooding"), thing("nitrogen", { wait: "No date yet" }), thing("listed"), thing("bats"), thing("newts"), thing("radon", { needs: undefined }), thing("green-belt", { couldStop: true })];
  const calls = callsToMake(found, 40, new Date(2026, 11, 29));
  assert.deepEqual(calls.map((c) => c.name), ["Ecologist", "The council", "Drainage engineer", "Heritage consultant"], "nothing to do and things that stop it are said elsewhere");
  assert.deepEqual(calls[0].jobs.map((j) => j.when), ["Surveys from 1 May", "Surveys from 15 April"]);
  assert.equal(calls[1].jobs[0].when, "No date yet");
  assert.equal(calls[2].price, "£2,500 to £12,000");
});

test("a survey season says when it opens, or when it shuts", () => {
  const when = (id: Finding["id"], month: number, day: number) => callsToMake([thing(id)], 5, new Date(2027, month - 1, day))[0].jobs[0].when;
  assert.equal(when("bats", 4, 30), "Surveys from 1 May");
  assert.equal(when("bats", 5, 1), "Surveys until 30 September");
  assert.equal(when("bats", 9, 30), "Surveys until 30 September");
  assert.equal(when("bats", 10, 1), "Surveys from 1 May");
  assert.equal(when("newts", 4, 15), "Surveys until 30 June");
  assert.equal(when("newts", 7, 1), "Surveys from 15 April");
});

test("the planning fee is the regulations' own sum", () => {
  // England from 8 December 2026: 30 homes is the worked example, £24,540.
  assert.deepEqual([1, 9, 10, 30, 49, 50, 100].map((n) => planningFee("E", n)), [752, 6768, 8180, 24540, 40082, 40318, 52118]);
  assert.equal(planningFee("E", 5000), 513512);
  assert.deepEqual([1, 25, 26, 50].map((n) => planningFee("W", n)), [667, 16675, 16829, 20525]);
  assert.equal(planningFee("W", 9000), 406761);
  assert.equal(planningFee("S", 10), null);
  assert.equal(planningFee("E", 0), null);
});

test("a price is only given where somebody has published one", () => {
  assert.equal(priceOf("council", 12), undefined);
  assert.equal(priceOf("land", 12), undefined);
  assert.equal(priceOf("land", 3), "£600 to £1,500");
});

if (!process.exitCode) console.log(`\nAll ${passed} passed.`);
