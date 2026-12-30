// Checks the levels engine (src/engine/levels.ts) against rules worked out
// again from scratch: slopes, drives and gardens nobody would refuse, walls
// wherever there's a step, and earth that adds up. Runs offline, on made-up
// hills and on recorded real ground.
//
// Run with: npm run test:levels

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { generateLayout, geo } from "../src/engine";
import { heightAt, type Ground } from "../src/engine/ground";
import { guessGroundworks, levelsOf, roughGroundworks, groundworksCost, type Heights, type Levels, roadLevels, STEEPEST_ROAD } from "../src/engine/levels";
import { distanceToPath } from "../src/engine/roadPath";
import type { BNGPoint, BNGPolygon, LayoutResult } from "../src/engine/types";
import { spread } from "../src/lib/ground/server";
import { tileAt, tilesOver } from "../src/lib/ground/englandTiles";
import { packHeights, unpackGround, type PackedGround } from "../src/lib/ground/types";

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

const RATES = { wallPerSqm: 320, earthPerM3: 12, awayPerM3: 45 };
const SITE: BNGPolygon = [[1000, 1000], [1140, 1000], [1140, 1110], [1000, 1110]];
const ENTRANCE: BNGPoint = [1070, 1000];
const EFFORT = { tries: 250, timeBudgetMs: Infinity };
const built = generateLayout(SITE, ENTRANCE, { localAuthority: "pembrokeshire", roadsOutside: [], effort: EFFORT }).layout;
assert.ok(built.plots.length >= 15, `only ${built.plots.length} homes to test with`);

const flat: Heights = () => 50;
const tilt = (e: number, n: number): Heights => (p) => 50 + (p[0] - 1000) * e + (p[1] - 1000) * n;
const lumpy: Heights = (p) => 50 + 4 * Math.sin(p[0] / 23) + 3 * Math.cos(p[1] / 17) + (p[1] - 1000) * 0.06;
const HILLS: [string, Heights][] = [["flat", flat], ["gentle", tilt(0.02, 0.03)], ["1 in 10 up from the road", tilt(0, 0.1)], ["1 in 10 across", tilt(0.1, 0)], ["1 in 6", tilt(-0.1, 0.13)], ["lumpy", lumpy]];

/** Every rule, from the finished levels alone. */
function check(l: Levels, layout: LayoutResult, ground: Heights, site: BNGPolygon) {
  // Roads: no steeper than 8%, starting at the road outside, meeting at the same level.
  l.roads.forEach(({ stations }, i) => {
    for (let k = 1; k < stations.length; k++) {
      const slope = Math.abs(stations[k].z - stations[k - 1].z) / geo.length(geo.sub(stations[k].p, stations[k - 1].p));
      assert.ok(slope <= 0.0805, `road ${i} is ${(slope * 100).toFixed(1)}% at ${stations[k].at.toFixed(0)}m`);
    }
    const parent = l.roads.slice(0, i).find((r) => r.stations.some((s) => geo.length(geo.sub(s.p, stations[0].p)) < 0.05));
    if (parent) {
      const at = parent.stations.find((s) => geo.length(geo.sub(s.p, stations[0].p)) < 0.05)!;
      assert.ok(Math.abs(at.z - stations[0].z) < 1e-6, `road ${i} joins ${Math.abs(at.z - stations[0].z).toFixed(2)}m above or below`);
    } else {
      assert.ok(Math.abs(stations[0].z - stations[0].ground) < 1e-6, "the way in isn't level with the road outside");
      const ten = stations.filter((s) => s.at <= 10);
      for (const s of ten) assert.ok(Math.abs(s.z - stations[0].z) <= s.at * 0.05 + 1e-6, "the mouth of the road is steeper than 1 in 20");
    }
  });
  // Homes: a drive and a garden no steeper than 1 in 12, a floor above the ground, dry.
  layout.plots.forEach((p, i) => {
    const h = l.homes[i];
    assert.equal(h.id, p.id);
    const [a, , , d] = p.plotBng;
    const back = geo.normalize(geo.sub(d, a));
    const depths = p.footprintBng.map((q) => geo.dot(geo.sub(q, a), back));
    const drive = Math.min(...depths);
    assert.ok(Math.abs(h.pad - h.street) <= drive / 12 + 1e-6, `${h.id}'s drive is steeper than 1 in 12`);
    assert.ok(Math.abs(h.floor - h.pad - 0.15) < 1e-9);
    const garden = geo.length(geo.sub(d, a)) - Math.max(...depths);
    assert.ok(Math.abs(h.rear - h.pad) <= garden / 12, `${h.id}'s garden is steeper than 1 in 12`);
    // The street it meets is the nearest road's own level. Round a turning bay, that's the nearest to the circle's middle.
    const front = geo.scale(geo.add(a, p.plotBng[1]), 0.5);
    let from = front;
    if (!layout.roads.some((r) => distanceToPath(r.centerlineBng, front) < 6.3)) {
      const circle = (layout.turningHeadsBng ?? []).find((c) => c.some((q, k) => geo.distancePointToSegment(front, q, c[(k + 1) % 4]) < 3.6));
      if (circle) from = geo.scale(geo.add(circle[0], circle[2]), 0.5);
    }
    let street = ground(front);
    let nearest = from === front ? 6.5 : 17;
    l.roads.forEach(({ stations }) => stations.forEach((s) => {
      const m = geo.length(geo.sub(s.p, from));
      if (m < nearest) [nearest, street] = [m, s.z];
    }));
    assert.ok(Math.abs(street - h.street) < 0.2, `${h.id} meets a street at ${h.street.toFixed(2)}, not ${street.toFixed(2)}`);
  });
  // Earth: add it all up again on a fine grid, from the finished surface.
  let cut = 0;
  let fill = 0;
  const xs = site.map((p) => p[0]);
  const ys = site.map((p) => p[1]);
  for (let x = Math.min(...xs) + 0.5; x < Math.max(...xs); x++) {
    for (let y = Math.min(...ys) + 0.5; y < Math.max(...ys); y++) {
      const dz = l.surface([x, y]) - ground([x, y]);
      if (dz < 0) cut -= dz;
      else fill += dz;
    }
  }
  const close = (mine: number, theirs: number, what: string) => assert.ok(Math.abs(mine - theirs) <= 25 + theirs * 0.08, `${what}: ${mine.toFixed(0)} m³, counted again ${theirs.toFixed(0)}`);
  close(l.cutM3, cut, "dug out");
  close(l.fillM3, fill, "put in");
  // Walls: nowhere between two plots, or between a plot and next door's land, is there a step of over 0.45m with no wall within a metre.
  const walled = (p: BNGPoint) => l.walls.some((w) => geo.distancePointToSegment(p, w.a, w.b) < 1.2);
  const plotAt = (p: BNGPoint) => layout.plots.findIndex((q) => geo.pointInPolygon(p, q.plotBng));
  for (const [i, p] of layout.plots.entries()) {
    for (const [a, b] of [[p.plotBng[1], p.plotBng[2]], [p.plotBng[2], p.plotBng[3]], [p.plotBng[3], p.plotBng[0]]]) {
      const long = geo.length(geo.sub(b, a));
      const u = geo.scale(geo.sub(b, a), 1 / long);
      // Plots run anticlockwise or clockwise: try both ways out.
      for (const side of [1, -1]) {
        for (let m = 1; m < long - 1; m++) {
          const on = geo.add(a, geo.scale(u, m));
          const beside = geo.add(on, [-u[1] * side * 0.4, u[0] * side * 0.4]);
          const inside = geo.add(on, [u[1] * side * 0.4, -u[0] * side * 0.4]);
          if (plotAt(inside) !== i || plotAt(beside) === i) continue;
          const step = Math.abs(l.surface(inside) - l.surface(beside));
          const theirs = !geo.pointInPolygon(beside, site) || plotAt(beside) >= 0;
          if (theirs && step > 0.45) assert.ok(walled(on), `a ${step.toFixed(2)}m step beside ${p.id} has no wall`);
        }
      }
    }
  }
  // Open land: never a cliff. Away from any wall, nowhere is made steeper than 45 degrees.
  const open = (p: BNGPoint) => geo.pointInPolygon(p, site) && plotAt(p) < 0;
  for (let x = Math.min(...xs) + 0.7; x < Math.max(...xs); x += 1.7)
    for (let y = Math.min(...ys) + 0.7; y < Math.max(...ys); y += 1.7) {
      const [p, q]: BNGPoint[] = [[x, y], [x + 0.6, y + 0.6]];
      if (!open(p) || !open(q) || l.walls.some((w) => geo.distancePointToSegment(p, w.a, w.b) < 13)) continue;
      const [step, before] = [Math.abs(l.surface(p) - l.surface(q)), Math.abs(ground(p) - ground(q))];
      assert.ok(step <= before + 0.9, `a ${step.toFixed(2)}m cliff on open land at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  for (const w of l.walls) assert.ok(w.heightM >= 0.3 - 1e-6 && w.tallestM >= w.heightM - 1e-6 && geo.length(geo.sub(w.b, w.a)) > 0.09);
  const face = l.walls.reduce((s, w) => s + w.heightM * geo.length(geo.sub(w.b, w.a)), 0);
  assert.ok(Math.abs(face - l.wallM2) <= 1 + l.wallM2 * 0.02, `walls add up to ${face.toFixed(0)} m², not ${l.wallM2.toFixed(0)}`);
}

for (const [name, hill] of HILLS) test(`${name}: roads, drives, gardens, earth and walls all hold`, () => check(levelsOf(built, SITE, hill), built, hill, SITE));

test("flat land needs nothing doing to it", () => {
  const l = levelsOf(built, SITE, flat);
  assert.ok(l.wallM2 === 0 && l.walls.length === 0 && l.steepest < 1e-9);
  assert.ok(l.cutM3 + l.fillM3 < 1e-6);
  assert.equal(roughGroundworks(built.roads.map((r) => r.centerlineBng), built.plots.map((p) => ({ plot: p.plotBng, footprint: p.footprintBng })), [], flat, RATES) < 1e-6, true);
});

test("a height is read where it's asked for, not half a metre down the slope", () => {
  // A plane falling both ways, as metre squares: each holds the height at its own middle.
  const plane = (e: number, n: number) => 50 + 0.1 * e - 0.08 * n;
  const [west, north, wide, tall] = [1000, 2060, 60, 60];
  const z = Float32Array.from({ length: wide * tall }, (_, k) => plane(west + (k % wide) + 0.5, north - Math.floor(k / wide) - 0.5));
  for (const stepM of [2, 4]) {
    const got = spread({ z, west, north, wide, tall, empty: null }, [1010, 2010, 1050, 2050], stepM);
    got.z.forEach((v, k) => assert.ok(Math.abs(v - plane(1010 + (k % got.cols) * stepM, 2010 + Math.floor(k / got.cols) * stepM)) < 0.001));
  }
});

test("England's survey tiles are named and split the way Ordnance Survey does it", () => {
  // From the publisher's own list: SE01nw covers 400000 to 405000, 415000 to 420000.
  for (const [e, n, name] of [[400000, 415000, "SE01nw"], [404999, 419999, "SE01nw"], [405000, 415000, "SE01ne"], [400000, 414999, "SE01sw"], [292500, 92500, "SX99sw"], [623000, 308500, "TG20nw"], [424900, 564500, "NZ26sw"], [349500, 312500, "SJ41se"]] as const) assert.equal(tileAt(e, n).name, name);
  const four = tilesOver(404900, 414800, 405100, 415200);
  assert.deepEqual(four.map((t) => t.tile.name).sort(), ["SE01ne", "SE01nw", "SE01se", "SE01sw"]);
  assert.equal(four.reduce((sum, t) => sum + (t.e - t.w) * (t.n - t.s), 0), 200 * 400, "the parts don't make up the box");
  assert.equal(tilesOver(400000, 415000, 405000, 420000).length, 1);
});

test("roads that join up meet at the same level, on ground that rises and falls", () => {
  const lumpy = ([x, y]: BNGPoint) => 6 * Math.sin((x - 200000) / 23) + 5 * Math.cos((y - 200000) / 31) + (x - 200000) * 0.04;
  const p = (x: number, y: number): BNGPoint => [200000 + x, 200000 + y];
  const loop = [[p(80, 0), p(80, 110)], [p(80, 33), p(140, 33)], [p(80, 110), p(140, 110)], [p(140, 33), p(140, 110)]];
  // From one way in to another, the second one meeting the first partway along.
  const through = [[p(20, 0), p(20, 120)], [p(130, 0), p(130, 60)], [p(130, 60), p(20, 60)]];
  for (const paths of [loop, through]) {
    const levels = roadLevels(paths, lumpy);
    levels.forEach(({ stations, steepest }, i) => {
      assert.ok(steepest <= STEEPEST_ROAD + 1e-9, `road ${i + 1} is ${(steepest * 100).toFixed(1)}%`);
      for (const at of [stations[0], stations[stations.length - 1]])
        levels.forEach((other, j) => {
          const met = j === i ? undefined : other.stations.find((s) => geo.length(geo.sub(s.p, at.p)) < 0.01);
          if (met) assert.ok(Math.abs(met.z - at.z) < 1e-6, `roads ${i + 1} and ${j + 1} meet ${Math.abs(met.z - at.z).toFixed(2)}m apart`);
        });
    });
  }
  const last = roadLevels(loop, lumpy)[3].stations;
  assert.ok(roadLevels(loop, lumpy)[2].stations.some((s) => geo.length(geo.sub(s.p, last[last.length - 1].p)) < 0.01), "the last side of the loop doesn't reach the others");
});

test("the steeper the ground, the more it costs, whichever way it's worked out", () => {
  const paths = built.roads.map((r) => r.centerlineBng);
  const homes = built.plots.map((p) => ({ plot: p.plotBng, footprint: p.footprintBng }));
  const costs = [0.03, 0.06, 0.1, 0.15].map((n) => {
    const hill = tilt(n * 0.4, n);
    return [groundworksCost(levelsOf(built, SITE, hill), RATES), roughGroundworks(paths, homes, built.turningHeadsBng ?? [], hill, RATES), guessGroundworks(paths, hill, RATES)];
  });
  for (const k of [0, 1, 2]) for (let i = 1; i < costs.length; i++) assert.ok(costs[i][k] > costs[i - 1][k], `${k}: ${costs.map((c) => Math.round(c[k])).join()}`);
  for (const [full, rough] of costs.slice(1)) assert.ok(rough > full * 0.5 && rough < full * 1.7, `rough ${rough.toFixed(0)}, full ${full.toFixed(0)}`);
});

test("on a hillside the search picks roads that cost less to build on it", () => {
  const cost = (ground: Ground | undefined, seed: number, hill: Heights) => {
    const out = generateLayout(SITE, ENTRANCE, { localAuthority: "pembrokeshire", roadsOutside: [], ground, effort: { ...EFFORT, tries: 400, seed } });
    return { homes: out.metrics.totalUnits, cost: groundworksCost(levelsOf(out.layout, SITE, hill), RATES) };
  };
  const hill = tilt(0.02, 0.13);
  const grid = gridOf(hill);
  let [knowing, blind] = [0, 0];
  for (const seed of [1, 2, 3]) {
    const [a, b] = [cost(grid, seed, hill), cost(undefined, seed, hill)];
    // A home is worth about £34,000 to the land.
    knowing += a.homes * 34000 - a.cost;
    blind += b.homes * 34000 - b.cost;
  }
  assert.ok(knowing > blind, `knowing the ground ${Math.round(knowing / 3)}, not knowing ${Math.round(blind / 3)}`);
  console.log(`      worth £${Math.round((knowing - blind) / 3).toLocaleString("en-GB")} more on average`);
});

function gridOf(hill: Heights): Ground {
  const [west, south, stepM, cols, rows] = [980, 980, 2, 91, 76];
  return { key: "made up", west, south, stepM, cols, rows, z: Float32Array.from({ length: cols * rows }, (_, k) => hill([west + (k % cols) * stepM, south + Math.floor(k / cols) * stepM])) };
}

test("heights survive being packed, and are right between the points", () => {
  const g = gridOf(lumpy);
  const back = unpackGround({ status: "ok", ...g, ...packHeights(g.z), source: { name: "", date: "" } } as PackedGround, "made up");
  for (let k = 0; k < g.z.length; k += 7) assert.ok(Math.abs(back.z[k] - g.z[k]) < 0.006);
  for (const p of [[1003.3, 1011.7], [1077.1, 1050.5], [1139, 1109]] as BNGPoint[]) assert.ok(Math.abs(heightAt(back, p) - lumpy(p)) < 0.06, `${heightAt(back, p)} for ${lumpy(p)}`);
});

// Real sites, on their real ground.
const DIR = "test-sites/ground";
for (const file of existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".json")) : []) {
  test(`real ground: ${file.replace(".json", "")}`, () => {
    const g = unpackGround(JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")) as PackedGround, file);
    const site = JSON.parse(readFileSync(`test-sites/${file}`, "utf8")) as { boundaryBng: BNGPolygon; entranceBng: BNGPoint };
    const hill: Heights = (p) => heightAt(g, p);
    const out = generateLayout(site.boundaryBng, site.entranceBng, { localAuthority: "pembrokeshire", roadsOutside: [], ground: g, effort: { tries: 200, timeBudgetMs: Infinity } });
    const t = performance.now();
    const l = levelsOf(out.layout, site.boundaryBng, hill);
    const ms = performance.now() - t;
    check(l, out.layout, hill, site.boundaryBng);
    const homes = out.metrics.totalUnits;
    console.log(`      ${homes} homes, steepest road 1 in ${Math.round(1 / l.steepest)}, ${Math.round(l.wallM2)} m² of wall, ${Math.round(l.cutM3)} m³ out, ${Math.round(l.fillM3)} m³ in, £${Math.round(groundworksCost(l, RATES) / homes).toLocaleString("en-GB")} a home, ${ms.toFixed(0)} ms`);
  });
}

console.log(`\n${passed} passed`);
