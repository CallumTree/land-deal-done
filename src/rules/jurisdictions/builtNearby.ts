// What has actually been built nearby: which types get built, and how big
// they are.
//
// - Pembrokeshire: both from energy certificates, by
//   scripts/energy-certificates.py (its header says exactly which homes count).
// - Everywhere else in England and Wales: the types from what each council
//   gained in ten years (rules/localHomes.ts). The sizes are the ones measured
//   above, because no open figures give size by type for a council. They hold
//   up: see test-sites/BUILD-COST-TEST.md.

import type { HouseTypeId } from "../../engine/types";
import { localHomes, LOCAL_HOMES_SOURCE } from "../localHomes";
import { NEW_HOME_PRICES } from "../salePrices";

export interface BuiltNearby {
  /** Homes of each type. All sizes of bungalow are one type here, as in the engine. */
  homes: Partial<Record<HouseTypeId, number>>;
  /** Median floor area, m2. */
  medianGiaM2: Partial<Record<HouseTypeId, number>>;
  source: string;
}

const PEMBROKESHIRE: BuiltNearby = {
  homes: {
    "2-bed-terrace": 138, "2-bed-semi": 259, "2-bed-detached": 4,
    "3-bed-terrace": 119, "3-bed-semi": 772, "3-bed-detached": 257,
    "4-bed-terrace": 27, "4-bed-semi": 123, "4-bed-detached": 253,
    "5-bed-detached": 89, "3-bed-bungalow": 491,
  },
  medianGiaM2: {
    "2-bed-terrace": 59, "2-bed-semi": 68, "2-bed-detached": 65,
    "3-bed-terrace": 78, "3-bed-semi": 84, "3-bed-detached": 91,
    "4-bed-terrace": 113, "4-bed-semi": 112, "4-bed-detached": 115,
    "5-bed-detached": 165, "3-bed-bungalow": 78,
  },
  source: "Energy Performance of Buildings Register, Pembrokeshire domestic certificates to Dec 2026: 2,532 new homes on estates since 2013 (10 more attached 5-beds left out, as the engine has no such type). Bedrooms inferred from size. Open Government Licence v3.0.",
};

/** Middle floor area of each type of new estate home, m². */
export const ESTATE_HOME_M2 = PEMBROKESHIRE.medianGiaM2;
const SIZES_SOURCE = "Sizes: 2,532 new estate homes measured from energy certificates";

/** Null in Scotland, and where we couldn't tell which council it is. */
export function builtNearby(localAuthority: string): BuiltNearby | null {
  if (localAuthority === "pembrokeshire") return PEMBROKESHIRE;
  const local = localHomes(localAuthority, NEW_HOME_PRICES[localAuthority]?.[4] ?? null);
  return local && { homes: local.mix, medianGiaM2: ESTATE_HOME_M2, source: `${LOCAL_HOMES_SOURCE}. ${SIZES_SOURCE}` };
}
