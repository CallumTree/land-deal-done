// What has actually been built nearby: how big homes are and which types
// get built, read from energy certificates by scripts/energy-certificates.py
// (its header says exactly which homes count). County-wide: the file has no
// map positions, so "nearby" means the same council for now.

import type { HouseTypeId } from "../../engine/types";

export interface BuiltNearby {
  /** Homes of each type. All sizes of bungalow are one type here, as in the engine. */
  homes: Partial<Record<HouseTypeId, number>>;
  /** Median floor area, m2. */
  medianGiaM2: Partial<Record<HouseTypeId, number>>;
  source: string;
}

export const BUILT_NEARBY: Record<string, BuiltNearby> = {
  pembrokeshire: {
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
  },
};
