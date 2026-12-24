// How fast is the engine, and did a speed-up change any layout? Prints the
// time and a fingerprint of the result for several real sites. The search
// here has no time limit, so the same code always gives the same prints.
//
//   npm run report:speed            compare the prints before and after
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { generateLayout } from "../src/engine";
import type { EngineInputs, EngineOutput } from "../src/engine/types";

const SITES = ["pond-bridge-johnston", "beaconing-fields-milford-haven", "nant-y-dderwen-saundersfoot", "sageston-hays-lane", "fern-rise-neyland"];
const print = (o: EngineOutput) => createHash("md5").update(JSON.stringify([o.layout, o.plan])).digest("hex").slice(0, 8);
const time = <T,>(f: () => T, n = 1): [T, string] => {
  const start = performance.now();
  let out!: T;
  for (let i = 0; i < n; i++) out = f();
  return [out, `${((performance.now() - start) / n).toFixed(n > 1 ? 1 : 0)}ms`];
};
const which = process.argv.slice(2);
let all = 0;
for (const id of SITES.filter((s) => which.length === 0 || which.some((w) => s.includes(w)))) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  const cells: string[] = [];
  for (const [name, asked] of [["nearby", { scheme: "likely" }], ["council", { scheme: "most" }]] as [string, Partial<EngineInputs>][]) {
    const inputs: EngineInputs = { ...site.inputs, mix: undefined, ...asked };
    const [searched, t] = time(() => generateLayout(site.boundaryBng, site.entranceBng, { ...inputs, effort: { tries: 600, timeBudgetMs: Infinity } }));
    all += parseFloat(t);
    const roads = { ...inputs, ...searched.plan };
    const [quick, tq] = time(() => generateLayout(site.boundaryBng, site.entranceBng, { ...roads, quality: "draft" }), 5);
    const [full, tf] = time(() => generateLayout(site.boundaryBng, site.entranceBng, roads), 2);
    cells.push(`${name}: search ${searched.metrics.totalUnits} ${print(searched)} ${t}, roads held ${quick.metrics.totalUnits} ${print(quick)} ${tq} rough, ${full.metrics.totalUnits} ${print(full)} ${tf} full`);
  }
  console.log(`${id.slice(0, 16).padEnd(17)}${cells.join("\n                 ")}`);
}
console.log(`searching: ${all.toFixed(0)}ms`);
