// Bends and side roads placed by hand: the engine must keep every road
// where the user put it, say plainly when one breaks a rule, and pass an
// independent checker that shares none of its road code.
//
// Run with: npm run test:hand-roads [-- --seed N]

import { generateLayout, geo, unusedLandPercent } from "../src/engine";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, SideRoad } from "../src/engine/types";
import { addSideRoad, handRoadPaths, moveHandle, removeSideRoad, takeOverRoad, type HandRoads } from "../src/lib/handRoads";
import { generateShapes } from "./fuzz-shapes";
import { checkInvariants } from "./invariants";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
const inputsOf = (r: HandRoads, extra: EngineInputs = {}): EngineInputs => ({ ...extra, roadEnd: r.end, ...(r.bend && { roadBend: r.bend }), sideRoads: r.sideRoads });
const problems = (out: EngineOutput, b: BNGPolygon, r: HandRoads, inputs: EngineInputs) =>
  checkInvariants(out, b, r.entrance, inputs).filter((c) => !c.pass).map((c) => `${c.label}: ${c.detail}`).join("; ");

// --- Fixed cases on a 160 x 150m site, entrance midway along the south edge ---
const O: BNGPoint = [200000, 200000];
const at = (x: number, y: number): BNGPoint => [O[0] + x, O[1] + y];
const site: BNGPolygon = [at(0, 0), at(160, 0), at(160, 150), at(0, 150)];
const straight: HandRoads = { entrance: at(80, 0), end: at(80, 140), bend: null, sideRoads: [] };
const run = (r: HandRoads, extra: EngineInputs = {}) => generateLayout(site, r.entrance, inputsOf(r, extra));
const good = (name: string, r: HandRoads, extra: EngineInputs = {}) => {
  const out = run(r, extra);
  const p = problems(out, site, r, inputsOf(r, extra));
  check(name, out.metrics.totalUnits > 0 && p === "", p || String(out.metrics.zeroHomesReason));
  return out.metrics.totalUnits;
};
const plain = run(straight).metrics.totalUnits;
const bent = good("homes follow a bend", { ...straight, bend: at(100, 75) });
const oneSide = good("a side road carries homes", addSideRoad(straight, 0, 0.6, at(150, 84)));
const twoSides = good("two side roads carry homes", addSideRoad(addSideRoad(straight, 0, 0.6, at(150, 84)), 0, 0.6, at(10, 84)));
good("a side road off a side road", addSideRoad(addSideRoad(straight, 0, 0.35, at(150, 49)), 1, 0.6, at(122, 120)));
good("a short side road needs no turning circle", addSideRoad(straight, 0, 0.6, at(102, 84)));
console.log(`      homes: straight ${plain}, bent ${bent}, one side road ${oneSide}, two ${twoSides}`);

const zone = { polygon: [at(100, 80), at(110, 80), at(110, 90), at(100, 90)], label: "x", hardness: "hard" as const, reason: "choice" as const, bars: "everything" as const };
const strip = (y: number) => ({ ...zone, polygon: [at(110, y), at(150, y), at(150, y + 5), at(110, y + 5)] });
for (const [name, r, words, extra] of [
  ["a bend off the site", { ...straight, bend: at(170, 75) }, "outside the site", {}],
  ["a hairpin", { ...straight, end: at(95, 30), bend: at(80, 60) }, "too tight", {}],
  ["a side road off the site", addSideRoad(straight, 0, 0.6, at(170, 84)), "outside the site", {}],
  ["a stub", addSideRoad(straight, 0, 0.6, at(86, 84)), "too short", {}],
  ["a side road at a sharp angle", addSideRoad(straight, 0, 0.3, at(110, 130)), "too sharp", {}],
  ["side roads side by side", addSideRoad(addSideRoad(straight, 0, 0.6, at(150, 84)), 0, 0.64, at(150, 90)), "runs into another road", {}],
  ["a side road that swings back", { ...straight, sideRoads: [{ from: 0, at: 0.2, end: at(80, 108), bend: at(116, 68) }] }, "runs into another road", {}],
  ["a side road across “Nothing here” land", addSideRoad(straight, 0, 0.6, at(150, 84)), "Nothing here", { restrictions: [zone] }],
  ["a side road with no room to turn", addSideRoad(straight, 0, 0.6, at(140, 84)), "turning circle", { restrictions: [strip(90), strip(73)] }],
] as [string, HandRoads, string, EngineInputs][]) {
  const out = run(r, extra);
  const p = problems(out, site, r, inputsOf(r, extra));
  check(`${name} is refused with a reason`, out.metrics.totalUnits === 0 && !!out.metrics.zeroHomesReason?.includes(words) && p === "", `${out.metrics.zeroHomesReason} ${p}`);
}

// --- Editing ---
const three = addSideRoad(addSideRoad(addSideRoad(straight, 0, 0.3, at(150, 42)), 1, 0.5, at(115, 100)), 0, 0.7, at(10, 98));
check("removing a side road removes the ones leaving it", JSON.stringify(removeSideRoad(three, 1).sideRoads) === JSON.stringify([three.sideRoads[2]]));
check("...and renumbers the rest", removeSideRoad(three, 3).sideRoads.length === 2 && removeSideRoad(addSideRoad(three, 3, 0.5, at(40, 140)), 1).sideRoads[1].from === 1);
const slid = moveHandle(three, { road: 1, part: "start" }, at(80, 60));
check("a side road's start slides along its road", Math.abs(handRoadPaths(slid)[1][0][1] - at(0, 60)[1]) < 0.2 && slid.sideRoads[0].end === three.sideRoads[0].end);
check("dragging the middle nearly straight makes it straight", moveHandle({ ...straight, bend: at(100, 75) }, { road: 0, part: "middle" }, at(81, 70)).bend === null);
const carried = moveHandle({ ...straight, bend: at(100, 70) }, { road: 0, part: "end" }, at(80, 70));
check("a bend keeps its shape when the end moves", geo.length(geo.sub(carried.bend!, at(90, 35))) < 0.15, String(carried.bend));

// --- Site not used ---
{
  const out = run(straight);
  const unused = unusedLandPercent(out.layout, site)!;
  // Counted a second way: a 1m grid of points.
  const zones = [...out.layout.plots.map((p) => p.plotBng), ...(out.layout.turningHeadsBng ?? []), [at(80 - 4.75, 0), at(80 + 4.75, 0), at(80 + 4.75, 140), at(80 - 4.75, 140)]];
  let free = 0;
  for (let x = 0.5; x < 160; x++) for (let y = 0.5; y < 150; y++) if (!zones.some((z) => geo.pointInPolygon(at(x, y), z))) free++;
  check("site not used matches a count of 1m squares", Math.abs(unused - free / 240) < 0.7, `${unused.toFixed(1)}% vs ${(free / 240).toFixed(1)}%`);
}

/** Does a single automatic road run a kerb off site: past its mouth, or at its mouth round a corner onto the land next door? The stretch under its turning circle is left out. */
function kerbOffSite(out: EngineOutput, b: BNGPolygon): boolean {
  const [a, z] = out.layout.roads[0].centerlineBng;
  const dir = geo.normalize(geo.sub(z, a));
  const lengthM = geo.length(geo.sub(z, a));
  const edgeM = (p: BNGPoint, i: number) => geo.distancePointToSegment(p, b[i], b[(i + 1) % b.length]);
  return [-2.75, 2.75].some((x) => {
    let offM = 0;
    for (let y = 0.1; y < lengthM - 16; y += 0.1) {
      const p: BNGPoint = [a[0] + dir[0] * y - dir[1] * x, a[1] + dir[1] * y + dir[0] * x];
      if (geo.pointInPolygon(p, b)) continue;
      const nearest = b.map((_, i) => i).reduce((i, j) => (edgeM(p, j) < edgeM(p, i) ? j : i));
      if (y > 5.5 || edgeM(a, nearest) > 0.5) offM += 0.1;
    }
    return offM > 0.3;
  });
}

// --- Random roads on random sites ---
const seedArg = process.argv.indexOf("--seed");
let seed = seedArg > 0 ? Number(process.argv[seedArg + 1]) : 7;
// --part 1/4 runs a quarter of the sites, so four can run side by side.
const partArg = process.argv.indexOf("--part");
const [part, parts] = partArg > 0 ? process.argv[partArg + 1].split("/").map(Number) : [1, 1];
seed += part * 1000;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shapes = generateShapes(42, 300, true).filter((s) => s.areaHectares <= 3);
const tally = { homes: 0, empty: 0, refused: 0, bends: 0, sides: 0, taken: 0, auto: 0, autoOff: 0 };
const reasons = new Map<string, number>();
const times: number[] = [];
let runs = 0;
let bad = 0;
for (const [index, shape] of shapes.entries()) {
  if (index % parts !== part - 1) continue;
  const b = shape.boundaryBng;
  const size = Math.sqrt(shape.areaHectares * 10000);
  // Taking over the engine's own road must never turn it red. Left out:
  // automatic roads that themselves run a kerb off the site (an older
  // fault, seen when the entrance is close to a corner). Counted below.
  const auto = generateLayout(b, shape.entranceBng, { restrictions: shape.restrictions });
  const zones = (shape.restrictions ?? []).filter((z) => z.hardness === "hard" && z.bars !== "buildings").map((z) => z.polygon);
  const oneRoad = auto.metrics.totalUnits > 0 && auto.layout.roads.length === 1;
  const offSite = oneRoad && kerbOffSite(auto, b);
  if (oneRoad) tally.auto++;
  if (offSite) tally.autoOff++;
  const taken = oneRoad && !offSite ? takeOverRoad(auto.layout, shape.entranceBng, b, zones) : null;
  if (taken) {
    tally.taken++;
    const again = generateLayout(b, taken.entrance, inputsOf(taken, { restrictions: shape.restrictions }));
    if (again.metrics.zeroHomesCause === "road-breaks-rule") {
      bad++;
      console.log(`  ${shape.id}: the engine's own road is refused — ${again.metrics.zeroHomesReason}`);
    }
  }
  for (let k = 0; k < 12; k++) {
    // Build up the way a user would, keeping only additions that work most of the time.
    const ok = (h: HandRoads) => generateLayout(b, h.entrance, inputsOf(h, { restrictions: shape.restrictions, quality: "draft" })).metrics.zeroHomesCause !== "road-breaks-rule";
    let r!: HandRoads;
    for (let tries = 0; tries < 5; tries++) {
      const i = Math.floor(rand() * b.length);
      const c = b[(i + 1) % b.length];
      const t = 0.2 + rand() * 0.6;
      const entrance: BNGPoint = [b[i][0] + (c[0] - b[i][0]) * t, b[i][1] + (c[1] - b[i][1]) * t];
      const { normal, tangent } = geo.entranceEdgeFrame(b, entrance);
      const reach = size * (0.4 + rand() * 0.8);
      r = { entrance, end: geo.add(entrance, geo.add(geo.scale(normal, reach), geo.scale(tangent, reach * (rand() - 0.5) * 0.5))), bend: null, sideRoads: [] };
      if (ok(r)) break;
    }
    const edits = 1 + Math.floor(rand() * 4);
    for (let e = 0; e < edits; e++) {
      for (let tries = 0; tries < 4; tries++) {
        const road = Math.floor(rand() * (r.sideRoads.length + 1));
        const paths = handRoadPaths(r);
        const from = paths[road][0];
        const to = paths[road][paths[road].length - 1];
        const dir = geo.sub(to, from);
        const across: BNGPoint = [-dir[1], dir[0]];
        const share = 0.15 + rand() * 0.8;
        const next =
          rand() < 0.4
            ? moveHandle(r, { road, part: "middle" }, geo.add(geo.add(from, geo.scale(dir, 0.4 + rand() * 0.2)), geo.scale(across, (rand() - 0.5) * 0.7)))
            : addSideRoad(r, road, share, geo.add(geo.add(from, geo.scale(dir, share)), geo.add(geo.scale(geo.normalize(across), (rand() < 0.5 ? -1 : 1) * (12 + rand() * size * 0.6)), geo.scale(dir, (rand() - 0.5) * 0.3))));
        if (ok(next) || (tries === 3 && rand() < 0.3)) {
          r = next;
          break;
        }
      }
    }
    if (!r.bend && r.sideRoads.length === 0) continue;
    const mixes: EngineInputs[] = [{}, {}, { sizeMix: { Small: 1 } }, { sizeMix: { Medium: 1 }, includeBungalows: true }, { sizeMix: { Large: 1, XL: 1 } }, { tenure: "social" }];
    const inputs = inputsOf(r, { ...mixes[k % mixes.length], restrictions: shape.restrictions, quality: k % 6 === 0 ? "draft" : "full" });
    const t0 = performance.now();
    const out = generateLayout(b, r.entrance, inputs);
    times.push(performance.now() - t0);
    runs++;
    if (out.metrics.totalUnits > 0) {
      tally.homes++;
      if (r.bend || r.sideRoads.some((s: SideRoad) => s.bend)) tally.bends++;
      if (r.sideRoads.length > 0) tally.sides++;
      const u = unusedLandPercent(out.layout, b);
      if (u === null || u <= 0 || u >= 100) {
        bad++;
        console.log(`  ${shape.id} #${k}: site not used = ${u}`);
      }
    } else if (out.metrics.zeroHomesCause === "road-breaks-rule") {
      tally.refused++;
      const why = out.metrics.zeroHomesReason!;
      reasons.set(why, (reasons.get(why) ?? 0) + 1);
    } else tally.empty++;
    const p = problems(out, b, r, inputs);
    if (p && ++bad <= 12) console.log(`  ${shape.id} #${k}: ${p}`);
  }
}
times.sort((a, b) => a - b);
console.log(`      ${runs} random layouts on ${shapes.length} sites: ${tally.homes} with homes (${tally.bends} with bends, ${tally.sides} with side roads), ${tally.empty} valid but empty, ${tally.refused} refused`);
console.log(`      ${tally.taken} automatic roads taken over by hand; ${tally.autoOff} of ${tally.auto} automatic roads run a kerb off site by themselves`);
for (const [why, n] of reasons) console.log(`        ${n} × ${why}`);
console.log(`      solve time: median ${times[times.length >> 1].toFixed(1)}ms, 95% under ${times[Math.floor(times.length * 0.95)].toFixed(1)}ms, max ${times[times.length - 1].toFixed(1)}ms`);
check("every random layout passes the checker", bad === 0, `${bad} of ${runs} failed`);

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
