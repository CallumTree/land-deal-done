// Where a site is decides its figures: the council's own first, then its
// region's, then the country's. Never another council's.
//
//   npx tsx scripts/places-test.ts

import { finalize } from "../src/engine/appraisal";
import { resolveEffectiveHouseMix } from "../src/engine/mixPlan";
import { generateLayout } from "../src/engine";
import type { EngineInputs, PlacedPlot } from "../src/engine/types";
import type { SiteCouncil } from "../src/lib/places";
import { moneyInputs, packAt, pricesAt, siteEngineInputs } from "../src/lib/siteEngineInputs";
import { DEFAULT_MONEY, type Money } from "../src/lib/siteState";
import { COUNCIL_ASKS, percentFor, shareAskedFor, theAsk } from "../src/rules/councilAsks";
import { resolveJurisdiction } from "../src/rules/jurisdictions";
import { appraisalProvenance, planningProvenance } from "../src/rules/jurisdictions/provenance";
import { localHomes } from "../src/rules/localHomes";
import { costBySize } from "../src/rules/buildCost";
import { usualCosts } from "../src/rules/regionCosts";
import { NEW_HOME_PRICES } from "../src/rules/salePrices";
import { QUICK } from "./effort";
import { generateShapes } from "./fuzz-shapes";
import { checkInvariants } from "./invariants";

let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : ` — ${detail}`}`);
};
const place = (council: string, code: string | null): SiteCouncil => ({ council, code, ward: null, country: "", parish: null, nationalPark: null, sector: null });

/** A scheme of homes at 90m² each, priced as the app would for a place. */
function scheme(at: SiteCouncil | null, homes: number, own: Partial<Money> = {}) {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as PlacedPlot["plotBng"];
  const plots = Array.from({ length: homes }, (_, i): PlacedPlot => ({ id: String(i), houseType: "3-bed-semi", plotBng: square, footprintBng: square, gardenBng: square, giaM2: 90, blockId: "b", blockPosition: 0, blockSize: 1 }));
  const inputs: EngineInputs = moneyInputs({ money: { ...DEFAULT_MONEY, ...own } }, pricesAt(at));
  return finalize({ plots, roads: [], parkingSpacesBng: [] }, [], (homes / 30) * 10000, inputs, resolveJurisdiction(inputs.localAuthority), "roads").metrics;
}
const PRESTON = place("Preston", "E07000123");
const LEEDS = place("Leeds", "E08000035");
const FYLDE = place("Fylde", "E07000119");
const PEMBS = place("Pembrokeshire", "W06000009");

// --- Every council, no exceptions ---
const councils = Object.entries(NEW_HOME_PRICES).filter(([code]) => code !== "W06000009");
const leaks: string[] = [];
const odd: string[] = [];
for (const [code, [name]] of councils) {
  const at = place(name, code);
  const j = resolveJurisdiction(packAt(at));
  const { sold, here } = pricesAt(at);
  for (const homes of [6, 14, 40, 80, 150]) {
    for (const e of [...appraisalProvenance(j, homes, 2, sold, here), ...planningProvenance(j)]) {
      const about = `${e.source} ${e.valueDisplay}`;
      if (/Pembroke|FVR|LDP|Burrows/.test(about)) leaks.push(`${name}: ${e.id}`);
    }
    const m = scheme(at, homes, { affordablePercent: 20 });
    if (!(m.assumptions.buildPerSqm > 1200 && m.assumptions.buildPerSqm < 2300) || !Number.isFinite(m.residualLandValue)) odd.push(`${name}, ${homes} homes: £${m.assumptions.buildPerSqm}`);
  }
  if (resolveEffectiveHouseMix(siteEngineInputs({ mixMode: "nearby", sizeMix: {}, bungalows: 0, garages: false, faceRoad: null, restrictions: [], pipes: [], floodOverrides: {}, roadEnd: null, roadBend: null, sideRoads: [], secondEntrance: null }, [], [], [], null, packAt(at)), j).from !== "nearby") odd.push(`${name}: no mix`);
}
check(`none of ${councils.length} councils uses a figure of Pembrokeshire's`, leaks.length === 0, [...new Set(leaks)].slice(0, 5).join("; "));
check("...and each has a sensible building cost and its own mix of homes", odd.length === 0, odd.slice(0, 5).join("; "));
check("every council in the list of shares is a real one", Object.keys(COUNCIL_ASKS).every((c) => c in NEW_HOME_PRICES), Object.keys(COUNCIL_ASKS).filter((c) => !(c in NEW_HOME_PRICES)).join());
check("every share is a share, from a number of homes, with somewhere to check it", Object.values(COUNCIL_ASKS).every((c) => c.url.startsWith("https://") && c.source.length > 10 && c.asks.length > 0 && c.asks.every((a) => a.steps.every(([n, p], i) => n > 0 && p >= 0 && p <= 50 && (i === 0 || n > a.steps[i - 1][0])))));
check("where there's more than one, each says which it is", Object.values(COUNCIL_ASKS).every((c) => c.asks.length === 1 || (c.asks.every((a) => a.where) && new Set(c.asks.map((a) => a.where)).size === c.asks.length)));

// --- Pembrokeshire still goes by its own ---
check("Pembrokeshire keeps its own report", packAt(PEMBS) === "pembrokeshire" && scheme(PEMBS, 12).assumptions.buildPerSqm === 1540);
check("a place we can't look up goes by the country, not by Pembrokeshire", packAt(null) === "anywhere" && scheme(null, 12).assumptions.buildPerSqm === 1670, String(scheme(null, 12).assumptions.buildPerSqm));

// --- One more home never makes a different scheme of it ---
// Studies give one cost for smaller sites and one for bigger. Used as they stand, the 50th home in Preston put £930,000 on the land.
{
  const steps: string[] = [];
  for (const [code, [name]] of councils) {
    const cost = (n: number) => scheme(place(name, code), n, { affordablePercent: 20 }).assumptions.buildPerSqm;
    for (let n = 2; n <= 120; n++) if (cost(n) > cost(n - 1) || cost(n) < cost(n - 1) * 0.975) steps.push(`${name}, ${n} homes: £${cost(n - 1)} to £${cost(n)}`);
  }
  check("building gets cheaper bit by bit as schemes get bigger, with no cliff", steps.length === 0, steps.slice(0, 4).join("; "));
  const land = (n: number) => scheme(PRESTON, n, { affordablePercent: 30 }).residualLandValue / n;
  check("...so the 50th home in Preston moves the land by under £1,000 a home", Math.abs(land(50) - land(49)) < 1000, `£${Math.round(land(49))} to £${Math.round(land(50))} a home`);
}

// --- Lancashire ---
const preston = scheme(PRESTON, 40, { affordablePercent: 30 });
// Its own study: £1,504/m² on small sites and £1,328 on big ones in February 2025 (it tested 30 homes and 75), £9,339 a home and a levy of £104.62/m² on homes for sale. The index has gone from 153.6 to 162.7.
const costIn = (n: number) => scheme(PRESTON, n, { affordablePercent: 30 }).assumptions.buildPerSqm;
check("Preston is built at Preston's cost", costIn(20) === 1590 && costIn(30) === 1590 && costIn(75) === 1410 && costIn(150) === 1410 && costIn(47) === 1500, [20, 30, 47, 75, 150].map(costIn).join());
check("...pays Preston's contributions", preston.assumptions.s106PerHome === 9339 && Math.abs(preston.costLines.find((l) => l.id === "cil")!.amount - 40 * 90 * 0.7 * 104.62) < 1);
check("...and is held to what its owners need", preston.landValueNeeded !== null && preston.viable !== null);
check("Fylde, next door, goes by the North West", scheme(FYLDE, 40).assumptions.buildPerSqm === 1540, String(scheme(FYLDE, 40).assumptions.buildPerSqm));
check("...with its own share, without being told anything", scheme(FYLDE, 40).assumptions.affordablePercent === 30 && scheme(FYLDE, 9).assumptions.affordablePercent === 0);
const kinds = (code: string) => {
  const { mix, homes } = localHomes(code, null)!;
  const share = (end: string) => Math.round((100 * Object.entries(mix).reduce((t, [k, n]) => t + (k.endsWith(end) ? n! : 0), 0)) / homes);
  return { terrace: share("terrace"), detached: share("detached") };
};
check("the homes are the ones built there: more detached in Preston than in Leeds", kinds("E07000123").detached > kinds("E08000035").detached && kinds("E08000035").terrace > kinds("E07000123").terrace, JSON.stringify([kinds("E07000123"), kinds("E08000035")]));

// --- Shares ---
check("the same share everywhere: no question asked", shareAskedFor("E08000034", 30) === 20 && shareAskedFor("E08000034", 10) === 0);
check("a share that steps up with size", shareAskedFor("E07000227", 9) === 0 && shareAskedFor("E07000227", 12) === 20 && shareAskedFor("E07000227", 20) === 35);
check("greenfield unless the user says otherwise", shareAskedFor("E07000130", 30) === 30 && theAsk(COUNCIL_ASKS.E07000130.asks)!.land === "greenfield");
check("where it depends on which part of the council, we ask", shareAskedFor("E08000035", 30) === null && shareAskedFor("E07000123", 30) === null);
check("...but not for a site too small for any part to want them", shareAskedFor("E08000035", 9) === 0 && shareAskedFor("E07000123", 4) === 0);
check("...and a village in Preston wants them from 5", shareAskedFor("E07000123", 8) === null && percentFor(COUNCIL_ASKS.E07000123.asks[1], 8) === 35);
check("a council we don't hold: nothing under 10 homes in England, otherwise we ask", shareAskedFor("E07000127", 9) === 0 && shareAskedFor("E07000127", 10) === null && shareAskedFor("W06000015", 5) === null);

check("Lancaster: six answers, and bigger greenfield sites in the city give more", shareAskedFor("E07000121", 30) === null && percentFor(COUNCIL_ASKS.E07000121.asks[0], 12) === 20 && percentFor(COUNCIL_ASKS.E07000121.asks[0], 15) === 30);
check("Ribble Valley, Rossendale and Blackburn have one, and Hyndburn asks half as much on land built on before", ["E07000124", "E07000125", "E06000008", "E07000120"].map((c) => shareAskedFor(c, 20)).join() === "30,30,20,20" && percentFor(COUNCIL_ASKS.E07000120.asks[1], 20) === 10);

// --- Profit ---
const leeds = scheme(LEEDS, 40, { affordablePercent: 35 });
const market = leeds.gdv - leeds.affordableValue;
check("less profit is taken on affordable homes, and it's still one line you can check", Math.abs(leeds.developerProfit - (market * 0.175 + leeds.affordableValue * 0.06)) < leeds.gdv * 0.0006 && Math.abs(leeds.developerProfit - (leeds.gdv * leeds.assumptions.profitPercent) / 100) < 1);
check("your own profit is your own", scheme(LEEDS, 40, { affordablePercent: 35, profitPercent: 20 }).assumptions.profitPercent === 20);
check("a levy can be put in anywhere", Math.abs(scheme(LEEDS, 40, { affordablePercent: 0, cilPerSqm: 50 }).costLines.find((l) => l.id === "cil")!.amount - 40 * 90 * 50) < 1);
check("Pembrokeshire has none, so there's no line for one", !scheme(PEMBS, 40).costLines.some((l) => l.id === "cil"));

// --- Councils' own studies, once regional pay is allowed for: see test-sites/BUILD-COST-TEST.md ---
// [council's study, region, the sizes it covers, £ per m² moved to May 2024]
const STUDIES: [string, string, number[], number][] = [
  ["Carmarthenshire 2024, 10 to 19 homes", "Wales", [10, 14, 19], 1425],
  ["Carmarthenshire 2024, 20 to 50", "Wales", [20, 32, 49], 1350],
  ["Carmarthenshire 2024, 51 to 100", "Wales", [51, 70, 100], 1250],
  ["Central Lancashire 2025, up to 50", "North West", [30], (1504 * 151.4) / 153.6],
  ["Central Lancashire 2025, over 50", "North West", [75, 150], (1328 * 151.4) / 153.6],
  ["Uttlesford 2024, big sites", "East of England", [75, 150], 1393],
  // Predicted before it was opened.
  ["Charnwood 2025, under 50", "East Midlands", [30], (1508 * 151.4) / 154.7],
  ["Charnwood 2025, 50 or more", "East Midlands", [75, 150], (1333 * 151.4) / 154.7],
];
for (const [name, region, sizes, theirs] of STUDIES) {
  const ours = sizes.reduce((t, n) => t + costBySize(usualCosts(region), n).then, 0) / sizes.length;
  console.log(`      ${name}: theirs £${Math.round(theirs)}, ours £${Math.round(ours)}, ${ours > theirs ? "+" : ""}${Math.round((ours / theirs - 1) * 100)}%`);
  check(`${name}: within 10%`, Math.abs(ours / theirs - 1) < 0.1);
}

// --- The engine lays out any council's mix as well as it does Pembrokeshire's ---
// Terraces in Manchester, detached in Ribble Valley, bungalows in East Lindsey, a region's mix in Brighton, and Highland, where nobody counts.
{
  const shapes = generateShapes(27, 24);
  const broken: string[] = [];
  let laid = 0;
  for (const code of ["E08000003", "E07000124", "E07000137", "E06000043", "S12000017", "anywhere"])
    for (const shape of shapes) {
      const inputs: EngineInputs = { localAuthority: code, scheme: "likely", effort: QUICK, garages: laid % 3 === 0 };
      const out = generateLayout(shape.boundaryBng, shape.entranceBng, inputs);
      if (out.metrics.totalUnits > 0) laid++;
      for (const r of checkInvariants(out, shape.boundaryBng, shape.entranceBng, inputs)) if (!r.pass) broken.push(`${code} ${r.id}: ${r.detail}`);
    }
  check(`${laid} layouts with other councils' mixes all pass the independent checker`, broken.length === 0 && laid > 60, `${broken.length} broken, ${laid} laid out. ${broken.slice(0, 3).join("; ")}`);
}

console.log(failed === 0 ? "\nEvery place goes by its own figures" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
