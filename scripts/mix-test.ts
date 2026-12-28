// The engine must never swap in a house type the user didn't choose, and
// must say so in plain English when the chosen mix doesn't fit.
//
// Run with: npm run test:mix

import { generateLayout, SIZE_TIERS, SIZE_TIER_DEFINITIONS, type EngineInputs, type SizeTier } from "../src/engine";
import type { BNGPolygon, HouseTypeId } from "../src/engine/types";
import { readFileSync } from "node:fs";
import { QUICK } from "./effort";
import { generateShapes } from "./fuzz-shapes";
import { checkInvariants } from "./invariants";

let failed = 0;
function check(name: string, ok: boolean, detail: string) {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

const rect = (w: number, d: number): BNGPolygon => [[200000, 200000], [200000 + w, 200000], [200000 + w, 200000 + d], [200000, 200000 + d]];

{
  const out = generateLayout(rect(41, 27.5), [200020.5, 200000], { mix: { "3-bed-bungalow": 1 }, effort: QUICK });
  const n = out.metrics.totalUnits;
  check("bungalows only places only bungalows", n > 0 && out.metrics.mix["3-bed-bungalow"] === n, JSON.stringify(out.metrics.mix));
  check("...and says how many fit", out.metrics.mixNote?.startsWith(`Only ${n} of your bungalows fit.`) === true, String(out.metrics.mixNote));
}
{
  // Deep enough for a 2-bed plot, not for a 5-bed one, and too narrow for a road.
  const out = generateLayout(rect(14, 27.5), [200007, 200000], { sizeMix: { XL: 1 }, effort: QUICK });
  check("a mix that can't fit at all gives zero homes and a mix reason", out.metrics.totalUnits === 0 && out.metrics.zeroHomesCause === "mix-does-not-fit", `${out.metrics.totalUnits} ${out.metrics.zeroHomesReason}`);
  console.log(`        "${out.metrics.zeroHomesReason}"`);
}
{
  const out = generateLayout(rect(80, 160), [200040, 200000], { sizeMix: { Small: 1, Medium: 1 }, effort: QUICK });
  check("a mix that fits gives no note", out.metrics.totalUnits > 0 && out.metrics.mixNote === null, String(out.metrics.mixNote));
}

// The likely scheme: the mix built nearby where we hold it, and never passed off as that where there aren't.
{
  const run = (inputs: EngineInputs) => generateLayout(rect(120, 160), [200060, 200000], { effort: QUICK, ...inputs }).metrics;
  const likely = run({ scheme: "likely" });
  check("likely builds what has been built nearby, bungalows and all", likely.mixFrom === "nearby" && likely.mix["3-bed-bungalow"] > 0, `${likely.mixFrom} ${JSON.stringify(likely.mix)}`);
  check("nothing changes unless likely is asked for", run({}).mixFrom === "council" && run({}).mix["3-bed-bungalow"] === 0, run({}).mixFrom);
  check("a hand-picked mix beats likely", run({ scheme: "likely", mix: { "3-bed-semi": 1 } }).mixFrom === "picked", "");
  check("no evidence held for a council: says so", run({ scheme: "likely", localAuthority: "leeds" }).mixFrom === "none", "");
  check("social housing never gets the market evidence", run({ scheme: "likely", tenure: "social" }).mixFrom === "council", "");
}

// What was asked for is what gets built: no type may run past its share by
// more than one short terrace. (Beaconing Fields, asked for 4 two-bed
// terraces in 81 homes, used to come back with 16.) A row of six started one
// home short of its share can still run it over by one, and any search can end
// on a design that has one. So it's judged on the middle one of three searches.
const OVER = 3;
const ENOUGH = { tries: 600, timeBudgetMs: Infinity };
const overshoot = (got: Partial<Record<string, number>>, asked: Record<string, number>): string[] => {
  const homes = Object.values(got).reduce<number>((a, b) => a + (b ?? 0), 0);
  const weight = Object.values(asked).reduce((a, b) => a + b, 0);
  return Object.entries(asked).filter(([k, w]) => (got[k] ?? 0) > Math.ceil((w / weight) * homes) + OVER).map(([k, w]) => `${got[k]} ${k}, asked for ${((w / weight) * homes).toFixed(1)}`);
};
for (const [id, mix] of [
  ["beaconing-fields-milford-haven", { "3-bed-bungalow": 39, "4-bed-detached": 10, "3-bed-semi": 24, "3-bed-terrace": 4, "2-bed-terrace": 4 }],
  ["slade-lane-haverfordwest", { "2-bed-semi": 1, "3-bed-detached": 3, "4-bed-detached": 1 }],
  ["pond-bridge-johnston", { "3-bed-bungalow": 1, "3-bed-semi": 1 }],
] as [string, Partial<Record<HouseTypeId, number>>][]) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  const runs = [0, 1, 2].map((seed) => generateLayout(site.boundaryBng, site.entranceBng, { ...site.inputs, mix, effort: { ...ENOUGH, seed } }).metrics);
  const over = runs.map((m) => overshoot(m.mix, mix as Record<string, number>)).filter((o) => o.length > 0);
  check(`${id} keeps to a hand-picked mix (${runs.map((m) => m.totalUnits).join(", ")} homes)`, runs.every((m) => m.totalUnits > 0) && over.length <= 1, over.map((o) => o.join("; ")).join(" | "));
}
{
  // Sizes count as sizes: how a 2-bed is attached is the engine's choice.
  const site = JSON.parse(readFileSync("test-sites/beaconing-fields-milford-haven.json", "utf8"));
  const sizeMix = { Small: 1, Medium: 2, Large: 2 };
  const out = generateLayout(site.boundaryBng, site.entranceBng, { ...site.inputs, sizeMix, effort: ENOUGH });
  const got = Object.fromEntries(SIZE_TIERS.map((t) => [t, out.layout.plots.filter((p) => Number(p.houseType[0]) === SIZE_TIER_DEFINITIONS[t].bedrooms).length]));
  const over = overshoot(got, sizeMix);
  check(`sizes are kept to as well (${JSON.stringify(got)})`, over.length === 0, over.join("; "));
}

// Garages: only when asked for, and only on homes that stand alone. (The checker measures them.)
{
  const site = JSON.parse(readFileSync("test-sites/beaconing-fields-milford-haven.json", "utf8"));
  const base = { ...site.inputs, mix: { "3-bed-bungalow": 5, "4-bed-detached": 2, "3-bed-semi": 3 }, effort: QUICK };
  const without = generateLayout(site.boundaryBng, site.entranceBng, base);
  const inputs = { ...base, garages: true };
  const out = generateLayout(site.boundaryBng, site.entranceBng, inputs);
  const alone = out.layout.plots.filter((p) => p.blockSize === 1 && p.houseType !== "3-bed-semi");
  const bad = checkInvariants(out, site.boundaryBng, site.entranceBng, inputs).filter((r) => !r.pass);
  check("no garages unless asked for", without.layout.plots.every((p) => !p.garageBng), "");
  check(`every detached home and bungalow gets one (${alone.length} of ${out.metrics.totalUnits})`, alone.length > 0 && alone.every((p) => p.garageBng) && out.layout.plots.filter((p) => p.garageBng).length === alone.length, "");
  check("layouts with garages pass the checker", bad.length === 0, bad.map((r) => `${r.label}: ${r.detail}`).join("; "));
}

// Random hand-picked mixes on random shapes, through the independent checker.
const shapes = generateShapes(42, 300, true);
let bad = 0;
let notes = 0;
shapes.forEach((shape, i) => {
  const picked = SIZE_TIERS.filter((_, t) => ((i % 15) + 1) & (1 << t));
  const sizeMix = Object.fromEntries(picked.map((t) => [t, 1])) as Partial<Record<SizeTier, number>>;
  const inputs: EngineInputs = { effort: QUICK, sizeMix, bungalows: i % 2, garages: i % 4 >= 2, restrictions: shape.restrictions };
  // Every third site can also be entered from the middle of its longest side.
  if (i % 3 === 0) {
    const b = shape.boundaryBng;
    const longest = b.map((p, k) => [p, b[(k + 1) % b.length]]).reduce((m, e) => (Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]) > Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1]) ? e : m));
    inputs.secondEntrance = [(longest[0][0] + longest[1][0]) / 2, (longest[0][1] + longest[1][1]) / 2];
  }
  const out = generateLayout(shape.boundaryBng, shape.entranceBng, inputs);
  if (out.metrics.mixNote) notes++;
  const fails = checkInvariants(out, shape.boundaryBng, shape.entranceBng, inputs).filter((r) => !r.pass);
  const beds = picked.map((t) => SIZE_TIER_DEFINITIONS[t].bedrooms);
  if (out.layout.plots.some((p) => (p.houseType === "3-bed-bungalow" ? !inputs.bungalows : !beds.includes(Number(p.houseType[0]))))) fails.push({ id: "beds", label: "a home nobody chose", pass: false, detail: "" });
  if (fails.length > 0) {
    bad++;
    console.log(`  ${shape.id} ${picked.join("+")}: ${fails.map((f) => `${f.label} ${f.detail}`).join("; ")}`);
  }
});
check(`300 random mixes on random shapes pass the checker (${notes} carried a note)`, bad === 0, `${bad} failed`);

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
