// What it costs to build homes anywhere in Great Britain, where we don't hold
// the council's own figure.
//
// Materials cost much the same everywhere; people don't. So one cost for the
// country is moved by what construction trades are paid in each region. The one
// cost is where four councils' own studies agree once pay is taken out of
// them. How close it comes: test-sites/BUILD-COST-TEST.md.

import type { CostAt } from "./buildCost";

/**
 * Median hourly pay in specialised construction trades (SIC 43), full-time,
 * by where people work, against the UK's. The average of 2024, 2025 and 2026,
 * as one year's figure jumps about. Office for National Statistics, Annual
 * Survey of Hours and Earnings, table 5.5a.
 */
const TRADES_PAY: Record<string, number> = {
  "North East": 0.926,
  "North West": 0.991,
  "Yorkshire and The Humber": 0.981,
  "East Midlands": 0.994,
  "West Midlands": 0.951,
  "East of England": 1.021,
  London: 1.226,
  "South East": 1.066,
  "South West": 0.963,
  Wales: 0.931,
  Scotland: 0.968,
};

/** £ per m² at May 2024 prices for the country as a whole, by number of homes. No further drop past 70: the English studies don't show one. */
const IN_MAY_2024: readonly (readonly [homes: number, perSqm: number])[] = [[1, 1675], [3, 1650], [7, 1600], [14, 1535], [25, 1505], [40, 1450], [70, 1340]];

/** Building costs by size of scheme. No region = the country as a whole. */
export function usualCosts(region: string | null): CostAt[] {
  const pay = region === null ? 1 : TRADES_PAY[region];
  const source = `the middle of four councils’ own studies, 2024 to 2025${region === null ? "" : `, moved to ${THE[region] ?? region} by what building trades are paid there (ONS earnings survey)`}`;
  return IN_MAY_2024.map(([homes, perSqm]) => ({ homes, perSqm: Math.round((perSqm * pay) / 5) * 5, from: "May 2024", source, ours: true }));
}
/** Regions that take "the". */
const THE: Record<string, string> = Object.fromEntries(["North East", "North West", "East Midlands", "West Midlands", "East of England", "South East", "South West"].map((r) => [r, `the ${r}`]));
