// The layout on its own: each real scheme's own land and own mix of homes,
// so the only thing being compared is how well the land is laid out.
// The front page quotes these (src/app/page.tsx): run it again and update
// them after any change to the engine.
//
//   npx tsx scripts/own-mix.ts
//
// Homes are drawn at their real sizes where we know them (Slade Lane) and
// at the county's middle sizes otherwise. Beaconing Fields and Fern Rise
// have garages, as built. Flats are left out: the engine doesn't draw them.

import { readFileSync } from "node:fs";
import { generateLayout } from "../src/engine";
import type { EngineInputs } from "../src/engine/types";
import { APPROVED_SCHEMES } from "./approved-schemes";
import { FULL } from "./effort";
import { checkInvariants } from "./invariants";

const GARAGES = ["beaconing-fields-milford-haven", "fern-rise-neyland"];
let broken = 0;
for (const own of APPROVED_SCHEMES) {
  const site = JSON.parse(readFileSync(`test-sites/${own.id}.json`, "utf8"));
  const real = Object.values(own.mix).reduce((a, b) => a + b, 0);
  const run = (extra: EngineInputs) => {
    const inputs: EngineInputs = { ...site.inputs, mix: own.mix, ndssMinGiaM2: own.giaM2, garages: GARAGES.includes(own.id), ...extra, effort: FULL };
    const out = generateLayout(site.boundaryBng, site.entranceBng, inputs);
    broken += checkInvariants(out, site.boundaryBng, site.entranceBng, inputs).filter((r) => !r.pass).length;
    return out;
  };
  const [with_, without] = [run({}), run({ faceExistingRoad: false })];
  const pct = (n: number) => `${n} (${n >= real ? "+" : ""}${Math.round((100 * (n - real)) / real)}%)`;
  const most = with_.options?.find((o) => o.label === "Most homes");
  console.log(`${own.name.padEnd(34)} real ${String(real).padStart(3)} | Arnor ${pct(with_.metrics.totalUnits)}${most ? `, most homes ${most.homes}` : ""} | none facing the road outside ${pct(without.metrics.totalUnits)}`);
}
console.log(`checker failures ${broken}`);
process.exit(broken === 0 ? 0 : 1);
