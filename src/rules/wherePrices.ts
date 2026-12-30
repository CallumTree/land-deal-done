// Where in its council a site is, and how far wrong our sale prices have
// been in places like it. Both come from hiding real new estates and
// predicting what their homes sold for: see test-sites/SALE-PRICE-TEST.md.

import { WHERE_IN_COUNCIL } from "./whereFactors";

export { WHERE_TO } from "./whereFactors";

/** How much more or less new homes sell for around a postcode sector ("SA62 6") than across its council, as a multiplier. */
export function priceHere(sector: string | null): number {
  if (!sector) return 1;
  const [area, digit] = sector.split(" ");
  const row = WHERE_IN_COUNCIL[area]?.split(" ");
  if (!row) return 1;
  const own = row.slice(1).find((s) => s.startsWith(`${digit}:`));
  return 1 + Number(own ? own.slice(2) : row[0]) / 100;
}

export interface Miss {
  /** Eight in ten real estates sold within this much under and over our price, as shares. */
  down: number;
  up: number;
  /** How many estates that's from. */
  estates: number;
  where: string;
}
/** Inland Pembrokeshire, by the council's own price areas. */
export const MISS_PEMBROKESHIRE: Miss = { down: 0.11, up: 0.11, estates: 40, where: "Pembrokeshire" };
/** The coast in the national park, which the council's price areas leave out. We tend to be low there. */
export const MISS_PARK: Miss = { down: 0.05, up: 0.5, estates: 7, where: "the national park" };
/** Everywhere else in England and Wales. */
export const MISS_ELSEWHERE: Miss = { down: 0.16, up: 0.2, estates: 1282, where: "England and Wales" };
