// What the land could be worth, as a range. Every figure behind it is a bit
// wrong; this says by how much, and what that does to the answer.
//
// Each figure is moved by itself to its low and its high end and the land
// worked out again. They won't all go wrong the same way at once, so the
// ends of the range add their squares, not the amounts.

import type { EngineInputs, Metrics } from "@/engine/types";
import type { Miss } from "@/rules/wherePrices";

export interface Mover {
  what: string;
  /** Land value with this at its worst, and at its best. */
  low: number;
  high: number;
  /** How far it was moved, in a few characters. */
  by: string;
  /** The same in words, and why that far. */
  why: string;
}
export interface LandRange {
  low: number;
  high: number;
  /** Biggest first. */
  movers: Mover[];
}

const pct = (s: number) => `${Math.round(s * 100)}%`;
/** What a builder's own figure is still likely to be out by. Our judgement. */
const OWN = 0.05;
/** £ a home towards schools, open space and roads: the ends of what councils' own studies allow. */
const CONTRIBUTIONS = { least: 4000, most: 20000 };

export function landRange({ now, reprice, inputs, own, miss, contributions, credits }: {
  now: Metrics;
  reprice: (change: Partial<EngineInputs>) => Metrics;
  inputs: EngineInputs;
  /** Which figures the user put in themselves. */
  own: { sales: boolean; build: boolean; roads: boolean; ground: boolean };
  /** How far our sale prices have been out in places like this. */
  miss: Miss;
  /** What the council will want towards schools and the like is a national average, not its own figure. */
  contributions: boolean;
  /** £ a home of nitrogen credits allowed for, and the least and most they've cost. null = none needed, or the user's own figure. */
  credits: { usual: number; least: number; most: number } | null;
}): LandRange {
  const a = now.assumptions;
  const mover = (what: string, worse: Partial<EngineInputs>, better: Partial<EngineInputs>, by: string, why: string): Mover => ({ what, low: reprice(worse).residualLandValue, high: reprice(better).residualLandValue, by, why });
  const here = inputs.priceHere ?? 1;
  const movers = [
    own.sales
      ? mover("Sale prices", { gdvPerSqm: a.salesPerSqm * (1 - OWN) }, { gdvPerSqm: a.salesPerSqm * (1 + OWN) }, `±${pct(OWN)}`, `Your figure, ${pct(OWN)} either way`)
      : mover(
          "Sale prices",
          { priceHere: here * (1 - miss.down) },
          { priceHere: here * (1 + miss.up) },
          miss.down === miss.up ? `±${pct(miss.down)}` : `−${pct(miss.down)} to +${pct(miss.up)}`,
          `${miss.down === miss.up ? `${pct(miss.down)} either way` : `${pct(miss.down)} lower to ${pct(miss.up)} higher`}. That’s how close we came on 8 in 10 of ${miss.estates.toLocaleString("en-GB")} real new estates in ${miss.where}`
        ),
    own.build
      ? mover("Building costs", { buildCostPerSqm: a.buildPerSqm * (1 + OWN) }, { buildCostPerSqm: a.buildPerSqm * (1 - OWN) }, `±${pct(OWN)}`, `Your figure, ${pct(OWN)} either way`)
      : mover("Building costs", { buildCostPerSqm: a.buildPerSqm * 1.1 }, { buildCostPerSqm: a.buildPerSqm * 0.9 }, "±10%", "10% either way, our judgement"),
    mover("Roads", { roadCostPerM: a.roadPerM * (own.roads ? 1 + OWN : 1.2) }, { roadCostPerM: a.roadPerM * (own.roads ? 1 - OWN : 0.8) }, own.roads ? `±${pct(OWN)}` : "±20%", own.roads ? `Your figure, ${pct(OWN)} either way` : "20% either way, our judgement"),
    ...(inputs.groundworks
      ? [mover("Walls and earth", { groundRates: rates(a, own.ground ? 1.15 : 1.5) }, { groundRates: rates(a, own.ground ? 0.85 : 0.6) }, own.ground ? "±15%" : "−40% to +50%", own.ground ? "Your rates, 15% either way, because the ground can surprise you" : "Published rates run from 40% under ours to 50% over")]
      : []),
    ...(contributions ? [mover("Council contributions", { otherRates: { ...inputs.otherRates, s106PerHome: CONTRIBUTIONS.most } }, { otherRates: { ...inputs.otherRates, s106PerHome: CONTRIBUTIONS.least } }, "£4,000 to £20,000 a home", "£4,000 to £20,000 a home, the least and most in councils’ own studies")] : []),
    ...(credits ? [mover("Nitrogen credits", { extraPerHome: credits.most }, { extraPerHome: credits.least }, `£${credits.least.toLocaleString("en-GB")} to £${credits.most.toLocaleString("en-GB")} a home`, `£${credits.least.toLocaleString("en-GB")} to £${credits.most.toLocaleString("en-GB")} a home, what England has paid`)] : []),
  ].sort((x, y) => y.high - y.low - (x.high - x.low));
  const spread = (side: (m: Mover) => number) => Math.sqrt(movers.reduce((s, m) => s + side(m) ** 2, 0));
  const mid = now.residualLandValue;
  return { low: mid - spread((m) => Math.max(0, mid - m.low)), high: mid + spread((m) => Math.max(0, m.high - mid)), movers };
}

const rates = (a: Metrics["assumptions"], by: number) => ({ wallPerSqm: a.wallPerSqm * by, earthPerM3: a.earthPerM3 * by, awayPerM3: a.awayPerM3 * by });
