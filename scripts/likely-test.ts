// Is the likely scheme a better guide to what gets approved than what we
// had? Each site is designed with the mix from the OTHER approved schemes,
// never its own, and compared with what was really approved there.
//
// Rules, fixed before the first run (23 Dec 2026):
// - Land exactly as each test site already has it. Default inputs otherwise.
// - Compared with two things: today's default ("most"), and a flat
//   yardstick, the average density of the other approved schemes.
// - It earns its place only if its average miss is smaller than both.
// - No setting is changed because of what comes out.
// These sites have all been looked at before, so this is not a blind test.
//
// Run with: npx tsx scripts/likely-test.ts

import { readFileSync } from "node:fs";
import { generateLayout } from "../src/engine";
import * as geo from "../src/engine/geometry";
import type { EngineInputs } from "../src/engine/types";
import { approvedNearby } from "../src/rules/jurisdictions/approvedSchemes";
import { FULL } from "./effort";
import { checkInvariants } from "./invariants";

const SITES = ["pond-bridge-johnston", "slade-lane-haverfordwest", "beaconing-fields-milford-haven", "nant-y-dderwen-saundersfoot", "gibbas-way-pembroke", "sageston-hays-lane", "fern-rise-neyland"];

const miss: Record<string, number[]> = { likely: [], most: [], yardstick: [] };
let broken = 0;
for (const id of SITES) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  const run = (scheme: EngineInputs["scheme"]) => {
    const inputs: EngineInputs = { ...site.inputs, mix: undefined, scheme, ignoreApproved: id, effort: FULL };
    const out = generateLayout(site.boundaryBng, site.entranceBng, inputs);
    broken += checkInvariants(out, site.boundaryBng, site.entranceBng, inputs).filter((r) => !r.pass).length;
    return out.metrics;
  };
  const others = approvedNearby("pembrokeshire", id)!;
  const density = others.schemes.reduce((s, x) => s + Object.values(x.mix).reduce((a, b) => a + b, 0), 0) / others.schemes.reduce((s, x) => s + x.siteHa, 0);
  const likely = run("likely");
  const got = { likely: likely.totalUnits, most: run("most").totalUnits, yardstick: Math.round((density * geo.area(site.boundaryBng)) / 10000) };
  const real: number = site.expectedUnits;
  const cells = Object.entries(got).map(([k, n]) => {
    const pct = (100 * (n - real)) / real;
    miss[k].push(Math.abs(pct));
    return `${k} ${n} (${pct > 0 ? "+" : ""}${pct.toFixed(0)}%)`;
  });
  console.log(`${id.padEnd(32)} real ${String(real).padStart(3)} | ${cells.join(" | ")} | viable: ${likely.viable}`);
}
const average = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
console.log(`average miss: ${Object.entries(miss).map(([k, a]) => `${k} ${average(a).toFixed(0)}%`).join(", ")}; checker failures ${broken}`);
if (broken > 0) process.exit(1);
