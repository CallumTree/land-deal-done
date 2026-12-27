// The money, checked against sums worked out here from the council report's
// own figures (Pembrokeshire Financial Viability Report, July 2024), brought up
// to date by the Office for National Statistics' prices and cost index.

import { finalize, reprice } from "../src/engine/appraisal";
import { resolveJurisdiction } from "../src/rules/jurisdictions";
import type { EngineInputs, HouseTypeId, PlacedPlot } from "../src/engine/types";
import { landRange } from "../src/lib/landRange";
import { CREDITS } from "../src/lib/siteChecks/what";
import { MISS_PEMBROKESHIRE } from "../src/rules/wherePrices";
import { moneyInputs, pricesAt } from "../src/lib/siteEngineInputs";
import { DEFAULT_MONEY } from "../src/lib/siteState";
import { viabilityOf } from "../src/lib/viability";
import { costGroups, RATES, toThousands } from "../src/workspace/costs";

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
  return finalize({ plots, roads: [], parkingSpacesBng: [] }, [], siteHa * 10000, inputs, resolveJurisdiction(inputs.localAuthority), "roads").metrics;
}

// Band 2 sold at £2,600/m² in 2024 (§5.9), and new homes in Wales have gone up 3.1% since: £2,680. Bungalows fetch about 20% more per m² (§5.7).
// 12 homes: over the 10-home small-site premium. No affordable homes on site at this size in band 2.
// The council's price is for a usual home, 88m². One of 100m² sells for a little less per m²: (100/88)^-0.216.
const sized = (m2: number, pricedAt: number) => Math.exp(-0.216 * Math.log(m2 / pricedAt));
const each = 100 * 2680 * sized(100, 88);
const houses = money({ "3-bed-semi": 12 }, 0.5);
const mixed = money({ "3-bed-semi": 6, "3-bed-bungalow": 6 }, 0.5);
const bungalows = money({ "3-bed-bungalow": 12 }, 0.5);
check("houses sell at the band price", houses.affordableUnits === 0 && near(houses.gdv, 12 * each), String(houses.gdv));
check("every bungalow gets the bungalow price", near(bungalows.gdv, 12 * each * 1.2), String(bungalows.gdv));
check("...including in a mixed scheme", near(mixed.gdv, 6 * each + 6 * each * 1.2), String(mixed.gdv));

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
check("every line is its quantity times its rate", houses.costLines.every((l) => near(l.amount, (l.quantity * l.rate) / (l.per === "%" ? 100 : 1))));
const groups = costGroups(houses);
check("the few titles on the Costs tab hold every line, once", groups.flatMap((g) => g.lines).length === houses.costLines.length && near(groups.reduce((t, g) => t + g.amount, 0), offAll));
const rounded = toThousands([houses.gdv, ...groups.map((g) => -g.amount)]);
check("...and still add up once rounded, each within £1,000", rounded.reduce((t, v) => t + v, 0) === Math.round(houses.residualLandValue / 1000) * 1000 && rounded.every((v, i) => v % 1000 === 0 && Math.abs(v - [houses.gdv, ...groups.map((g) => -g.amount)][i]) < 1000), rounded.join());
check("every line's rate can be the user's own", houses.costLines.every((l) => {
  const { key, max } = RATES[l.id];
  const theirs = money({ "3-bed-semi": 12 }, 0.5, moneyInputs({ money: { ...DEFAULT_MONEY, [key]: max } }, pricesAt({ council: "Pembrokeshire", code: "W06000009", parish: null, ward: null, country: "", nationalPark: null, sector: null })));
  return theirs.assumptions[key] === max && theirs.costLines.find((x) => x.id === l.id)!.rate === max;
}));
const own = money({ "3-bed-semi": 12 }, 0.5, { affordablePercent: 25, profitPercent: 10, buildCostPerSqm: 2000 });
check("the user's own assumptions are the ones used", own.affordableUnits === 3 && near(own.developerProfit, own.gdv * 0.1) && near(own.buildCost, 1200 * 2000));
check("...and are reported back", own.assumptions.affordablePercent === 25 && own.assumptions.profitPercent === 10 && own.assumptions.salesPerSqm === Math.round(each / 100));
// 10 to 19 homes built at £1,430/m² in May 2024 (Appendix D); building new homes costs 7.5% more now (151.4 to 162.7).
check("building costs are today's, not 2024's", houses.assumptions.buildPerSqm === 1540, String(houses.assumptions.buildPerSqm));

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
const outside = (line(usual, "roads") + line(usual, "externals")) / 12;
// £18,000 in 2024. Roads have gone up 6.7% since and the rest 7.5%.
check("a usual amount of road costs what the council's report says, at today's prices", outside > 18000 * 1.067 && outside < 18000 * 1.076, String(outside));

// Where a site is decides what homes there sell for.
const at = (council: string, code: string, parish: string | null, ward: string | null = null, sector: string | null = null, nationalPark: string | null = null) => pricesAt({ council, code, parish, ward, country: "", nationalPark, sector });
const pembs = (parish: string | null, ward?: string) => at("Pembrokeshire", "W06000009", parish, ward).band;
check("Johnston is in the council's lowest price area", pembs("Johnston") === 1);
check("Milford Haven too, but Steynton is one up", pembs("Milford Haven", "Milford: Central") === 1 && pembs("Milford Haven", "Milford: North") === 2);
check("Neyland, Haverfordwest and Narberth", pembs("Neyland") === 2 && pembs("Haverfordwest") === 3 && pembs("Narberth") === 4);
check("a place the council doesn't list starts from the lower middle", pembs("Nowhere") === 2 && pembs(null) === 2);

// Leeds, year to March 2026: 100 new detached homes at a middle price of £434,998, so nothing older is needed.
const leeds = at("Leeds", "E08000035", null).sold!;
check("Leeds: a 4-bed detached sells for what they sell for", leeds.price.detached === 435000 && leeds.regional.length === 0);
const there = (homes: Partial<Record<HouseTypeId, number>>, own = {}) => money(homes, 0.5, moneyInputs({ money: { ...DEFAULT_MONEY, affordablePercent: 0, ...own } }, at("Leeds", "E08000035", null)));
check("...per m² of floor, by kind of home", near(there({ "4-bed-detached": 12 }).gdv, ((1200 * 435000) / 115) * sized(100, 115)) && near(there({ "3-bed-semi": 12 }).gdv, 1200 * leeds.perM2.semi * sized(100, 84)));
check("...with no premium for bungalows or small sites on top", near(there({ "3-bed-bungalow": 5 }).gdv, 500 * leeds.perM2.detached * sized(100, 115)));
check("...unless the user gives a price", near(there({ "4-bed-detached": 12 }, { salesPerSqm: 3000 }).gdv, 1200 * 3000));
check("Pembrokeshire sold 12 new detached homes last year, so older sales count too", at("X", "W06000009", null).sold!.price.detached === 330000, String(at("X", "W06000009", null).sold!.price.detached));
check("too few sales in the council: the region's price, and it says so", at("Barnet", "E09000003", null).sold!.regional.join() === "detached");
check("nothing for Scotland", at("Highland", "S12000017", null).sold === null);

// Where in the council, from what's sold in the postcode sector. St Davids is dear, and in the national park, which the council's price areas leave out.
const stDavids = at("Pembrokeshire", "W06000009", "St. David's and the Cathedral Close", null, "SA62 6", "Pembrokeshire Coast National Park");
check("the park coast sells for more than the council's nearest area", stDavids.here > 1.2 && stDavids.miss.up > 0.3, String(stDavids.here));
check("inland, the council's own areas already say where it is", at("Pembrokeshire", "W06000009", "Narberth", null, "SA67 7").here === 1);
const dear = at("Leeds", "E08000035", null, null, "LS29 9");
check("a dear part of Leeds beats its middle price, and a sector we don't know doesn't", dear.here > 1.02 && at("Leeds", "E08000035", null, null, "ZZ1 1").here === 1, String(dear.here));
const inDear = money({ "4-bed-detached": 12 }, 0.5, moneyInputs({ money: { ...DEFAULT_MONEY, affordablePercent: 0 } }, dear));
check("...and the homes sell for that much more", near(inDear.gdv, there({ "4-bed-detached": 12 }).gdv * dear.here));
check("credits are allowed for until the user says otherwise", moneyInputs({ money: DEFAULT_MONEY }, dear, 4750).extraPerHome === 4750 && moneyInputs({ money: { ...DEFAULT_MONEY, extraPerHome: 0 } }, dear, 4750).extraPerHome === 0);

// The range: every figure at its worst and best, and never the wrong way round.
const priced: EngineInputs = { localAuthority: "pembrokeshire", groundworks: { wallM2: 300, cutM3: 900, fillM3: 500 }, extraPerHome: 4750 };
const plain = money({ "3-bed-semi": 12 }, 0.5, priced);
const rangeOf = (own: { sales: boolean; build: boolean; roads: boolean; ground: boolean }) =>
  landRange({ now: plain, reprice: (c) => money({ "3-bed-semi": 12 }, 0.5, { ...priced, ...c }), inputs: priced, own, miss: MISS_PEMBROKESHIRE, contributions: false, credits: CREDITS });
const none = { sales: false, build: false, roads: false, ground: false };
const wide = rangeOf(none);
check("the land value sits inside its range, and every mover runs from worse to better", wide.low < plain.residualLandValue && wide.high > plain.residualLandValue && wide.movers.every((m) => m.low <= plain.residualLandValue + 1 && m.high >= plain.residualLandValue - 1));
check("sale prices and building costs move it most", wide.movers.slice(0, 2).map((m) => m.what).sort().join() === "Building costs,Sale prices", wide.movers.map((m) => m.what).join());
const bySales = wide.movers.find((m) => m.what === "Sale prices")!;
check("...by what 11% on every home comes to, less the profit and selling costs on it", bySales.high - plain.residualLandValue > plain.gdv * 0.11 * 0.7 && bySales.high - plain.residualLandValue < plain.gdv * 0.11, String(bySales.high - plain.residualLandValue));
const all = Math.sqrt(wide.movers.reduce((s, m) => s + (plain.residualLandValue - m.low) ** 2, 0));
check("the ends add up by squares", near(plain.residualLandValue - all, wide.low));
const narrow = rangeOf({ sales: true, build: true, roads: true, ground: true });
check("your own figures make it narrower", narrow.high - narrow.low < (wide.high - wide.low) * 0.7);

const test = (left: number) => viabilityOf({ ...plain, residualLandValue: left, landValueNeeded: 1_410_000, viable: left >= 1_410_000 })!;
check("the viability test passes and fails on a real difference", test(1_600_000).verdict === "pass" && test(1_200_000).verdict === "fail");
check("...and is on the line when both figures read the same", test(1_408_885).verdict === "warn" && test(1_412_000).verdict === "warn", test(1_408_885).says);

const small = money({ "3-bed-semi": 8 }, 0.4);
const smallOwnPrice = money({ "3-bed-semi": 8 }, 0.4, { gdvPerSqm: 2600 });
const theirs = money({ "3-bed-semi": 6, "3-bed-bungalow": 6 }, 0.5, { gdvPerSqm: 3000, affordablePercent: 0 });
check("the user's price is the average per m², whatever the mix, and bungalows are still dearer", near(theirs.gdv, 1200 * 3000) && near(theirs.priceEach["3-bed-bungalow"]! / theirs.priceEach["3-bed-semi"]!, 1.2) && theirs.assumptions.salesPerSqm === 3000);
check("...so our own price typed in changes nothing", Math.abs(money({ "3-bed-semi": 6, "3-bed-bungalow": 6 }, 0.5, { gdvPerSqm: mixed.assumptions.salesPerSqm }).gdv - mixed.gdv) < 1200);
check("small sites get the council's 10% premium", near(small.gdv, 8 * each * 1.1), String(small.gdv));
check("...but never on top of the user's own price", near(smallOwnPrice.gdv, 800 * 2600), String(smallOwnPrice.gdv));

// Changing a price reprices the layout on screen rather than designing it again.
const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as PlacedPlot["plotBng"];
const plots = Array.from({ length: 12 }, (_, i): PlacedPlot => ({ id: String(i), houseType: "3-bed-semi", plotBng: square, footprintBng: square, gardenBng: square, giaM2: 100, blockId: "b", blockPosition: 0, blockSize: 1 }));
const drawn = finalize({ plots, roads: [], parkingSpacesBng: [] }, [], 5000, {}, resolveJurisdiction("pembrokeshire"), "roads");
check("repricing gives the same answer as designing with those prices", JSON.stringify(reprice(drawn, 5000, { localAuthority: "pembrokeshire", gdvPerSqm: 3000, profitPercent: 15 })) === JSON.stringify({ ...money({ "3-bed-semi": 12 }, 0.5, { gdvPerSqm: 3000, profitPercent: 15 }), mixNote: drawn.metrics.mixNote, mixFrom: drawn.metrics.mixFrom }));

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
