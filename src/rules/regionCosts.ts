// What it costs to build homes anywhere in Great Britain, where we don't hold
// the council's own figure.
//
// Materials cost much the same everywhere; people don't. So one cost for the
// country is moved by what construction trades are paid in each region. The one
// cost is where four councils' own studies agree once pay is taken out of
// them. How close it comes: test-sites/BUILD-COST-TEST.md.

import type { SchemeSizeBand } from "./jurisdictions/types";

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

/** £ per m² at May 2024 prices, for the country as a whole. No further drop above 50 homes: the English studies don't show one. */
const IN_MAY_2024: Record<SchemeSizeBand, number> = { "1": 1675, "2-5": 1650, "6-9": 1600, "10-19": 1535, "20-32": 1505, "33-49": 1450, "50-99": 1340, "100+": 1340 };

/** £ per m² of floor at May 2024 prices. No region = the country as a whole. */
export function buildCostIn(region: string | null, homes: SchemeSizeBand): { value: number; source: string } {
  const pay = region === null ? 1 : TRADES_PAY[region];
  return {
    value: Math.round((IN_MAY_2024[homes] * pay) / 5) * 5,
    source: `the middle of four councils’ own studies, 2024 to 2025${region === null ? "" : `, moved to ${THE[region] ?? region} by what building trades are paid there (ONS earnings survey)`}`,
  };
}
/** Regions that take "the". */
const THE: Record<string, string> = Object.fromEntries(["North East", "North West", "East Midlands", "West Midlands", "East of England", "South East", "South West"].map((r) => [r, `the ${r}`]));
