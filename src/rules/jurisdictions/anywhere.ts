// The money figures for any council but Pembrokeshire, whose own report we
// hold in full. Best first: the council's own study, then its region, then what
// the government uses for the whole country. Never another council's.

import { COUNCIL_ASKS, MAJOR_HOMES, MAJOR_SOURCE, shareAskedFor, type CouncilAsks } from "../councilAsks";
import { localHomes, LOCAL_HOMES_SOURCE } from "../localHomes";
import type { CostAt } from "../buildCost";
import { usualCosts } from "../regionCosts";
import { NEW_HOME_PRICES } from "../salePrices";
import { SCHEME_SIZE_BANDS, type LocalAppraisalDefaults, type SchemeSizeAppraisalRow, type SchemeSizeBand, type Sourced } from "./types";

const s = <T>(value: T, source: string): Sourced<T> => ({ value, source });

/** Table 1 of its guidelines, published March 2026 for valuing housing land across England. */
const GOVERNMENT = "The government’s own model of housing land values across England, 2023";
const OURS = "unsourced default";

/** Which region a council is in. Null = we couldn't tell which council it is. */
export const regionOf = (code: string): string | null => NEW_HOME_PRICES[code]?.[4] ?? (/^S/.test(code) ? "Scotland" : /^W/.test(code) ? "Wales" : null);

/**
 * What councils ask for besides affordable homes: schools, open space, roads.
 * In 2018 to 2019, £1.27bn of it was agreed in England alongside 44,416
 * affordable homes. Where one home in four or five is affordable, that's
 * £5,700 to £7,200 a home then, and about £9,000 at today's prices. It varies
 * more than any other figure here, so the land value range allows for it.
 */
const CONTRIBUTIONS = s(9000, "Approximated from what councils in England agreed in 2018 to 2019 (government study of developer contributions), at today’s prices. Councils’ own studies run from £4,000 to £20,000 a home");
const FEW_HOMES = s(2500, OURS);

const few = (band: SchemeSizeBand) => band === "1" || band === "2-5" || band === "6-9";

/** The council's own building costs at the sizes studies test, and the region's where it has none. */
function buildCosts(region: string | null, study: CouncilAsks["study"]): CostAt[] {
  const usual = usualCosts(region);
  if (!study?.build) return usual;
  const own = (homes: number, perSqm: number): CostAt => ({ homes, perSqm, from: study.from, source: study.source });
  const { upTo50, over50 } = study.build;
  const smaller = usual.filter((c) => c.homes < (upTo50 === undefined ? 50 : MAJOR_HOMES));
  return [...smaller, ...(upTo50 === undefined ? [] : [own(14, upTo50), own(30, upTo50)]), own(75, over50)];
}

export function packFor(code: string): LocalAppraisalDefaults {
  const region = regionOf(code);
  const held = COUNCIL_ASKS[code];
  const study = held?.study;
  /** The council's own share, or the government's. */
  const percent = (which: keyof NonNullable<NonNullable<typeof study>["percents"]>, government: number) => (study?.percents ? s(study.percents[which], study.source) : s(government, GOVERNMENT));
  const row = (band: SchemeSizeBand): SchemeSizeAppraisalRow => {
    return {
      designFeesPercent: percent("fees", 8),
      financeRatePercentPA: percent("finance", 7),
      developerProfitPercentGDV: percent("profit", 17.5),
      externalWorksPerDwelling: s(18000, "What two councils’ studies allow, 2024. Two others allow 10% to 15% of building costs, which comes to much the same"),
      s106PerDwelling: few(band) ? FEW_HOMES : study?.s106PerHome === undefined ? CONTRIBUTIONS : s(study.s106PerHome, study.source),
      netToGrossRatio: few(band) ? s(0.9, OURS) : s(0.8, GOVERNMENT),
    };
  };
  const homes = localHomes(code, region);
  const bedrooms = (beds: number) => Object.entries(homes?.mix ?? {}).reduce((sum, [type, n]) => sum + (type.startsWith(`${beds}-bed`) && !type.endsWith("bungalow") ? n : 0), 0);
  const all = [2, 3, 4, 5].reduce((sum, b) => sum + bedrooms(b), 0);
  const share = (beds: number, otherwise: number) => (all > 0 ? s(Math.round((bedrooms(beds) / all) * 1000) / 10, LOCAL_HOMES_SOURCE) : s(otherwise, OURS));
  return {
    councilName: NEW_HOME_PRICES[code]?.[0] ?? "This council",
    bySchemeSize: Object.fromEntries(SCHEME_SIZE_BANDS.map((b) => [b, row(b)])) as Record<SchemeSizeBand, SchemeSizeAppraisalRow>,
    buildCosts: buildCosts(region, study),
    byMarketBand: null,
    affordableHousingPercent: (n) => {
      const asked = shareAskedFor(code, n);
      return s(asked ?? 0, asked === null ? OURS : (held?.source ?? MAJOR_SOURCE));
    },
    landValuePerNetAcre: study?.landPerNetAcre === undefined ? null : s(study.landPerNetAcre, study.source),
    cilPerSqm: study?.cilPerSqm === undefined ? s(0, OURS) : s(study.cilPerSqm, study.source),
    affordableProfitPercent: s(6, "What two councils’ own studies in England allow, 2024 to 2025"),
    contingencyPercent: percent("contingency", 5),
    marketingPercentUnder20Units: percent("marketing", 3),
    marketingPercent20PlusUnits: percent("marketing", 3),
    legalCostPerDwelling: study?.legalPerHome === undefined ? s(1000, GOVERNMENT) : s(study.legalPerHome, study.source),
    sudsPerDwelling: s(1500, "What two councils’ studies allow, 2024"),
    landAcquisitionFeesPercent: s(1.75, GOVERNMENT),
    // Neither is used with sold prices, which hold bungalows and small sites already.
    bungalowSalesPremiumPercent: s(0, OURS),
    smallSitePremiumPercent: s(0, OURS),
    socialRentTransferValuePercentOfAcg: study?.rentedWorth !== undefined ? s(study.rentedWorth, study.source) : s(53, "Between what two councils’ studies allow: 52% and 55%"),
    intermediateTransferValuePercentOfOmv: s(70, "What two councils’ studies both allow"),
    tenureSplitSocialRentPercent: s(75, "What two councils’ studies both allow"),
    tenureSplitIntermediatePercent: s(25, "What two councils’ studies both allow"),
    defaultMarketBand: 2,
    defaultAutoSizeMixPercent: { Small: share(2, 33.3), Medium: share(3, 44.4), Large: share(4, 22.3), XL: share(5, 0) },
    acgApproximatedAsOmv: false,
    acgApproximationNote: s("Taken as a share of market value directly.", GOVERNMENT),
  };
}
