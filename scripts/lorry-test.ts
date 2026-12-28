// Is the bin lorry telling the truth? Every spot it stands in is checked
// against the finished roads and homes, with none of the code that chose it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateLayout, geo } from "../src/engine";
import type { BNGPoint, BNGPolygon, LayoutResult } from "../src/engine/types";
import { roundsOf, type Round } from "../src/lib/lorry/drive";
import { lorryResult } from "../src/lib/lorry/result";
import { BAY, baysOn } from "../src/engine/turningBay";
import { roadShapes } from "../src/map/drawing/land";

/** Off the drawings the councils publish: 11.2 m long, 2.53 m wide, first axle 1.67 m back, 6.2 m to the last axle but turning about the middle of the pair, 9.5 m kerb to kerb. */
const LONG = 11.2;
const WIDE = 2.53;
const FRONT = 1.67;
const BASE = 4.815 + 1.385 / 2;
const KERB = 9.5;

const gap = (p: BNGPoint, ring: BNGPolygon) => (geo.pointInPolygon(p, ring) ? 0 : Math.min(...ring.map((a, i) => geo.distancePointToSegment(p, a, ring[(i + 1) % ring.length]))));

/** Everything wrong with a round, in words. */
function faults(round: Round, layout: LayoutResult, start: BNGPoint): string[] {
  const { tarmac } = roadShapes(layout);
  // Past the entrance it's on somebody else's road.
  const away = (p: BNGPoint) => geo.length(geo.sub(p, start));
  const mouth = layout.roads.find((r) => geo.length(geo.sub(r.centerlineBng[0], start)) < 1)!.centerlineBng;
  const inward = geo.normalize(geo.sub(mouth[1], mouth[0]));
  const outside = (p: BNGPoint) => geo.dot(geo.sub(p, start), inward) < 0.5 && away(p) < 25;
  const said = new Set<string>();
  round.poses.forEach((p, i) => {
    const at = (u: number, v: number): BNGPoint => [p.x + Math.cos(p.turn) * u - Math.sin(p.turn) * v, p.y + Math.sin(p.turn) * u + Math.cos(p.turn) * v];
    const off = (q: BNGPoint) => (outside(q) ? 0 : Math.min(...tarmac.map((r) => gap(q, r))));
    for (const u of [0, BASE]) for (const v of [-1.25, 1.25]) if (off(at(u, v)) > 0.23) said.add(`a wheel ${off(at(u, v)).toFixed(2)} m off the road`);
    for (const u of [FRONT + BASE, FRONT + BASE - LONG]) for (const v of [-WIDE / 2, 0, WIDE / 2]) {
      const q = at(u, v);
      if (off(q) > 0.7) said.add(`its body ${off(q).toFixed(2)} m over the kerb`);
      if (layout.plots.some((x) => geo.pointInPolygon(q, x.footprintBng))) said.add("it drove into a house");
    }
    if (i === 0) return;
    const was = round.poses[i - 1];
    const moved = Math.hypot(p.x - was.x, p.y - was.y);
    const turned = Math.abs(Math.atan2(Math.sin(p.turn - was.turn), Math.cos(p.turn - was.turn)));
    if (moved > 0.75) said.add(`it jumped ${moved.toFixed(1)} m`);
    // The outside front wheel can't be asked to go round tighter than it does.
    if (turned > 0.001 && Math.hypot(moved / turned + 1.25, BASE) < KERB - 0.06) said.add(`it turned in ${Math.hypot(moved / turned + 1.25, BASE).toFixed(1)} m`);
    const ahead = (p.x - was.x) * Math.cos(was.turn) + (p.y - was.y) * Math.sin(was.turn) > 0;
    if (moved > 0.01 && ahead === p.back) said.add("it says it's reversing when it isn't, or the other way round");
  });
  const [first, last] = [round.poses[0], round.poses[round.poses.length - 1]];
  if (away([last.x, last.y]) > 22) said.add("it never left");
  if (Math.cos(first.turn - last.turn) > -0.9) said.add("it left backwards");
  return [...said];
}

let slowest = 0;
for (const id of ["fern-rise-neyland", "sageston-hays-lane", "l-shaped", "cul-de-sac", "larger-greenfield", "nant-y-dderwen-saundersfoot", "gibbas-way-pembroke", "meads-priory-road-milford-haven", "pond-bridge-johnston", "beaconing-fields-milford-haven", "slade-lane-haverfordwest"]) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  for (const tries of [150, 500]) {
    const { layout } = generateLayout(site.boundaryBng, site.entranceBng, { ...site.inputs, effort: { tries, timeBudgetMs: Infinity } });
    const began = performance.now();
    const rounds = roundsOf(layout);
    slowest = Math.max(slowest, performance.now() - began);
    const heads = layout.turningHeadsBng ?? [];
    const stops = rounds.flatMap((r) => r.stops);
    assert.ok(stops.length >= heads.length, `${id}: ${heads.length} turning places and only ${stops.length} visited`);
    assert.deepEqual(stops.filter((s) => s.moves === null), [], `${id}: somewhere it can't turn, on roads that keep every rule`);
    assert.ok(Math.max(0, ...stops.map((s) => s.moves!)) <= 5, `${id}: ${stops.map((s) => s.moves)}`);
    for (const r of rounds) {
      const start = layout.roads.map((x) => x.centerlineBng[0]).reduce((a, b) => (Math.hypot(b[0] - r.poses[0].x, b[1] - r.poses[0].y) < Math.hypot(a[0] - r.poses[0].x, a[1] - r.poses[0].y) ? b : a));
      assert.deepEqual(faults(r, layout, start), [], id);
    }
    console.log(`PASS  ${id}, ${layout.roads.length} roads: ${stops.map((s) => s.moves).join(", ") || "nothing to turn round in"}`);
  }
}

// Junctions made by hand, where we know the answer.
const road = (id: string, line: BNGPoint[]) => ({ id, centerlineBng: line, widthM: 5.5, pavementWidthM: 2 });
const layoutOf = (...lines: BNGPoint[][]): LayoutResult => ({ plots: [], roads: lines.map((l, i) => road(String(i), l)), parkingSpacesBng: [] });
const movesOf = (l: LayoutResult) => roundsOf(l).flatMap((r) => r.stops.map((s) => s.moves));
assert.deepEqual(movesOf(layoutOf([[0, 0], [0, 60]], [[0, 60], [16, 60]])), [null], "it turned round in a bend");
assert.deepEqual(movesOf(layoutOf([[0, 0], [0, 73]], [[0, 60], [16, 60]])), [3], "it couldn't use a side road with room to pull past it");
assert.deepEqual(movesOf(layoutOf([[0, 0], [0, 60]], [[0, 60], [12, 60]], [[0, 60], [-12, 60]])), [3], "it couldn't use a T");
assert.deepEqual(movesOf(layoutOf([[0, 0], [0, 18]])), [], "a road it can back out of needs no turning");
console.log("PASS  bends, side roads and Ts");

// The way the site points mustn't matter.
for (const deg of [0, 17, 45, 90, 133]) {
  const turn = (p: BNGPoint): BNGPoint => geo.rotateAround([p[0] + 200000, p[1] + 200000], [200000, 200000], (deg * Math.PI) / 180);
  // Everywhere the engine puts a turning bay: either side of the road, 12m from its end or a little further back.
  const road: BNGPoint[] = [[0, 0], [0, 70]];
  const places = baysOn(road);
  assert.equal(places.length, 4);
  for (const bay of places) {
    const l = { ...layoutOf(road.map(turn)), turningHeadsBng: [bay.map(turn)] };
    assert.deepEqual(movesOf(l), [3], `turned ${deg}°, a bay at ${bay[2]}`);
  }
}
console.log("PASS  a turning bay is big enough, on either side, whichever way the site points");

// It's as small as it can be: a bay any shorter, or nearer the end of the road, takes more than three moves one side or the other.
const stub = (side: number, reach: number, past: number) => movesOf(layoutOf([[0, 0], [0, 60 + past]], [[0, 60], [side * reach, 60]]))[0] ?? null;
const worst = (reach: number, past: number) => Math.max(...[1, -1].map((side) => stub(side, reach, past) ?? Infinity));
assert.equal(worst(BAY, BAY), 3);
assert.ok(worst(BAY - 2, BAY) > 3 && worst(BAY, BAY - 2) > 3, "a smaller bay would do");
console.log("PASS  and no bigger than it has to be");

// Roads that join up need no turning at all.
assert.deepEqual(movesOf(layoutOf([[0, 0], [0, 60]], [[0, 60], [60, 60]], [[60, 60], [60, 0]], [[60, 0], [0, 0.5]])), [], "it turned round on a loop");
console.log("PASS  a way round needs no turning");

const say = (...moves: (number | null)[]) => lorryResult([{ poses: [], stops: moves.map((m) => ({ at: [0, 0], moves: m, from: 0, to: 0 })) }]);
assert.deepEqual([say(3, 3).verdict, say(3, 5).verdict, say(3, null).verdict, lorryResult([]).verdict], ["pass", "warn", "fail", "pass"]);
assert.equal(say(3, 5).say, "It gets round, but takes 5 moves at 1 of 2 dead ends. Many councils want 3 or fewer");
assert.equal(say(null).say, "A bin lorry can’t turn round here");
console.log(`PASS  what it says\n\nAll passed. Slowest ${Math.round(slowest)} ms.`);
