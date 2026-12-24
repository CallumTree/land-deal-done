// The money, checked against sums worked out here from the council report's
// own figures (Pembrokeshire Financial Viability Report, July 2024).

import { finalize, reprice } from "../src/engine/appraisal";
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

// Every line shown to the user has to add up to the land value.
const offAll = houses.costLines.reduce((sum, l) => sum + l.amount, 0);
check("sales value less every cost line is the land value", near(houses.gdv - offAll, houses.residualLandValue), `${houses.gdv - offAll}, not ${houses.residualLandValue}`);
const own = money({ "3-bed-semi": 12 }, 0.5, { affordablePercent: 25, profitPercent: 10, buildCostPerSqm: 2000 });
check("the user's own assumptions are the ones used", own.affordableUnits === 3 && near(own.developerProfit, own.gdv * 0.1) && near(own.buildCost, 1200 * 2000));
check("...and are reported back", own.assumptions.affordablePercent === 25 && own.assumptions.profitPercent === 10 && own.assumptions.salesPerSqm === 2600);

// Roads are measured off the layout: the council's figure for everything outside the house is split
// at the usual 6.8m of road a home, so twice the road costs more and none costs less.
const withRoad = (metres: number, circles: number, inputs: EngineInputs = {}) => {
  const plot = [[0, 0], [10, 0], [10, 10], [0, 10]] as PlacedPlot["plotBng"];
  const homes = Array.from({ length: 12 }, (_, i): PlacedPlot => ({ id: String(i), houseType: "3-bed-semi", plotBng: plot, footprintBng: plot, gardenBng: plot, giaM2: 100, blockId: "b", blockPosition: 0, blockSize: 1 }));
  const roads = metres > 0 ? [{ id: "road-1", centerlineBng: [[0, 0], [metres, 0]] as [number, number][], widthM: 5.5, pavementWidthM: 2 }] : [];
  return finalize({ plots: homes, roads, parkingSpacesBng: [], turningHeadsBng: Array.from({ length: circles }, () => plot) }, [], 5000, inputs, resolveJurisdiction("pembrokeshire"), "roads").metrics;
};
const line = (m: ReturnType<typeof money>, id: string) => m.costLines.find((l) => l.id === id)?.amount ?? 0;
check("a road is charged by the metre", near(line(withRoad(100, 0, { roadCostPerM: 1000 }), "roads"), 100_000), String(line(withRoad(100, 0, { roadCostPerM: 1000 }), "roads")));
check("a turning circle costs extra", line(withRoad(100, 1), "roads") > line(withRoad(100, 0), "roads"));
check("no road, no road cost", line(withRoad(0, 0), "roads") === 0);
check("more road leaves less for the land", withRoad(200, 0).residualLandValue < withRoad(100, 0).residualLandValue);
const usual = withRoad(12 * 6.8, 0);
check("a usual amount of road costs what the council's report says: £18,000 a home", Math.abs(line(usual, "roads") + line(usual, "externals") - 12 * 18000) < 50, String(line(usual, "roads") + line(usual, "externals")));

const small = money({ "3-bed-semi": 8 }, 0.4);
const smallOwnPrice = money({ "3-bed-semi": 8 }, 0.4, { gdvPerSqm: 2600 });
check("small sites get the council's 10% premium", near(small.gdv, 800 * 2600 * 1.1), String(small.gdv));
check("...but never on top of the user's own price", near(smallOwnPrice.gdv, 800 * 2600), String(smallOwnPrice.gdv));

// Changing a price reprices the layout on screen rather than designing it again.
const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as PlacedPlot["plotBng"];
const plots = Array.from({ length: 12 }, (_, i): PlacedPlot => ({ id: String(i), houseType: "3-bed-semi", plotBng: square, footprintBng: square, gardenBng: square, giaM2: 100, blockId: "b", blockPosition: 0, blockSize: 1 }));
const drawn = finalize({ plots, roads: [], parkingSpacesBng: [] }, [], 5000, {}, resolveJurisdiction("pembrokeshire"), "roads");
check("repricing gives the same answer as designing with those prices", JSON.stringify(reprice(drawn, 5000, { localAuthority: "pembrokeshire", gdvPerSqm: 3000, profitPercent: 15 })) === JSON.stringify({ ...money({ "3-bed-semi": 12 }, 0.5, { gdvPerSqm: 3000, profitPercent: 15 }), mixNote: drawn.metrics.mixNote, mixFrom: drawn.metrics.mixFrom }));

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
