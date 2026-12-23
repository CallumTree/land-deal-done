// Roads placed by hand: the engine must keep the road exactly where the
// user put it, say plainly when it breaks a rule, and pass the same
// independent checker as every other layout.
//
// Run with: npm run test:road

import { generateLayout, geo } from "../src/engine";
import type { BNGPoint, BNGPolygon, EngineInputs, SideRoad } from "../src/engine/types";
import { QUICK } from "./effort";
import { generateShapes } from "./fuzz-shapes";
import { checkInvariants } from "./invariants";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

// --- Fixed cases on a 80 x 120m site, entrance midway along the south edge ---
const site: BNGPolygon = [[200000, 200000], [200080, 200000], [200080, 200120], [200000, 200120]];
const start: BNGPoint = [200040, 200000];
const run = (roadEnd: BNGPoint, extra: EngineInputs = {}, entrance = start) => generateLayout(site, entrance, { roadEnd, ...extra });
const nothingHere = { polygon: [[200030, 200050], [200050, 200050], [200050, 200060], [200030, 200060]] as BNGPolygon, label: "x", hardness: "hard" as const, reason: "choice" as const, bars: "everything" as const };

const long = run([200040, 200110]);
const short = run([200040, 200060]);
check("a longer road fits more homes than a shorter one", long.metrics.totalUnits > short.metrics.totalUnits && short.metrics.totalUnits > 0, `${long.metrics.totalUnits} vs ${short.metrics.totalUnits}`);
const skew = run([200060, 200100]);
check("homes follow a skewed road", skew.metrics.totalUnits > 0 && checkInvariants(skew, site, start, { roadEnd: [200060, 200100] }).every((r) => r.pass));
for (const [name, out, words] of [
  ["a road off the site", run([200040, 200130]), "outside the site"],
  ["a road pointing out of the site", run([200040, 199950]), "outside the site"],
  ["a road along the edge", run([200079, 200004]), "along the edge"],
  ["a road too short to turn in", run([200040, 200010]), "too short"],
  ["a road with no room to turn", generateLayout([[200000, 200000], [200014, 200000], [200014, 200120], [200000, 200120]], [200007, 200000], { roadEnd: [200007, 200100] }), "turning circle"],
  ["a road across “Nothing here” land", run([200040, 200100], { restrictions: [nothingHere] }), "Nothing here"],
  ["a road that no longer starts on the boundary", run([200040, 200100], {}, [200040, 200005]), "no longer starts on the boundary"],
] as const) {
  check(`${name} is refused with a reason`, out.metrics.totalUnits === 0 && out.metrics.zeroHomesCause === "road-breaks-rule" && out.metrics.zeroHomesReason!.includes(words), String(out.metrics.zeroHomesReason));
}

// --- A second entrance ---
{
  // Two fields joined by a neck too narrow for a road with its pavements: one way in can only ever reach one of them.
  const pair: BNGPolygon = [[200000, 200000], [200080, 200000], [200080, 200060], [200088, 200060], [200088, 200000], [200168, 200000], [200168, 200110], [200088, 200110], [200088, 200066], [200080, 200066], [200080, 200110], [200000, 200110]];
  const [west, east]: BNGPoint[] = [[200040, 200000], [200128, 200000]];
  const one = generateLayout(pair, west, { effort: QUICK });
  const inputs: EngineInputs = { effort: QUICK, secondEntrance: east };
  const two = generateLayout(pair, west, inputs);
  const eastHomes = (o: typeof one) => o.layout.plots.filter((p) => p.plotBng[0][0] > 200088).length;
  check("one entrance can't reach the far field", one.metrics.totalUnits > 0 && eastHomes(one) === 0, `${eastHomes(one)} homes there`);
  check(`a second entrance opens it up (${one.metrics.totalUnits} homes, then ${two.metrics.totalUnits})`, eastHomes(two) > 0 && two.metrics.totalUnits > one.metrics.totalUnits * 1.6, `${eastHomes(two)} homes there`);
  const fails = checkInvariants(two, pair, west, inputs).filter((r) => !r.pass);
  check("a design with two entrances passes the checker", fails.length === 0, fails.map((f) => f.detail).join("; "));
  const again = generateLayout(pair, west, { ...inputs, ...two.plan });
  check("the design can be handed back and rebuilt the same", again.metrics.totalUnits === two.metrics.totalUnits, `${again.metrics.totalUnits} homes`);

  const side = (secondEntrance: BNGPoint, end: BNGPoint, more: SideRoad[] = []) =>
    generateLayout(pair, west, { roadEnd: [200040, 200100], secondEntrance, sideRoads: [{ from: -1, at: 0, end }, ...more] });
  for (const [name, out, words] of [
    ["a second entrance off the boundary", side([200128, 200010], [200128, 200100]), "no longer starts on the boundary"],
    ["a second road too short to turn in", side(east, [200128, 200008]), "too short"],
    ["a second road running off the site", side(east, [200128, 200130]), "outside the site"],
    ["two roads from the second entrance", side(east, [200128, 200100], [{ from: -1, at: 0, end: [200110, 200080] }]), "Only one road"],
    ["entrances on top of each other", side([200046, 200000], [200060, 200090]), "runs into another road"],
  ] as const) {
    check(`${name} is refused with a reason`, out.metrics.totalUnits === 0 && out.metrics.zeroHomesReason!.includes(words), String(out.metrics.zeroHomesReason));
  }
}

// --- Random roads on random sites up to 3ha, both quality levels ---
const SEEDS = [7, 991, 5, 4242, 123, 2026];
let seed = 0;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shapes = generateShapes(42, 300, true).filter((s) => s.areaHectares <= 3);
const tally = { homes: 0, empty: 0, broken: 0 };
const times: number[] = [];
let runs = 0;
let bad = 0;
for (const [s, shape] of SEEDS.flatMap((s) => shapes.map((shape, i) => [i === 0 ? s : null, shape] as const))) {
  if (s !== null) seed = s;
  const b = shape.boundaryBng;
  const xs = b.map((p) => p[0]);
  const ys = b.map((p) => p[1]);
  for (let k = 0; k < 10; k++) {
    const i = Math.floor(rand() * b.length);
    const t = rand();
    const c = b[(i + 1) % b.length];
    const entrance: BNGPoint = [b[i][0] + (c[0] - b[i][0]) * t, b[i][1] + (c[1] - b[i][1]) * t];
    // Half anywhere near the site; half roughly straight in, so plenty can be built.
    let roadEnd: BNGPoint = [Math.min(...xs) + rand() * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + rand() * (Math.max(...ys) - Math.min(...ys))];
    if (k % 2) {
      const { normal, tangent } = geo.entranceEdgeFrame(b, entrance);
      const reach = Math.sqrt(shape.areaHectares * 10000) * (0.2 + rand());
      roadEnd = geo.add(entrance, geo.add(geo.scale(normal, reach), geo.scale(tangent, reach * (rand() - 0.5) * 0.6)));
    }
    const inputs: EngineInputs = { roadEnd, restrictions: shape.restrictions, quality: k % 5 === 0 ? "draft" : "full" };
    if (k % 3 === 0) {
      // A third of them with a road from a second entrance as well, roughly straight in.
      const j = Math.floor(rand() * b.length);
      const e = b[(j + 1) % b.length];
      const at = 0.1 + rand() * 0.8;
      const second: BNGPoint = [b[j][0] + (e[0] - b[j][0]) * at, b[j][1] + (e[1] - b[j][1]) * at];
      const { normal, tangent } = geo.entranceEdgeFrame(b, second);
      const reach = Math.sqrt(shape.areaHectares * 10000) * (0.15 + rand() * 0.5);
      inputs.secondEntrance = second;
      inputs.sideRoads = [{ from: -1, at: 0, end: geo.add(second, geo.add(geo.scale(normal, reach), geo.scale(tangent, reach * (rand() - 0.5) * 0.6))) }];
    }
    const t0 = performance.now();
    const out = generateLayout(b, entrance, inputs);
    times.push(performance.now() - t0);
    if (process.argv.includes("--slow") && times[times.length - 1] > 15) console.log(`  slow ${shape.id} #${k} ${times[times.length - 1].toFixed(0)}ms, ${out.metrics.totalUnits} homes, ${shape.areaHectares.toFixed(2)}ha`);
    runs++;
    if (out.metrics.totalUnits > 0) tally.homes++;
    else if (out.metrics.zeroHomesCause === "road-breaks-rule") tally.broken++;
    else tally.empty++;
    const fails = checkInvariants(out, b, entrance, inputs).filter((r) => !r.pass);
    if (fails.length > 0 && ++bad <= 15) console.log(`  ${shape.id} #${k} (road ${runs}): ${fails.map((f) => `${f.label}: ${f.detail}`).join("; ")}`);
  }
}
times.sort((a, b) => a - b);
console.log(`      ${runs} random roads on ${shapes.length} sites: ${tally.homes} with homes, ${tally.empty} valid but empty, ${tally.broken} refused`);
console.log(`      solve time: median ${times[times.length >> 1].toFixed(1)}ms, 95% under ${times[Math.floor(times.length * 0.95)].toFixed(1)}ms, max ${times[times.length - 1].toFixed(1)}ms`);
check("every random road passes the checker", bad === 0, `${bad} of ${runs} failed`);

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
