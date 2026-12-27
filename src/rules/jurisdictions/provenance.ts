// Flattens a resolved jurisdiction's appraisal figures (for a given scheme-
// size band and market band) into a UI-friendly list: label, value, unit,
// provenance classification (sourced/approximated/unsourced) and the
// source citation to reveal on click. Pure data — no React/DOM — so it's
// safe to import from either a server or client component.

import { affordableShareFor } from "../../engine/appraisal";
import { homeGiaM2 } from "../../engine/rules";
import { COUNCIL_ASKS } from "../councilAsks";
import { builtNearby } from "./builtNearby";
import { plotWorksPerHome, ROAD_PER_M, ROAD_RATE_SOURCE, USUAL_ROAD_M_PER_HOME } from "../roadRates";
import { SOLD_PRICE_SOURCE, type SoldPrices } from "../soldPrices";
import { BUILD_COST_RISE_SOURCE, buildCostRiseSource, buildCostToday, ROAD_COST_RISE_SOURCE } from "../today";
import { WHERE_TO } from "../wherePrices";
import { AREA_PRICE_RISE_SOURCE, areaSalesPerSqm } from "./priceAreas";
import { classifySource, schemeSizeBandForUnits, type MarketBand } from "./types";
import type { ResolvedJurisdiction } from "./index";

export interface ProvenanceEntry {
  id: string;
  label: string;
  valueDisplay: string;
  classification: ReturnType<typeof classifySource>;
  source: string;
  /** How a figure from an older source was brought up to date. */
  updated?: string;
}

export function appraisalProvenance(
  jurisdiction: ResolvedJurisdiction,
  homes: number,
  marketBand: MarketBand,
  /** Set outside the councils whose own prices we hold. */
  sold: SoldPrices | null = null,
  /** How prices right here compare with those, as a multiplier. */
  here = 1
): ProvenanceEntry[] {
  const local = jurisdiction.localAppraisal;
  const national = jurisdiction.nationalAppraisal;
  const entries: ProvenanceEntry[] = [];

  const push = (id: string, label: string, valueDisplay: string, source: string, updated?: string) => {
    entries.push({ id, label, valueDisplay, classification: classifySource(source), source, ...(updated && { updated }) });
  };

  if (local) {
    const sizeRow = local.bySchemeSize[schemeSizeBandForUnits(homes)];
    const bandRow = local.byMarketBand?.[marketBand];
    if (sold) push("sales-price", "Homes sell for", `£${Math.round(sold.perM2.detached).toLocaleString()}/m² detached, £${Math.round(sold.perM2.semi).toLocaleString()} semi, £${Math.round(sold.perM2.terrace).toLocaleString()} terraced`, SOLD_PRICE_SOURCE);
    else if (bandRow) push("sales-price", "Homes sell for", `£${areaSalesPerSqm(bandRow).toLocaleString()}/m²`, `£${bandRow.salesPricePerSqm.value.toLocaleString()} in ${bandRow.salesPricePerSqm.source}`, AREA_PRICE_RISE_SOURCE);
    if (here !== 1) push("price-here", "Where in the council", `${here > 1 ? "+" : "−"}${Math.abs(Math.round((here - 1) * 100))}%`, `HM Land Registry sales to ${WHERE_TO}, by postcode sector`);
    push("price-size", "Bigger homes sell for less per m²", "14% less at twice the size", "71 groups of new homes sold on the same estates, 2017 to 2026 (HM Land Registry sales, energy certificate floor areas)");
    const land = bandRow?.landValuePerNetAcre ?? local.landValuePerNetAcre;
    if (land) push("land-value", "What a landowner needs", `£${land.value.toLocaleString()} a net acre`, land.source);
    push("build-cost", "Building costs", `£${buildCostToday(sizeRow.buildCostPerSqm.value, sizeRow.buildCostFrom).toLocaleString()}/m²`, `£${sizeRow.buildCostPerSqm.value.toLocaleString()} in ${sizeRow.buildCostPerSqm.source}`, buildCostRiseSource(sizeRow.buildCostFrom));
    push("design-fees", "Design and professional fees", `${sizeRow.designFeesPercent.value}% of building costs`, sizeRow.designFeesPercent.source);
    push("finance-rate", "Finance", `${sizeRow.financeRatePercentPA.value}% a year`, sizeRow.financeRatePercentPA.source);
    push("profit", "Target profit", `${sizeRow.developerProfitPercentGDV.value}% of ${local.affordableProfitPercent ? "open-market sales" : "sales"}`, sizeRow.developerProfitPercentGDV.source);
    if (local.affordableProfitPercent) push("affordable-profit", "Profit on affordable homes", `${local.affordableProfitPercent.value}%`, local.affordableProfitPercent.source);
    push("roads", "New roads", `£${ROAD_PER_M.toLocaleString()} a metre`, ROAD_RATE_SOURCE, ROAD_COST_RISE_SOURCE);
    push(
      "external-works",
      "Drives, gardens and connections",
      `£${Math.round(plotWorksPerHome(sizeRow.externalWorksPerDwelling.value)).toLocaleString()} a home`,
      `Approximated: £${sizeRow.externalWorksPerDwelling.value.toLocaleString()} a home for all external works, less a usual ${USUAL_ROAD_M_PER_HOME} m of road, which is priced off the layout instead. ${sizeRow.externalWorksPerDwelling.source}`,
      BUILD_COST_RISE_SOURCE
    );
    push("s106", "Section 106 contributions", `£${sizeRow.s106PerDwelling.value.toLocaleString()} a home`, sizeRow.s106PerDwelling.source);
    if (local.cilPerSqm && local.cilPerSqm.value > 0) push("cil", "Community Infrastructure Levy", `£${local.cilPerSqm.value}/m² of open-market homes`, local.cilPerSqm.source);
    push("suds", "Sustainable drainage", `£${local.sudsPerDwelling.value.toLocaleString()} a home`, local.sudsPerDwelling.source);
    push("contingency", "Contingency", `${local.contingencyPercent.value}%`, local.contingencyPercent.source);
    push("legal", "Legal costs", `£${local.legalCostPerDwelling.value.toLocaleString()} a home`, local.legalCostPerDwelling.source);
    push(
      "marketing",
      "Marketing and selling",
      local.marketingPercentUnder20Units.value === local.marketingPercent20PlusUnits.value ? `${local.marketingPercent20PlusUnits.value}%` : `${local.marketingPercentUnder20Units.value}% under 20 homes, ${local.marketingPercent20PlusUnits.value}% from 20`,
      local.marketingPercentUnder20Units.source
    );
    push("land-fees", "Fees on buying the land", `${local.landAcquisitionFeesPercent.value}% of price`, local.landAcquisitionFeesPercent.source);
    push(
      "home-sizes",
      "Home sizes",
      `3-bed semi ${homeGiaM2("3-bed-semi", {}, jurisdiction.localAuthority)} m²`,
      builtNearby(jurisdiction.localAuthority)?.source ?? "Nationally Described Space Standard"
    );
    if (!sold) {
      push("bungalow-premium", "Bungalows sell for", `${local.bungalowSalesPremiumPercent.value}% more`, local.bungalowSalesPremiumPercent.source);
      push("small-site-premium", "Sites of 10 homes or fewer sell for", `${local.smallSitePremiumPercent.value}% more`, local.smallSitePremiumPercent.source);
    }
    push(
      "social-rent-transfer",
      "Social rented homes are worth",
      `${local.socialRentTransferValuePercentOfAcg.value}% of market value`,
      // The 55% split itself is sourced (FVR §5.11), but what "ACG" MEANS
      // here is approximated (ACG≈OMV) — surface the approximation text
      // so classifySource's "approximat" check actually fires, and so
      // clicking this row explains the flag rather than just citing §5.11.
      local.acgApproximatedAsOmv
        ? `${local.socialRentTransferValuePercentOfAcg.source}. ${local.acgApproximationNote.value}`
        : local.socialRentTransferValuePercentOfAcg.source
    );
    push("intermediate-transfer", "Part-ownership homes are worth", `${local.intermediateTransferValuePercentOfOmv.value}% of market value`, local.intermediateTransferValuePercentOfOmv.source);
    push(
      "tenure-split",
      "Affordable homes: social rent, part-ownership",
      `${local.tenureSplitSocialRentPercent.value}%, ${local.tenureSplitIntermediatePercent.value}%`,
      local.tenureSplitSocialRentPercent.source
    );
    const affordableEntry = affordableShareFor(local, marketBand, homes);
    const asks = COUNCIL_ASKS[jurisdiction.localAuthority]?.asks;
    push(
      "affordable-percent",
      "Affordable homes on site",
      asks && asks.length > 1 ? asks.map((a) => `${a.steps[a.steps.length - 1][1]}% ${a.where}`).join(", ") : affordableEntry ? `${affordableEntry.value}%` : "None: a payment instead",
      COUNCIL_ASKS[jurisdiction.localAuthority]?.source ?? affordableEntry?.source ?? "FVR §1.6/§4.21/§7.3 — sites under 10 dwellings generally make an off-site contribution instead of an on-site %"
    );
  } else {
    push("sales-price", "Open-market sales price", `£${national.salesPricePerSqmPlaceholder.value.toLocaleString()}/m²`, national.salesPricePerSqmPlaceholder.source);
    push("build-cost", "Build cost", `£${national.buildCostPerSqmPlaceholder.value.toLocaleString()}/m²`, national.buildCostPerSqmPlaceholder.source);
    push("land-value", "Benchmark land value", `£${national.landValuePerNetAcrePlaceholder.value.toLocaleString()}/net acre`, national.landValuePerNetAcrePlaceholder.source);
    push("contingency", "Contingency", `${national.contingencyPercent.value}%`, national.contingencyPercent.source);
    push("legal", "Legal costs", `£${national.legalCostPerDwelling.value.toLocaleString()}/dwelling`, national.legalCostPerDwelling.source);
    push("land-fees", "Land acquisition fees", `${national.landAcquisitionFeesPercent.value}% + LTT`, national.landAcquisitionFeesPercent.source);
  }

  return entries;
}

export function planningProvenance(jurisdiction: ResolvedJurisdiction): ProvenanceEntry[] {
  const entries: ProvenanceEntry[] = [];
  const push = (id: string, label: string, valueDisplay: string, source: string) => {
    entries.push({ id, label, valueDisplay, classification: classifySource(source), source });
  };

  const np = jurisdiction.nationalPlanning;
  push("back-to-back", "Between backs of homes", `${np.backToBackM.value}m`, np.backToBackM.source);
  push("garden-depth", "Garden depth, at least", `${np.minGardenDepthM.value}m`, np.minGardenDepthM.source);
  push("road-width", "Road width", `${np.roadWidthM.value}m`, np.roadWidthM.source);
  push("turning-head", "Turning circle", `${np.turningHeadDiameterM.value}m`, np.turningHeadDiameterM.source);
  push("fire-access", "Fire engine reach", `${np.maxFireAccessDistanceM.value}m`, np.maxFireAccessDistanceM.source);
  push("parking", "Parking spaces a home", `${np.parkingSpacesPerUnit.value}`, np.parkingSpacesPerUnit.source);

  if (jurisdiction.localPlanning) {
    const lp = jurisdiction.localPlanning;
    for (const [tier, d] of Object.entries(lp.minGrossDensityDphByTier)) {
      push(`density-${tier}`, `Homes per hectare, at least (${tier === "other" ? "outside towns" : tier})`, `${d.value}`, d.source);
    }
    if (lp.emergingMinGrossDensityDphByTier) {
      for (const [tier, d] of Object.entries(lp.emergingMinGrossDensityDphByTier)) {
        push(`density-emerging-${tier}`, `Min gross density (${tier}) — EMERGING, not used`, `${d.value} dph`, d.source);
      }
    }
    push("lifetime-homes", "Lifetime Homes %", `${lp.lifetimeHomesPercent.value}% on sites of ${lp.lifetimeHomesAppliesAboveUnits.value}+ units`, lp.lifetimeHomesPercent.source);
    if (lp.garageInsideWidthM) push("garage-width", "Width inside a single garage", `${lp.garageInsideWidthM.value}m`, lp.garageInsideWidthM.source);
    push("ndss-status", "NDSS status locally", lp.ndssStatus.value, lp.ndssStatus.source);
    push("plan-status", "Local plan status", lp.planStatus.value, lp.planStatus.source);
  }

  return entries;
}
