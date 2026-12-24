// Draws the example on the front page: an invented field, designed by the
// real engine and written down, so the page shows what the app really does
// without anyone's actual land on it. Run again after the engine changes:
//
//   npx tsx scripts/front-page-plan.ts

import { writeFileSync } from "node:fs";
import { generateLayout, geo } from "../src/engine";
import type { BNGPoint, BNGPolygon, Restriction } from "../src/engine/types";

const boundary: BNGPolygon = [
  [100004, 100012], [100062, 100000], [100128, 100006], [100196, 100018], [100221, 100060], [100214, 100108],
  [100176, 100121], [100168, 100160], [100120, 100172], [100066, 100158], [100022, 100142], [100010, 100090],
];
const entrance: BNGPoint = [100095, 100003];
const pond: BNGPolygon = [[100146, 100128], [100158, 100124], [100166, 100134], [100160, 100146], [100147, 100146], [100141, 100137]];
const restrictions: Restriction[] = [{ polygon: pond, label: "Nothing here", hardness: "hard", reason: "choice", bars: "everything" }];

const out = generateLayout(boundary, entrance, { localAuthority: "pembrokeshire", scheme: "likely", quality: "full", effort: { tries: 6000, timeBudgetMs: 60000 }, restrictions, roadsOutside: [] });
const { layout, metrics } = out;
const failing = out.compliance.filter((c) => c.status === "fail");
if (metrics.totalUnits === 0 || failing.length > 0) throw new Error(`Not fit to show: ${failing.map((c) => c.id).join()}`);

const plan = {
  boundary,
  pond,
  layout: { ...layout, parkingSpacesBng: [] },
  homes: metrics.totalUnits,
  areaHa: Math.abs(geo.area(boundary)) / 10000,
  landValue: metrics.residualLandValue,
  roadM: Math.round(out.options?.[0]?.roadM ?? 0),
  rulesMet: out.compliance.filter((c) => c.status === "pass").length,
};
writeFileSync("src/front/plan.json", JSON.stringify(plan, (_, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)));
console.log(plan.homes, "homes on", plan.areaHa.toFixed(2), "ha, land", Math.round(plan.landValue), "road", plan.roadM, "rules", plan.rulesMet, "viable", metrics.viable, metrics.mixNote);
