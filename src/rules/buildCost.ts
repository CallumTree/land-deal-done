// What building costs per m² for a scheme of any size.
//
// Councils' studies give one cost for smaller sites and one for bigger ones,
// because big builders buy better. Used as they stand they make a cliff: the
// 50th home in Preston put £930,000 on the land. So outside Pembrokeshire,
// whose own table is used as it is, the cost runs smoothly between the sizes
// a study tested and stays level past the smallest and the biggest.

import type { LocalAppraisalDefaults, Sourced } from "./jurisdictions/types";
import { schemeSizeBandForUnits } from "./jurisdictions/types";
import { buildCostRiseSource, buildCostToday, riseSince, type PricedAt } from "./today";

/** A cost we hold for a scheme of about this many homes, £ per m² at the prices of the time. */
export interface CostAt {
  homes: number;
  perSqm: number;
  from: PricedAt;
  source: string;
  /** An estimate of ours, so a figure between two of them is one as well. */
  ours?: true;
}

/** `costs` go from the fewest homes to the most. `then` is only a price of one date if both ends are. */
export function costBySize(costs: readonly CostAt[], homes: number): { then: number; today: number; low: CostAt; high: CostAt } {
  const next = costs.findIndex((c) => c.homes >= homes);
  const high = costs[next === -1 ? costs.length - 1 : next];
  const low = next > 0 && high.homes > homes ? costs[next - 1] : high;
  // By proportion, not by number: going from 10 homes to 20 changes a scheme more than going from 60 to 70.
  const along = low === high ? 0 : Math.log(homes / low.homes) / Math.log(high.homes / low.homes);
  const between = (a: number, b: number) => a + (b - a) * along;
  return { then: between(low.perSqm, high.perSqm), today: Math.round(between(low.perSqm * riseSince(low.from), high.perSqm * riseSince(high.from)) / 10) * 10, low, high };
}

/** What a council's figures say building costs for this many homes, at today's prices, and where that's from. */
export function buildCostOf(local: LocalAppraisalDefaults, homes: number): Sourced<number> & { updated: string } {
  const row = local.bySchemeSize[schemeSizeBandForUnits(homes)];
  const gbp = (v: number) => `£${v.toLocaleString("en-GB")}`;
  if (row.buildCostPerSqm) return { value: buildCostToday(row.buildCostPerSqm.value), source: `${gbp(row.buildCostPerSqm.value)} in ${row.buildCostPerSqm.source}`, updated: buildCostRiseSource() };
  const { then, today, low, high } = costBySize(local.buildCosts!, homes);
  const source =
    low === high || (low.source === high.source && low.perSqm === high.perSqm) ? `${gbp(high.perSqm)} in ${high.source}`
    : low.source !== high.source ? `Between ${gbp(low.perSqm)} in ${low.source} and ${gbp(high.perSqm)} in ${high.source}`
    : high.ours ? `${gbp(Math.round(then / 5) * 5)} in ${high.source}`
    : `Between ${gbp(low.perSqm)} for ${low.homes} homes and ${gbp(high.perSqm)} for ${high.homes} in ${high.source}`;
  return { value: today, source, updated: low.from === high.from ? buildCostRiseSource(high.from) : "Both moved to today by the ONS cost index for new homes" };
}
