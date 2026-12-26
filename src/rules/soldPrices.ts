// What new homes sell for in a council, as a price per m2 for each kind.
//
// The Office for National Statistics gives the middle price of a new
// detached, semi-detached and terraced house, but not its size. The middle
// one is taken to be a 4-bed detached, a 3-bed semi and a 3-bed terrace: the
// commonest of each (Council Tax stock of properties, 2024), at the sizes
// really built here. Checked against three councils' own viability evidence
// for all houses, 2023 to 2024: Newcastle-under-Lyme level (£2,836/m2),
// Pembrokeshire 3% under (£2,750, the middle of its four areas), York 4%
// under (£4,200).

import type { HouseTypeId } from "../engine/types";
import { BUILT_NEARBY } from "./jurisdictions/builtNearby";
import { NEW_HOME_PRICES, SALES_TO } from "./salePrices";

export type HouseForm = "detached" | "semi" | "terrace";
const FORMS: readonly HouseForm[] = ["detached", "semi", "terrace"];
const TYPICAL: Record<HouseForm, HouseTypeId> = { detached: "4-bed-detached", semi: "3-bed-semi", terrace: "3-bed-terrace" };

/** Floor area of the home each middle price is taken to be for, m². */
export const TYPICAL_SIZE_M2 = Object.fromEntries(FORMS.map((f) => [f, BUILT_NEARBY.pembrokeshire.medianGiaM2[TYPICAL[f]]!])) as Record<HouseForm, number>;

/** The Land Registry counts bungalows with the houses they're built like, and most new ones are detached. */
export const formOf = (type: HouseTypeId): HouseForm => (type.endsWith("semi") ? "semi" : type.endsWith("terrace") ? "terrace" : "detached");

export interface SoldPrices {
  /** Middle price of a new home of each kind. */
  price: Record<HouseForm, number>;
  perM2: Record<HouseForm, number>;
  region: string;
  /** Kinds with too few sales in the council, where the price is the region's. */
  regional: HouseForm[];
}

export function soldPricesIn(councilCode: string): SoldPrices | null {
  const row = NEW_HOME_PRICES[councilCode];
  if (!row) return null;
  const [, detached, semi, terrace, region, own] = row;
  const price = { detached: detached * 1000, semi: semi * 1000, terrace: terrace * 1000 };
  const size = (f: HouseForm) => TYPICAL_SIZE_M2[f];
  return {
    price,
    perM2: { detached: price.detached / size("detached"), semi: price.semi / size("semi"), terrace: price.terrace / size("terrace") },
    region,
    regional: FORMS.filter((_, i) => own[i] === "0"),
  };
}

export const SOLD_PRICE_SOURCE = `ONS and HM Land Registry, new homes sold up to ${SALES_TO}. Earlier years are added where few sold, moved to today’s prices. Price per m² assumes the middle one is a 115 m² detached, an 84 m² semi or a 78 m² terrace`;
