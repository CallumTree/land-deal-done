// Bends and side roads placed by hand: the engine must keep every road
// where the user put it, say plainly when one breaks a rule, and pass an
// independent checker that shares none of its road code.
//
// Run with: npm run test:hand-roads [-- --seed N]

import { generateLayout, geo, unusedLandPercent } from "../src/engine";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, SideRoad } from "../src/engine/types";
import { addSideRoad, handRoadPaths, moveHandle, removeSideRoad, fromPlan, type HandRoads } from "../src/lib/handRoads";
import { breaksARule, holdRoad, type Grip } from "../src/lib/dragRoad";
import { runsThrough } from "../src/engine/userRoads";
import { QUICK } from "./effort";
import { generateShapes } from "./fuzz-shapes";
import { checkInvariants } from "./invariants";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
const inputsOf = (r: HandRoads, extra: EngineInputs = {}): EngineInputs => ({ ...extra, roadEnd: r.end, ...(r.bend && { roadBend: r.bend }), ...(r.second && { secondEntrance: r.second }), sideRoads: r.sideRoads });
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
good("a short side road needs no turning bay", addSideRoad(straight, 0, 0.6, at(102, 84)));
// Three sides of a square off the main road, and the last one joined back up.
const threeSides = addSideRoad(addSideRoad({ ...straight, end: at(80, 110) }, 0, 0.3, at(140, 33)), 0, 1, at(140, 110));
const loop = addSideRoad(threeSides, 1, 1, at(140, 108));
check("a road let go on another joins it", JSON.stringify(loop.sideRoads[2].joins) === JSON.stringify({ road: 2, at: 1 }), JSON.stringify(loop.sideRoads[2]));
good("homes go all round a loop", loop);
const bays = (r: HandRoads, extra: EngineInputs = {}) => run(r, extra).layout.turningHeadsBng?.length;
check("a loop needs no turning bays, where three dead ends did", bays(loop) === 0 && bays(threeSides) === 2, `${bays(loop)} and ${bays(threeSides)}`);
const through: HandRoads = { ...straight, end: at(80, 80), second: at(150, 0), sideRoads: [{ from: -1, at: 0, end: at(150, 80) }, { from: 0, at: 1, end: at(150, 80), joins: { road: 1, at: 1 } }] };
good("a road straight through from one way in to the other", through);
check("...needs no turning bay either", bays(through) === 0, `${bays(through)}`);
const past = addSideRoad(loop, 2, 0.5, at(110, 145));
good("a dead end off a loop", past);
check("...can turn on the loop when it's short, and needs a bay when it isn't", bays(addSideRoad(loop, 2, 0.5, at(110, 130))) === 0 && bays(past) === 1, `${bays(past)}`);
// The road runs 15m past the side road. A lorry can back up that far, but only turns if the side road takes all of it.
const circles = (sideM: number) => run(addSideRoad({ ...straight, end: at(80, 135) }, 0, 120 / 135, at(80 + sideM, 120))).layout.turningHeadsBng?.length;
check("no turning bay just past a side road a lorry can turn in", circles(20) === 0, `${circles(20)} bays`);
check("...but a stub too short for one doesn't count", circles(11) === 1, `${circles(11)} bays`);
// Found by driving one (28 Dec 2026): where a road all but ends in a short side road there's only a bend, so the side road needs somewhere to turn.
const turning = (pastM: number) => run(addSideRoad({ ...straight, end: at(80, 100 + pastM) }, 0, 100 / (100 + pastM), at(101, 100))).layout.turningHeadsBng?.length;
check("a short side road off the end of a road gets a turning bay", turning(3) === 1, `${turning(3)} bays`);
check("...and one with room to pull past it doesn't", turning(15) === 0, `${turning(15)} bays`);
console.log(`      homes: straight ${plain}, bent ${bent}, one side road ${oneSide}, two ${twoSides}`);

const zone = { polygon: [at(100, 80), at(110, 80), at(110, 90), at(100, 90)], label: "x", hardness: "hard" as const, reason: "choice" as const, bars: "everything" as const };
const strip = (y: number) => ({ ...zone, polygon: [at(110, y), at(150, y), at(150, y + 5), at(110, y + 5)] });
for (const [name, r, words, extra] of [
  ["a bend off the site", { ...straight, bend: at(170, 75) }, "outside the site", {}],
  ["a hairpin", { ...straight, end: at(95, 30), bend: at(80, 60) }, "too tight", {}],
  ["a side road off the site", addSideRoad(straight, 0, 0.6, at(170, 84)), "outside the site", {}],
  ["a stub", addSideRoad(straight, 0, 0.6, at(86, 84)), "too short", {}],
  ["a side road at a sharp angle", addSideRoad(straight, 0, 0.3, at(110, 130)), "too sharp", {}],
  ["side roads side by side", { ...straight, sideRoads: [{ from: 0, at: 0.6, end: at(150, 84) }, { from: 0, at: 0.64, end: at(150, 90) }] }, "runs into another road", {}],
  ["a road that joins at a sharp angle", { ...threeSides, sideRoads: [...threeSides.sideRoads, { from: 0, at: 0.6, end: at(140, 60), joins: { road: 1, at: 1 } }] }, "joins at too sharp", {}],
  ["a side road that swings back", { ...straight, sideRoads: [{ from: 0, at: 0.2, end: at(80, 108), bend: at(116, 68) }] }, "runs into another road", {}],
  ["a side road across “Nothing here” land", addSideRoad(straight, 0, 0.6, at(150, 84)), "Nothing here", { restrictions: [zone] }],
  ["a side road with no room to turn", addSideRoad(straight, 0, 0.6, at(140, 84)), "turning bay", { restrictions: [strip(90), strip(73)] }],
] as [string, HandRoads, string, EngineInputs][]) {
  const out = run(r, extra);
  const p = problems(out, site, r, inputsOf(r, extra));
  check(`${name} is refused with a reason`, out.metrics.totalUnits === 0 && !!out.metrics.zeroHomesReason?.includes(words) && p === "", `${out.metrics.zeroHomesReason} ${p}`);
}

// It can't be drawn at all, so there's nothing for the checker to look at.
const circular = run({ ...straight, sideRoads: [{ from: 0, at: 0.5, end: at(140, 70), joins: { road: 2, at: 1 } }, { from: 1, at: 0.5, end: at(110, 120) }] }).metrics;
check("a road can't join one that leaves it", circular.totalUnits === 0 && !!circular.zeroHomesReason?.includes("can't join"), String(circular.zeroHomesReason));

// --- Editing ---
const three = addSideRoad(addSideRoad(addSideRoad(straight, 0, 0.3, at(150, 42)), 1, 0.5, at(115, 100)), 0, 0.7, at(10, 98));
check("removing a side road removes the ones leaving it", JSON.stringify(removeSideRoad(three, 1).sideRoads) === JSON.stringify([three.sideRoads[2]]));
check("...and renumbers the rest", removeSideRoad(three, 3).sideRoads.length === 2 && removeSideRoad(addSideRoad(three, 3, 0.5, at(40, 140)), 1).sideRoads[1].from === 1);
const cut = removeSideRoad(loop, 2);
check("removing a road another runs into leaves that one where it was, stopping there", cut.sideRoads.length === 2 && cut.sideRoads[1].joins === undefined && geo.length(geo.sub(handRoadPaths(cut)[2][1], at(140, 110))) < 0.1, JSON.stringify(cut.sideRoads));
const slid = moveHandle(three, { road: 1, part: "start" }, at(80, 60));
check("a side road's start slides along its road", Math.abs(handRoadPaths(slid)[1][0][1] - at(0, 60)[1]) < 0.2 && slid.sideRoads[0].end === three.sideRoads[0].end);
check("dragging the middle nearly straight makes it straight", moveHandle({ ...straight, bend: at(100, 75) }, { road: 0, part: "middle" }, at(81, 70)).bend === null);
const carried = moveHandle({ ...straight, bend: at(100, 70) }, { road: 0, part: "end" }, at(80, 70));
check("a bend keeps its shape when the end moves", geo.length(geo.sub(carried.bend!, at(90, 35))) < 0.15, String(carried.bend));

// --- Dragging ---
{
  const land = { boundary: site, nothingHere: [] as BNGPolygon[] };
  const crossed = addSideRoad(addSideRoad(straight, 0, 0.5, at(150, 70)), 0, 0.5, at(10, 70));
  const ends = (r: HandRoads) => handRoadPaths(r).map((p) => p[p.length - 1]);
  const near = (a: BNGPoint, b: BNGPoint, m: number) => geo.length(geo.sub(a, b)) <= m;

  const far = holdRoad(straight, { road: 0, part: "end" }, land)(at(80, 190));
  check("a road pulled past the edge stops short of it", !breaksARule(far.roads, land) && far.roads.end[1] > at(0, 140)[1] && far.stop!.reason.includes("outside the site"), JSON.stringify(far));
  const aside = holdRoad(straight, { road: 0, part: "end" }, land)(at(190, 100));
  check("...and slides along it to where the finger is", aside.roads.end[0] > at(145, 0)[0] && Math.abs(aside.roads.end[1] - at(0, 100)[1]) < 1, String(aside.roads.end));
  check("a road let go nearly square goes square", holdRoad(straight, { road: 0, part: "end" }, land)(at(82, 120)).roads.end[0] === at(80, 0)[0]);
  check("...but one meant to lean leans", holdRoad(straight, { road: 0, part: "end" }, land)(at(92, 120)).roads.end[0] === at(92, 0)[0]);

  const shorter = holdRoad(crossed, { road: 0, part: "end" }, land)(at(80, 110)).roads;
  check("pulling a road shorter leaves its side roads where they are", handRoadPaths(shorter).slice(1).every((p) => near(p[0], at(80, 70), 0.3)), JSON.stringify(shorter.sideRoads));
  const pushed = holdRoad(crossed, { road: 0, part: "middle" }, land)(at(110, 75));
  check("a road pushed towards a side road's end shortens it rather than stopping", pushed.stop === null || pushed.stop.shortM < 12, JSON.stringify(pushed.stop));

  // The end of one road let go on another.
  const pulled = holdRoad(addSideRoad(threeSides, 1, 1, at(140, 70)), { road: 3, part: "end" }, land);
  const nearly = pulled(at(140, 88)).roads;
  const joined = pulled(at(141, 107)).roads;
  check("a road pulled up to another joins it, and lets go when it's pulled away", nearly.sideRoads[2].joins === undefined && joined.sideRoads[2].joins?.road === 2 && pulled(at(140, 80)).roads.sideRoads[2].joins === undefined, JSON.stringify([nearly.sideRoads[2], joined.sideRoads[2]]));
  const wider = holdRoad(joined, { road: 2, part: "end" }, land)(at(146, 110)).roads;
  check("moving one side of a loop keeps it joined up", !breaksARule(wider, land) && wider.sideRoads[2].joins?.road === 2 && near(ends(wider)[3], ends(wider)[2], 0.01) && ends(wider)[2][0] > at(143, 0)[0], JSON.stringify(wider.sideRoads));
  const slideIn = holdRoad(through, { road: 1, part: "start" }, land)(at(135, -4)).roads;
  check("the second way in slides along the edge", slideIn.second?.[1] === at(0, 0)[1] && Math.abs(slideIn.second[0] - at(135, 0)[0]) < 3 && !breaksARule(slideIn, land), JSON.stringify(slideIn));

  // Two roads from two ways in that don't meet (Callum, 29 Dec 2026: "could if could easily connect them"). A fingertip away is near enough, whichever is pulled.
  const FINGERTIP_M = 25;
  const apart = (secondM: number): HandRoads => ({ ...straight, end: at(80, 60), second: at(150, 0), sideRoads: [{ from: -1, at: 0, end: at(150, secondM) }] });
  const meets = (name: string, r: HandRoads, grip: Grip, finger: BNGPoint, count: number) => {
    const { roads, stop } = holdRoad(r, grip, land, FINGERTIP_M)(finger);
    const made = run(roads).metrics;
    check(name, runsThrough(roads.sideRoads) && stop === null && !breaksARule(roads, land) && roads.sideRoads.length === count && made.totalUnits > 0, JSON.stringify({ roads, stop, why: made.zeroHomesReason }));
    return roads;
  };
  check("two roads that don't meet aren't a way through", !runsThrough(apart(60).sideRoads));
  meets("the second road let go near the end of the first joins it", apart(60), { road: 1, part: "end" }, at(98, 64), 1);
  meets("the first let go near the end of the second joins it too", apart(60), { road: 0, part: "end" }, at(138, 66), 1);
  const met = meets("...and part of the way along, the second carries on past it", apart(130), { road: 0, part: "end" }, at(136, 62), 2);
  check("...to where it went before", near(ends(met)[2], at(150, 130), 0.2) && near(ends(met)[1], ends(met)[0], 0.01), JSON.stringify(ends(met)));
  meets("a new road pulled from one to the other joins them", apart(130), { from: 0, at: 0.9 }, at(132, 58), 2);
  check("further off, they stay apart", !runsThrough(holdRoad(apart(60), { road: 1, part: "end" }, land, FINGERTIP_M)(at(125, 75)).roads.sideRoads));

  // It goes where the finger goes (Callum, 29 Dec 2026: "can't really move to where I want it for reason seems to get stopped").
  // On his own site 1 new road in 4 got there, of the places one could go. Now 7 in 8.
  const goes = (name: string, r: HandRoads, grip: Grip, finger: BNGPoint) => {
    const { roads, stop } = holdRoad(r, grip, land, FINGERTIP_M)(finger);
    const path = handRoadPaths(roads)["part" in grip ? grip.road : roads.sideRoads.length];
    check(name, stop === null && !breaksARule(roads, land) && near(path[path.length - 1], finger, 3.5) && run(roads).metrics.totalUnits > 0, JSON.stringify({ roads, stop }));
    return roads;
  };
  const leaning = goes("a new road pulled off at a slant curves to get there", straight, { from: 0, at: 0.4 }, at(140, 115));
  check("...from where it was pulled", leaning.sideRoads[0].at === 0.4 && !!leaning.sideRoads[0].bend, JSON.stringify(leaning.sideRoads));
  const along = goes("pulled nearly along its road, it starts from further up instead", straight, { from: 0, at: 0.1 }, at(104, 132));
  check("...on the same road", along.sideRoads[0].from === 0 && along.sideRoads[0].at > 0.4, JSON.stringify(along.sideRoads));
  goes("the end of a road swung round gets there too", addSideRoad(straight, 0, 0.4, at(150, 56)), { road: 1, part: "end" }, at(140, 115));
  const passing = goes("a road it only passes doesn't grab it", crossed, { from: 0, at: 0.2 }, at(132, 47));
  check("...so it stays a road of its own", passing.sideRoads[2].joins === undefined, JSON.stringify(passing.sideRoads));

  // Pulled out from nothing: a proper road from the first moment, on the side it's pulled to.
  const pull = holdRoad(straight, { from: 0, at: 0.5 }, land);
  const steps = [3, 6, 9, 12, 20, 40, 60, 90, 120].map((m) => pull(at(80 + m, 71)));
  check("a new side road is never broken on its way out", steps.every((s) => !breaksARule(s.roads, land)));
  check("...and comes off square", steps.slice(4).every((s) => ends(s.roads)[1][1] === at(0, 70)[1]), JSON.stringify(steps.map((s) => ends(s.roads)[1])));

  const strait: BNGPolygon = [at(0, 0), at(36, 0), at(36, 150), at(0, 150)];
  const inside: HandRoads = { ...straight, entrance: at(8, 0), end: at(8, 140) };
  const noRoom = holdRoad(inside, { from: 0, at: 0.5 }, { boundary: strait, nothingHere: [] })(at(2, 70));
  check("where there's no room for a side road, nothing changes and it says why", noRoom.roads === inside && noRoom.stop !== null, JSON.stringify(noRoom));

  const blocked = { boundary: site, nothingHere: [[at(70, 100), at(90, 100), at(90, 110), at(70, 110)]] as BNGPolygon[] };
  const broken = holdRoad(straight, { road: 0, part: "end" }, blocked);
  check("a road that was already broken shows where the finger is", ends(broken(at(80, 135)).roads)[0][1] === at(0, 135)[1]);
  check("...until it works, and then it stays working", !breaksARule(broken(at(80, 85)).roads, blocked) && !breaksARule(broken(at(80, 135)).roads, blocked));
}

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
const dragTimes: number[] = [];
const tally = { dragged: 0, stopped: 0, homes: 0, empty: 0, refused: 0, bends: 0, sides: 0, joined: 0, taken: 0 };
const reasons = new Map<string, number>();
const times: number[] = [];
let runs = 0;
let bad = 0;
for (const [index, shape] of shapes.entries()) {
  if (index % parts !== part - 1) continue;
  const b = shape.boundaryBng;
  const size = Math.sqrt(shape.areaHectares * 10000);
  // Picking up one of the engine's own designs must change nothing.
  const auto = generateLayout(b, shape.entranceBng, { restrictions: shape.restrictions, effort: QUICK });
  for (const d of auto.options ?? []) {
    if (!d.plan) continue;
    tally.taken++;
    const taken = fromPlan(shape.entranceBng, d.plan);
    const again = generateLayout(b, taken.entrance, inputsOf(taken, { restrictions: shape.restrictions }));
    if (again.metrics.totalUnits !== d.homes) {
      bad++;
      console.log(`  ${shape.id}: "${d.label}" says ${d.homes} homes but gives ${again.metrics.totalUnits} when picked up. ${again.metrics.zeroHomesReason ?? ""}`);
    }
  }
  // Dragging any part of one of them anywhere never leaves a road the engine would refuse.
  if (auto.plan && auto.metrics.totalUnits > 0) {
    const land = { boundary: b, nothingHere: (shape.restrictions ?? []).filter((z) => z.hardness === "hard" && z.bars !== "buildings").map((z) => z.polygon) };
    const roads = fromPlan(shape.entranceBng, auto.plan);
    if (!breaksARule(roads, land)) {
      for (let d = 0; d < 6; d++) {
        const road = Math.floor(rand() * (roads.sideRoads.length + 1));
        const grip: Grip = d === 5 ? { from: road, at: 0.2 + rand() * 0.6 } : { road, part: (["start", "middle", "end", "end", "middle"] as const)[d] };
        const path = handRoadPaths(roads)[road];
        let p = path[!("part" in grip) || grip.part === "start" ? 0 : path.length - 1];
        const drag = holdRoad(roads, grip, land, d % 2 === 0 ? undefined : 25);
        const count = roads.sideRoads.length + ("part" in grip ? 0 : 1);
        const way = rand() * 2 * Math.PI;
        for (let step = 0; step < 12; step++) {
          p = geo.add(p, geo.scale([Math.cos(way + step * (rand() - 0.5)), Math.sin(way + step * (rand() - 0.5))], 1 + rand() * 9));
          const t0 = performance.now();
          const { roads: now, stop } = drag(p);
          dragTimes.push(performance.now() - t0);
          if (stop) tally.stopped++;
          if (now !== roads && now.sideRoads.length !== count) bad++;
          if (step % 4 !== 3) continue;
          const out = generateLayout(b, now.entrance, inputsOf(now, { restrictions: shape.restrictions }));
          tally.dragged++;
          const why = out.metrics.zeroHomesCause === "road-breaks-rule" ? out.metrics.zeroHomesReason : problems(out, b, now, inputsOf(now, { restrictions: shape.restrictions }));
          if (why && ++bad <= 12) console.log(`  ${shape.id}: dragging ${JSON.stringify(grip)} left a bad road. ${why}`);
        }
      }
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
        // Now and then, straight at another road.
        const other = paths[Math.floor(rand() * paths.length)];
        const next =
          rand() < 0.3 && other !== paths[road]
            ? addSideRoad(r, road, rand() < 0.5 ? 1 : share, geo.add(other[0], geo.scale(geo.sub(other[other.length - 1], other[0]), rand() < 0.5 ? 1 : rand())))
            : rand() < 0.4
            ? moveHandle(r, { road, part: "middle" }, geo.add(geo.add(from, geo.scale(dir, 0.4 + rand() * 0.2)), geo.scale(across, (rand() - 0.5) * 0.7)))
            : addSideRoad(r, road, share, geo.add(geo.add(from, geo.scale(dir, share)), geo.add(geo.scale(geo.normalize(across), (rand() < 0.5 ? -1 : 1) * (12 + rand() * size * 0.6)), geo.scale(dir, (rand() - 0.5) * 0.3))));
        if (ok(next) || (tries === 3 && rand() < 0.3)) {
          r = next;
          break;
        }
      }
    }
    if (!r.bend && r.sideRoads.length === 0) continue;
    const mixes: EngineInputs[] = [{}, {}, { sizeMix: { Small: 1 } }, { sizeMix: { Medium: 1 }, bungalows: 1 }, { sizeMix: { Large: 1, XL: 1 } }, { tenure: "social" }];
    const inputs = inputsOf(r, { ...mixes[k % mixes.length], restrictions: shape.restrictions, quality: k % 6 === 0 ? "draft" : "full" });
    const t0 = performance.now();
    const out = generateLayout(b, r.entrance, inputs);
    times.push(performance.now() - t0);
    runs++;
    if (out.metrics.totalUnits > 0) {
      tally.homes++;
      if (r.bend || r.sideRoads.some((s: SideRoad) => s.bend)) tally.bends++;
      if (r.sideRoads.length > 0) tally.sides++;
      if (r.sideRoads.some((s) => s.joins)) tally.joined++;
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
    if (p && process.argv.includes("--show")) console.log(JSON.stringify({ b, r, inputs }));
    if (p && ++bad <= 12) console.log(`  ${shape.id} #${k}: ${p}`);
  }
}
times.sort((a, b) => a - b);
console.log(`      ${runs} random layouts on ${shapes.length} sites: ${tally.homes} with homes (${tally.bends} with bends, ${tally.sides} with side roads, ${tally.joined} joined up), ${tally.empty} valid but empty, ${tally.refused} refused`);
console.log(`      ${tally.taken} of the engine's own designs picked up by hand`);
dragTimes.sort((a, b) => a - b);
console.log(`      ${tally.dragged} designs checked mid-drag, ${tally.stopped} of ${dragTimes.length} moves stopped short. Time a move: median ${dragTimes[dragTimes.length >> 1].toFixed(1)}ms, 95% under ${dragTimes[Math.floor(dragTimes.length * 0.95)].toFixed(1)}ms`);
for (const [why, n] of reasons) console.log(`        ${n} × ${why}`);
console.log(`      solve time: median ${times[times.length >> 1].toFixed(1)}ms, 95% under ${times[Math.floor(times.length * 0.95)].toFixed(1)}ms, max ${times[times.length - 1].toFixed(1)}ms`);
check("every random layout passes the checker", bad === 0, `${bad} of ${runs} failed`);

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
