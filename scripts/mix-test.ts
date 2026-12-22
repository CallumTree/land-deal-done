// The engine must never swap in a house type the user didn't choose, and
// must say so in plain English when the chosen mix doesn't fit.
//
// Run with: npm run test:mix

import { readFileSync } from "node:fs";
import { generateLayout, SIZE_TIERS, SIZE_TIER_DEFINITIONS, type EngineInputs, type SizeTier } from "../src/engine";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import { generateShapes } from "./fuzz-shapes";
import { checkInvariants } from "./invariants";

let failed = 0;
function check(name: string, ok: boolean, detail: string) {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

const fern = JSON.parse(readFileSync("test-sites/fern-rise-neyland.json", "utf8")) as { boundaryBng: BNGPolygon; entranceBng: BNGPoint };
const rect = (w: number, d: number): BNGPolygon => [[200000, 200000], [200000 + w, 200000], [200000 + w, 200000 + d], [200000, 200000 + d]];

{
  const out = generateLayout(fern.boundaryBng, fern.entranceBng, { mix: { "3-bed-bungalow": 1 } });
  const n = out.metrics.totalUnits;
  check("bungalows only places only bungalows", n > 0 && out.metrics.mix["3-bed-bungalow"] === n, JSON.stringify(out.metrics.mix));
  check("...and says how many fit", out.metrics.mixNote?.startsWith(`Only ${n} of your bungalows fit.`) === true, String(out.metrics.mixNote));
}
{
  // Deep enough for a 2-bed plot, not for a 5-bed one.
  const out = generateLayout(rect(62, 25), [200031, 200000], { sizeMix: { XL: 1 } });
  check("a mix that can't fit at all gives zero homes and a mix reason", out.metrics.totalUnits === 0 && out.metrics.zeroHomesCause === "mix-does-not-fit", `${out.metrics.totalUnits} ${out.metrics.zeroHomesReason}`);
  console.log(`        "${out.metrics.zeroHomesReason}"`);
}
{
  const out = generateLayout(rect(80, 160), [200040, 200000], { sizeMix: { Small: 1, Medium: 1 } });
  check("a mix that fits gives no note", out.metrics.totalUnits > 0 && out.metrics.mixNote === null, String(out.metrics.mixNote));
}

// Random hand-picked mixes on random shapes, through the independent checker.
const shapes = generateShapes(42, 300, true);
let bad = 0;
let notes = 0;
shapes.forEach((shape, i) => {
  const picked = SIZE_TIERS.filter((_, t) => ((i % 15) + 1) & (1 << t));
  const sizeMix = Object.fromEntries(picked.map((t) => [t, 1])) as Partial<Record<SizeTier, number>>;
  const inputs: EngineInputs = { sizeMix, includeBungalows: i % 2 === 1, restrictions: shape.restrictions };
  const out = generateLayout(shape.boundaryBng, shape.entranceBng, inputs);
  if (out.metrics.mixNote) notes++;
  const fails = checkInvariants(out, shape.boundaryBng, shape.entranceBng, inputs).filter((r) => !r.pass);
  const beds = picked.map((t) => SIZE_TIER_DEFINITIONS[t].bedrooms);
  if (out.layout.plots.some((p) => !beds.includes(Number(p.houseType[0])))) fails.push({ id: "beds", label: "bedroom count not chosen", pass: false, detail: "" });
  if (fails.length > 0) {
    bad++;
    console.log(`  ${shape.id} ${picked.join("+")}: ${fails.map((f) => `${f.label} ${f.detail}`).join("; ")}`);
  }
});
check(`300 random mixes on random shapes pass the checker (${notes} carried a note)`, bad === 0, `${bad} failed`);

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
