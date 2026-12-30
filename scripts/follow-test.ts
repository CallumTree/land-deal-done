// Dragging a corner or the entrance: the roads should follow the land, every
// frame should be a legal layout, and going back should bring back the
// design you started with. Also prints how long a frame takes.
//
//   npm run test:follow
import { readFileSync } from "node:fs";
import { generateLayout } from "../src/engine";
import { followEntrance } from "../src/engine/followRoads";
import * as geo from "../src/engine/geometry";
import type { BNGPoint, BNGPolygon, EngineInputs } from "../src/engine/types";
import { checkInvariants } from "./invariants";

let failures = 0;
const fail = (what: string) => {
  failures++;
  console.log(`  FAIL ${what}`);
};
for (const id of ["beaconing-fields-milford-haven", "pond-bridge-johnston", "nant-y-dderwen-saundersfoot", "fern-rise-neyland", "l-shaped", "rectangle-infill"]) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  const boundary: BNGPolygon = geo.stripClosingDuplicate(site.boundaryBng);
  const entrance: BNGPoint = site.entranceBng;
  const inputs: EngineInputs = { ...site.inputs, mix: undefined, scheme: "likely" };
  const first = generateLayout(boundary, entrance, { ...inputs, effort: { tries: 600, timeBudgetMs: Infinity } });
  if (!first.plan) {
    console.log(`${id}: no roads to follow`);
    continue;
  }
  const startFrom = { plan: first.plan, boundary, entrance, arrangement: first.arrangement };
  const middle = geo.scale(boundary.reduce(geo.add), 1 / boundary.length);
  const times: number[] = [];
  const counts: string[] = [];
  let lost = 0;
  const frame = (b: BNGPolygon, e: BNGPoint) => {
    const asked: EngineInputs = { ...inputs, quality: "draft", startFrom };
    const at = performance.now();
    const out = generateLayout(b, e, asked);
    times.push(performance.now() - at);
    const broken = checkInvariants(out, b, e, asked).filter((r) => !r.pass);
    if (broken.length > 0) fail(`${id}: ${broken.map((r) => r.detail).slice(0, 2).join("; ")}`);
    if ((out.plan?.sideRoads?.length ?? 0) < (first.plan!.sideRoads?.length ?? 0)) lost++;
    return out;
  };
  // Every third corner, 30m in and out of the site.
  for (let i = 0; i < boundary.length; i += Math.max(1, Math.floor(boundary.length / 6))) {
    const out = geo.normalize(geo.sub(boundary[i], middle));
    const row: number[] = [];
    for (const m of [-30, -20, -10, -5, 0, 5, 10, 20, 30]) {
      const moved = boundary.map((p, k) => (k === i ? geo.add(p, geo.scale(out, m)) : p));
      if (!geo.isSimplePolygon(moved)) continue;
      const got = frame(moved, m === 0 ? entrance : followEntrance(entrance, boundary, moved));
      row.push(got.metrics.totalUnits);
      if (m === 0 && got.metrics.totalUnits !== first.metrics.totalUnits) fail(`${id}: ${first.metrics.totalUnits} homes became ${got.metrics.totalUnits} just by picking up a corner`);
      if (m === 0 && JSON.stringify(got.plan) !== JSON.stringify(first.plan)) fail(`${id}: back where it started, but the roads are different`);
    }
    counts.push(row.join(" "));
  }
  // The entrance, along the edge it's on.
  const e = geo.nearestEdgeIndex(boundary, entrance);
  const along = geo.normalize(geo.sub(boundary[(e + 1) % boundary.length], boundary[e]));
  const row: number[] = [];
  for (const m of [-12, -8, -4, 0, 4, 8, 12]) {
    const p = geo.add(entrance, geo.scale(along, m));
    if (geo.distancePointToSegment(p, boundary[e], boundary[(e + 1) % boundary.length]) > 0.01) continue;
    // On the 0.1m grid, as the app does.
    row.push(frame(boundary, p.map((v) => Math.round(v * 10) / 10) as BNGPoint).metrics.totalUnits);
  }
  times.sort((a, b) => a - b);
  console.log(`${id}: designed ${first.metrics.totalUnits}, ${first.plan.sideRoads?.length ?? 0} side roads | corners ${counts.join(" / ")} | entrance ${row.join(" ")} | frame ${times[times.length >> 1].toFixed(0)}ms, slowest ${times[times.length - 1].toFixed(0)}ms | side roads lost in ${lost} of ${times.length}`);
}
console.log(failures === 0 ? "All frames legal." : `${failures} failed.`);
process.exit(failures === 0 ? 0 : 1);
