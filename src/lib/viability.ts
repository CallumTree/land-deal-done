// The council's viability test in words, the same on screen and on paper.

import type { Metrics } from "@/engine/types";
import { gbpShort } from "@/ui/format";

/** Null when there's no test to report. Too close to tell apart as written is "on the line", never a pass or a fail. */
export function viabilityOf(m: Metrics): { verdict: "pass" | "warn" | "fail"; result: string; says: string; why: string } | null {
  if (m.viable === null || m.landValueNeeded === null) return null;
  const [left, needed] = [gbpShort(m.residualLandValue), gbpShort(m.landValueNeeded)];
  const profit = `${m.assumptions.profitPercent}%`;
  if (left === needed) return { verdict: "warn", result: "On the line", says: "Right on the line for the council’s viability test.", why: `It leaves ${left} for the land after ${profit} profit, about what the council reckons an owner needs.` };
  return {
    verdict: m.viable ? "pass" : "fail",
    result: m.viable ? "Passes" : "Doesn’t pass",
    says: `${m.viable ? "Passes" : "Doesn’t pass"} the council’s viability test.`,
    why: `It leaves ${left} for the land after ${profit} profit. The council reckons an owner needs about ${needed}.`,
  };
}
