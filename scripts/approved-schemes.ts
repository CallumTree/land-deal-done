// Approved schemes whose house types we know, to test the engine against.
// The app doesn't use them: its mix comes from homes built nearby
// (src/rules/jurisdictions/builtNearby.ts). Counts are read off the approved drawings and reports, never
// estimated. Flats are left out of the mix because the engine can't build
// them, but count towards density.
//
// Only market-led schemes. Meads (25/0074/PA) is left out because it was
// built for a housing association, so its mix follows the housing register
// and not what sells. Sageston and Gibbas Way are left out because no
// approval has been seen for either, and Pond Bridge because its drawings
// don't say how many bedrooms each home has.

import type { HouseTypeId } from "../src/engine/types";

export interface ApprovedScheme {
  /** Matches the file name in test-sites/. */
  id: string;
  name: string;
  localAuthority: string;
  siteHa: number;
  /** Every home, flats included. */
  homes: number;
  /** Houses and bungalows only. The engine has one size of bungalow, so 2-bed ones count as that. */
  mix: Partial<Record<HouseTypeId, number>>;
  source: string;
  /** Real floor areas where known, m2: each type's average on this scheme. */
  giaM2?: Partial<Record<HouseTypeId, number>>;
}

export const APPROVED_SCHEMES: ApprovedScheme[] = [
  {
    id: "slade-lane-haverfordwest",
    name: "Slade Lane, Haverfordwest",
    localAuthority: "pembrokeshire",
    siteHa: 4.23,
    homes: 115,
    mix: { "3-bed-semi": 38, "3-bed-detached": 39, "2-bed-semi": 10, "2-bed-terrace": 4, "4-bed-semi": 6, "3-bed-bungalow": 8 },
    source:
      "18/1040/PA as amended by 23/0640/NM (approved Dec 2023), legend on SLAD/15/04/02 Rev C: Lambourne 45 and 5.3.1 8 (3-bed; 30 of the Lambournes are semis and the rest stand alone, from the energy certificates), Milford 6 and Lansdown 18 (3-bed detached), Gainsborough 4 and 4.2.1 10 (2-bed; plots 108-111 are a terrace), 7P4B 6 (4-bed semis), 3.2.1 8 (2-bed bungalows). The rest read off the plan.",
    // Energy certificates, one unbroken run of homes matching this scheme type for type: Lambourne 81, 5.3.1 95, Lansdown 85, Milford 91, Gainsborough 63, 7P4B 120, 3.2.1 66. 4.2.1 is the 82.3 on its drawing.
    giaM2: { "3-bed-semi": 84, "3-bed-detached": 84, "2-bed-semi": 75, "2-bed-terrace": 82, "4-bed-semi": 120, "3-bed-bungalow": 66 },
  },
  {
    id: "beaconing-fields-milford-haven",
    name: "Beaconing Fields, Milford Haven",
    localAuthority: "pembrokeshire",
    siteHa: 4.06,
    homes: 81,
    mix: { "3-bed-bungalow": 39, "3-bed-semi": 24, "3-bed-terrace": 4, "4-bed-detached": 10, "2-bed-terrace": 4 },
    source: "18/0503/PA and 19/0075/NM, schedule on R386 P-01 H. Plots 44-47 are a terrace; the other 24 three-bed houses are semis.",
  },
  {
    id: "nant-y-dderwen-saundersfoot",
    name: "Nant y Dderwen, Saundersfoot",
    localAuthority: "pembrokeshire",
    siteHa: 2.04,
    homes: 47,
    mix: { "3-bed-bungalow": 11, "2-bed-semi": 6, "3-bed-semi": 10, "3-bed-detached": 2, "4-bed-detached": 3, "2-bed-terrace": 4, "3-bed-terrace": 3 },
    source: "NP/25/0614/FUL, National Park committee report recommending approval; no decision notice seen. A revision of NP/23/0168/FUL, approved Feb 2024.",
  },
  {
    id: "fern-rise-neyland",
    name: "Fern Rise, Neyland",
    localAuthority: "pembrokeshire",
    siteHa: 0.51,
    homes: 9,
    mix: { "3-bed-bungalow": 9 },
    source: "04/0235/PA decision notice: 9 residential bungalows and garages.",
  },
];
