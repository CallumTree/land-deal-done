// One-off timing probe for Request P item 1: how long optimizeMix() really
// takes with the time budget effectively removed, on a typical fixture and
// the largest one by boundary area. scripts/optimizer-report.ts caps
// elapsedMs at its own 1000ms budget by construction, so it can't show the
// true uncapped cost — this does. Run with: npx tsx scripts/optimizer-timing.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { optimizeMix } from "../src/engine";
import type { BNGPoint, BNGPolygon, EngineInputs } from "../src/engine/types";

function loadFixture(id: string): { boundaryBng: BNGPolygon; entranceBng: BNGPoint; inputs?: EngineInputs } {
  return JSON.parse(readFileSync(join(process.cwd(), "test-sites", `${id}.json`), "utf8"));
}

function run(label: string, id: string) {
  const fx = loadFixture(id);
  // 60s budget == effectively uncapped for this engine; forces every
  // candidate to run at full quality (no adaptive draft fallback).
  const r = optimizeMix(fx.boundaryBng, fx.entranceBng, fx.inputs ?? {}, { timeBudgetMs: 60000 });
  console.log(
    `${label} (${id}): ${r.elapsedMs.toFixed(1)}ms for ${r.candidatesTried} candidate(s), ${r.compliantCount} compliant, draftFallback=${r.draftFallbackCount}, timedOut=${r.timedOut}`
  );
}

run("Typical", "fern-rise-neyland");
run("Typical", "cul-de-sac");
run("Largest by area", "pond-bridge-johnston");
run("Most points", "slade-lane-haverfordwest");
run("Largest buildable mix", "meads-priory-road-milford-haven");
