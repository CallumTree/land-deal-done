// How close our count comes to the number of homes councils' own plans
// expect on land they've set aside. The rules are in
// test-sites/COUNCIL-NUMBERS-TEST.md, written before it was run.
//
//   npx esbuild scripts/council-numbers.mts --bundle --platform=node --format=esm --outfile=/tmp/cn.mjs
//   node /tmp/cn.mjs 1/4 > part1.txt      (one part of four, about 10 minutes each)

import { readFileSync } from "node:fs";
import * as geo from "../src/engine/geometry";
import { suggestEntrance } from "../src/engine/autoEntrance";
import type { EngineInputs } from "../src/engine/types";
import { asSite, landIn } from "../src/lib/find/land";
import { findDesign } from "../src/lib/search";
import { oneThread } from "./crew";

const CODES: Record<string, string> = {
  "Broxtowe": "E07000172",
  "Fareham": "E07000087",
  "Lancaster": "E07000121",
  "North Norfolk": "E07000147",
  "Nottingham": "E06000018",
  "Pembrokeshire Coast National Park": "pembrokeshire",
  "Powys": "W06000023",
  "Sheffield": "E08000039",
  "Tunbridge Wells": "E07000116",
  "West Oxfordshire": "E07000181",
};

globalThis.fetch = (async (url: string) => new Response(readFileSync(`public${url}`))) as typeof fetch;
const { set } = await landIn([0, 0, 700_000, 700_000]);
const pool = set.flatMap((a) => {
  const ha = geo.area(a.rings[0]) / 10_000;
  if (a.homes === null || a.pieces > 1 || a.mixed || a.rings.length > 1 || ha < 0.3 || ha > 5) return [];
  const theirs = Array.isArray(a.homes) ? (a.homes[0] + a.homes[1]) / 2 : a.homes;
  return theirs / ha <= 45 ? [{ a, ha, theirs }] : [];
});
let seed = 2912;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = pool.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [pool[i], pool[j]] = [pool[j], pool[i]];
}
const [part, parts] = (process.argv[2] ?? "1/1").split("/").map(Number);
console.error(`${pool.length} pieces fit the rules`);
for (const [i, { a, ha, theirs }] of pool.slice(0, 150).entries()) {
  if (i % parts !== part - 1) continue;
  const site = asSite(a.rings[0])!;
  // `slow` is an old phone: a home or two short of a fast machine, and an eighth of the wait.
  // As the app starts out there: that council's own mix of homes, and no home facing a road we haven't looked up.
  const inputs: EngineInputs = { scheme: "likely", localAuthority: CODES[a.plan.council], roadsOutside: [] };
  if (!inputs.localAuthority) throw new Error(`whose figures for ${a.plan.council}?`);
  const { entrance } = suggestEntrance(site, inputs);
  const found = await findDesign(oneThread(site, entrance, inputs, { slow: 6 }), null, () => {});
  console.log(JSON.stringify({ council: a.plan.council, name: a.name, ha: Math.round(ha * 100) / 100, theirs, ours: found.metrics.totalUnits }));
}
