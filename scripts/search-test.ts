// The search as people meet it: several scouts comparing notes, on a fast
// machine and on a slow phone. It can't promise a good design, but there are
// things it must never show, whoever is waiting for it.
//
// Run with: npm run test:search

import { readFileSync } from "node:fs";
import { generateLayout } from "../src/engine";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, RoadPlan, SideRoad } from "../src/engine/types";
import { runsThrough } from "../src/engine/userRoads";
import { asSite } from "../src/lib/find/land";
import { ADDING, findDesign, onThese } from "../src/lib/search";
import { oneThread } from "./crew";
import { checkInvariants } from "./invariants";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
/** Two ways in and no way between them. Callum was shown one on 29 Dec 2026: "awful design plan two roads non connected". */
const inTwoHalves = (p: RoadPlan | null | undefined) => !!p?.secondEntrance && !runsThrough(p.sideRoads ?? []);
const broken = (o: EngineOutput, b: BNGPolygon, e: BNGPoint, inputs: EngineInputs) => checkInvariants(o, b, e, inputs).filter((c) => !c.pass).map((c) => `${c.label}: ${c.detail}`).join("; ");

async function main() {
  // --- Real sites, the first with two places a road could come in ---
  const SITES: [string, BNGPoint[]][] = [
    ["beaconing-fields-milford-haven", [[192077, 207744.6]]],
    ["nant-y-dderwen-saundersfoot", []],
    ["fern-rise-neyland", []],
  ];
  for (const [file, otherWaysIn] of SITES) {
    const site = JSON.parse(readFileSync(`test-sites/${file}.json`, "utf8"));
    const [b, e]: [BNGPolygon, BNGPoint] = [site.boundaryBng, site.entranceBng];
    const inputs: EngineInputs = { ...site.inputs, mix: undefined, scheme: "likely", ...(otherWaysIn.length > 0 && { otherWaysIn }) };
    for (const slow of [1, 8]) {
      const shown: EngineOutput[] = [];
      const found = await findDesign(oneThread(b, e, inputs, { slow, seed: slow }), null, (o) => shown.push(o));
      const name = `${file}${slow > 1 ? ", slow phone" : ""}`;
      const all = [...shown, found];
      check(`${name}: every design shown joins up`, all.every((o) => !inTwoHalves(o.plan) && (o.options ?? []).every((d) => !inTwoHalves(d.plan))));
      check(`${name}: each is better than the one before`, all.every((o, i) => i === 0 || (o.score ?? 0) >= (all[i - 1].score ?? 0) * 0.98), all.map((o) => o.score?.toFixed(1)).join(", "));
      const why = all.map((o) => broken(o, b, e, inputs)).filter(Boolean).join("; ");
      check(`${name}: and keeps every rule`, why === "", why);
      const wrong = (found.options ?? []).filter((d) => d.plan && generateLayout(b, e, onThese(inputs, d.plan)).metrics.totalUnits !== d.homes);
      check(`${name}: each choice offered really has the homes it says`, wrong.length === 0 && (found.options?.length ?? 0) > 0, wrong.map((d) => d.label).join(", "));
      console.log(`      homes shown: ${all.map((o) => o.metrics.totalUnits).join(", ")}`);
    }
  }

  // --- Land where every early favourite only just fitted, failed once it was on the grid, and nothing was left but 9 homes on the road outside ---
  {
    // Tir y Berth, Caerphilly, 2 January 2027. Its outline is in public/land.
    const [e0, n0] = [300_000, 180_000];
    const land = (JSON.parse(readFileSync("public/land/15-9.json", "utf8")) as { set: { n: string; r: number[][] }[] }).set.find((a) => a.n === "Tir y Berth")!;
    let [x, y] = [0, 0];
    const outline = Array.from({ length: land.r[0].length / 2 }, (_, i): BNGPoint => [e0 + (x += land.r[0][2 * i]) / 10, n0 + (y += land.r[0][2 * i + 1]) / 10]);
    const b = asSite(outline)!;
    const e: BNGPoint = [314889, 197135];
    const inputs: EngineInputs = { scheme: "likely", localAuthority: "W06000018", roadsOutside: [], otherWaysIn: [[315024, 196860], [315021, 197034], [315015, 196947], [315030, 197083]] };
    const found = await findDesign(oneThread(b, e, inputs, { slow: 6, scouts: 2 }), null, () => {});
    check("Tir y Berth, slow phone: a field of 5 ha gets a proper design", found.metrics.totalUnits > 90, `${found.metrics.totalUnits} homes`);
    const why = broken(found, b, e, inputs);
    check("Tir y Berth, slow phone: and keeps every rule", why === "", why);
  }

  // --- Roads somebody has set, finished for them ---
  const at = (x: number, y: number): BNGPoint => [200000 + x, 200000 + y];
  const field: BNGPolygon = [at(0, 0), at(160, 0), at(160, 150), at(0, 150)];
  const way: BNGPoint = at(80, 0);
  const from = (x: number, y: number): SideRoad => ({ from: -1, at: 0, end: at(x, y) });
  const cases: [string, RoadPlan][] = [
    ["one short road", { roadEnd: at(80, 40) }],
    ["a bent road with a side road", { roadEnd: at(100, 90), roadBend: at(78, 50), sideRoads: [{ from: 0, at: 0.5, end: at(20, 45) }] }],
    ["two roads that don't meet", { roadEnd: at(80, 60), secondEntrance: at(150, 0), sideRoads: [from(150, 60)] }],
  ];
  for (const [name, keep] of cases) {
    const mine = generateLayout(field, way, keep);
    const found = await findDesign(oneThread(field, way, { keep }), inTwoHalves(keep) ? null : keep, () => {}, ADDING);
    const plan = found.plan!;
    const was = keep.sideRoads ?? [];
    const kept = plan && JSON.stringify([plan.roadEnd, plan.roadBend ?? null, plan.secondEntrance ?? null, (plan.sideRoads ?? []).slice(0, was.length)]) === JSON.stringify([keep.roadEnd, keep.roadBend ?? null, keep.secondEntrance ?? null, was]);
    check(`${name}: every road stays exactly where it was put`, kept, JSON.stringify(plan));
    check(`${name}: more homes, or joined up`, found.metrics.totalUnits > mine.metrics.totalUnits || inTwoHalves(keep), `${mine.metrics.totalUnits} to ${found.metrics.totalUnits}`);
    check(`${name}: not left in two halves`, !!plan && !inTwoHalves(plan));
    const why = broken(found, field, way, plan);
    check(`${name}: and keeps every rule`, why === "", why);
    console.log(`      homes: ${mine.metrics.totalUnits} to ${found.metrics.totalUnits}`);
  }

  // --- A set number of homes, such as what a council has set land aside for ---
  for (const [file, wanted] of [["pond-bridge-johnston", 60], ["nant-y-dderwen-saundersfoot", 20], ["slade-lane-haverfordwest", 8], ["fern-rise-neyland", 500]] as const) {
    const site = JSON.parse(readFileSync(`test-sites/${file}.json`, "utf8"));
    const [b, e]: [BNGPolygon, BNGPoint] = [site.boundaryBng, site.entranceBng];
    const inputs: EngineInputs = { ...site.inputs, mix: undefined, scheme: "likely" };
    const most = await findDesign(oneThread(b, e, inputs, { slow: 4 }), null, () => {});
    const aim = { homes: wanted };
    const found = await findDesign(oneThread(b, e, { ...inputs, aim }, { slow: 4 }), null, () => {});
    const got = found.metrics.totalUnits;
    const name = `${file}, ${wanted} wanted`;
    if (wanted < most.metrics.totalUnits) {
      check(`${name}: that many and no more`, got === wanted, `${got}`);
      check(`${name}: with less road than the most that fits`, (found.options![0].roadM || 0) < most.options![0].roadM, `${found.options![0].roadM.toFixed(0)}m, ${most.options![0].roadM.toFixed(0)}m`);
    } else check(`${name}: as many as fit`, got >= most.metrics.totalUnits * 0.9, `${got} of ${most.metrics.totalUnits}`);
    const why = broken(found, b, e, { ...inputs, aim });
    check(`${name}: and keeps every rule`, why === "", why);
    if (found.plan && found.spare) {
      // Once it's somebody's own: a nudge doesn't add homes, and the same roads still give the same design.
      const mine = { ...inputs, aim: { homes: wanted, spare: found.spare } };
      const same = generateLayout(b, e, onThese(mine, found.plan)).metrics.totalUnits;
      check(`${name}: picked up, it's still ${wanted}`, same === wanted, `${same}`);
      const free = generateLayout(b, e, onThese(inputs, found.plan)).metrics.totalUnits;
      check(`${name}: with the number let go, the spare plots come back`, free === wanted + found.spare, `${free}, ${found.spare} spare`);
    }
    console.log(`      homes: ${got} of ${most.metrics.totalUnits} that fit, ${found.spare ?? 0} spare`);
  }

  console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
  process.exit(failed === 0 ? 0 : 1);
}
void main();
