// The money, checked against sums worked out here from the council report's
// own figures (Pembrokeshire Financial Viability Report, July 2024).

import { finalize } from "../src/engine/appraisal";
import { resolveJurisdiction } from "../src/rules/jurisdictions";
import type { EngineInputs, HouseTypeId, PlacedPlot } from "../src/engine/types";

let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : ` — ${detail}`}`);
};
const near = (a: number, b: number) => Math.abs(a - b) < 1;

/** A scheme of 100m² homes, so every sum can be done by hand. */
function money(homes: Partial<Record<HouseTypeId, number>>, siteHa: number, inputs: EngineInputs = {}) {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as PlacedPlot["plotBng"];
  const plots = Object.entries(homes).flatMap(([houseType, n]) =>
    Array.from({ length: n! }, (_, i) => ({ id: `${houseType}-${i}`, houseType: houseType as HouseTypeId, plotBng: square, footprintBng: square, gardenBng: square, giaM2: 100, blockId: "b", blockPosition: 0, blockSize: 1 }))
  );
  return finalize({ plots, roads: [], parkingSpacesBng: [] }, [], siteHa * 10000, inputs, resolveJurisdiction("pembrokeshire"), "roads").metrics;
}

// Band 2 sells at £2,600/m² (§5.9). Bungalows fetch about 20% more per m² (§5.7).
// 12 homes: over the 10-home small-site premium. No affordable homes on site at this size in band 2.
const houses = money({ "3-bed-semi": 12 }, 0.5);
const mixed = money({ "3-bed-semi": 6, "3-bed-bungalow": 6 }, 0.5);
const bungalows = money({ "3-bed-bungalow": 12 }, 0.5);
check("houses sell at the band price", houses.affordableUnits === 0 && near(houses.gdv, 12 * 100 * 2600), String(houses.gdv));
check("every bungalow gets the bungalow price", near(bungalows.gdv, 12 * 100 * 2600 * 1.2), String(bungalows.gdv));
check("...including in a mixed scheme", near(mixed.gdv, 6 * 100 * 2600 + 6 * 100 * 2600 * 1.2), String(mixed.gdv));

// A landowner in band 2 needs £200,000 per net acre to sell (§5.39); 85% of a 10-19 home site is net (Appendix D).
const needed = 0.5 * 0.85 * 2.47105 * 200000;
check("what the land has to be worth", houses.landValueNeeded !== null && Math.abs(houses.landValueNeeded - needed) < 50, `${houses.landValueNeeded}, not ${needed}`);
check("viable means profit is met and the landowner would still sell", houses.viable === houses.residualLandValue >= needed);
check("a scheme with no money in it isn't viable", money({ "3-bed-semi": 12 }, 0.5, { gdvPerSqm: 1500 }).viable === false);
check("a scheme with plenty is", money({ "3-bed-semi": 12 }, 0.5, { gdvPerSqm: 4000 }).viable === true);
check("no homes, no verdict", money({}, 0.5).viable === null);

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
