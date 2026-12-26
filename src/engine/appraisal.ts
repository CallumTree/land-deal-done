// The money side: turns a finished layout into sales value, build cost and
// what the land is worth. Never places or moves anything.

import { resolveEffectiveHouseMix } from "./mixPlan";
import * as geo from "./geometry";
import { resolveJurisdiction, type ResolvedJurisdiction } from "../rules/jurisdictions";
import { GROUND_RATES } from "../rules/groundRates";
import { groundworksCost } from "./levels";
import { plotWorksPerHome, roadToBuild, ROAD_PER_M } from "../rules/roadRates";
import { areaSalesPerSqm } from "../rules/jurisdictions/priceAreas";
import { forItsSize, USUAL_NEW_HOME_M2 } from "../rules/homeSize";
import { formOf, TYPICAL_SIZE_M2 } from "../rules/soldPrices";
import { BUILD_COST_RISE } from "../rules/today";
import { schemeSizeBandForUnits, isUnsourced, type MarketBand } from "../rules/jurisdictions/types";
import type { ComplianceCheck, CostLine, EngineInputs, EngineOutput, HouseTypeId, LayoutResult, Metrics } from "./types";

type TopologyUsed = Metrics["topologyUsed"];
type ZeroHomesInfo = { cause: Metrics["zeroHomesCause"]; reason: string } | null;
type NonHousingReserve = { percent: number; source: string | null };

/** "240 m² of wall, 1,900 m³ dug, 300 m³ taken away" */
function groundBasis({ wallM2, cutM3, fillM3 }: NonNullable<EngineInputs["groundworks"]>): string {
  const n = (v: number) => (Math.round(v / 10) * 10).toLocaleString("en-GB");
  const spare = cutM3 - fillM3;
  return [wallM2 >= 5 && `${n(wallM2)} m² of wall`, `${n(Math.min(cutM3, fillM3))} m³ moved`, Math.abs(spare) >= 5 && `${n(Math.abs(spare))} m³ ${spare > 0 ? "taken away" : "brought in"}`].filter(Boolean).join(", ");
}

/**
 * Pure appraisal: turns a finished layout into GDV/build-cost/affordable/
 * residual-land-value Metrics. Deliberately separate from the layout
 * geometry that produces `layout` and `compliance` — this function never
 * places a plot, checks a boundary, or decides a topology; it only reads
 * `layout.plots` and the resolved jurisdiction's appraisal figures. Split
 * out of what used to be a single finalize() as a pure refactor (no
 * behaviour change) — see the "typology plug-in" design note this was
 * requested from: this is the seam where a non-housing typology would
 * supply its own appraisal method instead.
 */
function appraise(
  layout: LayoutResult,
  boundaryAreaM2: number,
  inputs: EngineInputs,
  jurisdiction: ResolvedJurisdiction,
  topologyUsed: TopologyUsed = "none",
  zeroHomesInfo: ZeroHomesInfo = null,
  nonHousingReserve: NonHousingReserve = { percent: 0, source: null }
): Metrics {
  const mix: Record<HouseTypeId, number> = {
    "2-bed-terrace": 0,
    "2-bed-semi": 0,
    "2-bed-detached": 0,
    "3-bed-terrace": 0,
    "3-bed-semi": 0,
    "3-bed-detached": 0,
    "3-bed-bungalow": 0,
    "4-bed-terrace": 0,
    "4-bed-semi": 0,
    "4-bed-detached": 0,
    "5-bed-detached": 0,
  };
  let totalGiaM2 = 0;
  for (const p of layout.plots) {
    mix[p.houseType] += 1;
    totalGiaM2 += p.giaM2;
  }
  const totalUnits = layout.plots.length;

  const netAreaM2 = layout.plots.reduce((sum, p) => {
    const footprintArea = geo.area(p.footprintBng) + (p.garageBng ? geo.area(p.garageBng) : 0);
    const gardenArea = p.gardenBng ? geo.area(p.gardenBng) : 0;
    return sum + footprintArea + gardenArea;
  }, 0);

  const netDensityDph = netAreaM2 > 0 ? totalUnits / (netAreaM2 / 10000) : 0;
  const grossDensityDph = boundaryAreaM2 > 0 ? totalUnits / (boundaryAreaM2 / 10000) : 0;

  const schemeSizeBand = schemeSizeBandForUnits(totalUnits);
  const marketBand: MarketBand = inputs.marketBand ?? jurisdiction.localAppraisal?.defaultMarketBand ?? 2;

  const localAppraisal = jurisdiction.localAppraisal;
  const sizeRow = localAppraisal?.bySchemeSize[schemeSizeBand];
  const bandRow = localAppraisal?.byMarketBand[marketBand];

  // Fall back to the (deliberately UNSOURCED) national appraisal
  // placeholders when no local pack is resolved at all — see
  // src/rules/jurisdictions/national.ts for why these are never
  // presented as "real" figures.
  const areaPerSqm = inputs.gdvPerSqm ?? (bandRow ? areaSalesPerSqm(bandRow) : jurisdiction.nationalAppraisal.salesPricePerSqmPlaceholder.value);
  const sold = inputs.gdvPerSqm === undefined ? inputs.soldPerSqm : undefined;
  // The council's costs are from 2024: see rules/today.ts.
  const resolvedBuildCostPerSqm =
    inputs.buildCostPerSqm ?? (sizeRow ? Math.round((sizeRow.buildCostPerSqm.value * BUILD_COST_RISE) / 10) * 10 : jurisdiction.nationalAppraisal.buildCostPerSqmPlaceholder.value);

  // --- Affordable housing % (on-site), by [marketBand][schemeSizeBand] ---
  // `null`/missing in the source table means "off-site financial
  // contribution expected instead of an on-site %" (see pembrokeshire.ts
  // comments) — treated as 0% on-site here, which is honest about what
  // v0 actually delivers (it doesn't model an off-site commuted sum at
  // all yet), not a claim that 0% is the real policy position.
  const affordableEntry = localAppraisal?.affordableHousingPercent[marketBand]?.[schemeSizeBand];
  const affordablePercentOnSite = inputs.affordablePercent ?? affordableEntry?.value ?? 0;
  const affordableUnits = Math.round((totalUnits * affordablePercentOnSite) / 100);
  const openMarketUnits = totalUnits - affordableUnits;

  // Which homes are affordable isn't decided on the plan, so they take an
  // equal share of everything: a money overlay, not a per-plot distinction.
  const marketShare = totalUnits > 0 ? openMarketUnits / totalUnits : 0;

  // Premiums on the council's price for its area (§5.7, §5.10, see
  // pembrokeshire.ts): bungalows sell for more per m² than two-storey homes,
  // and so do sites of 10 or fewer. The source doesn't say how the two
  // combine; adding both on is our own choice. Neither goes on top of sold
  // prices by kind, which hold bungalows and small sites already, and the
  // small-site one doesn't go on a price the user gave.
  const bungalowPremium = localAppraisal && !sold ? localAppraisal.bungalowSalesPremiumPercent.value / 100 : 0;
  const smallSitePremium =
    totalUnits > 0 && totalUnits <= 10 && localAppraisal && !sold && inputs.gdvPerSqm === undefined ? localAppraisal.smallSitePremiumPercent.value / 100 : 0;
  const priceEach: Metrics["priceEach"] = {};
  let valueBeforePremiums = 0;
  let openMarketValue = 0;
  for (const p of layout.plots) {
    const form = formOf(p.houseType);
    // One price per m² is for a home of the usual size, in the usual part of the council. The user's own price is taken as it is.
    const fits = inputs.gdvPerSqm !== undefined ? 1 : (inputs.priceHere ?? 1) * forItsSize(p.giaM2, sold ? (TYPICAL_SIZE_M2[form] ?? USUAL_NEW_HOME_M2) : USUAL_NEW_HOME_M2);
    const value = p.giaM2 * (sold ? sold[form] : areaPerSqm) * fits;
    const price = value * (1 + (p.houseType === "3-bed-bungalow" ? bungalowPremium : 0)) * (1 + smallSitePremium);
    priceEach[p.houseType] = price;
    valueBeforePremiums += value;
    openMarketValue += price;
  }
  const openMarketGdv = openMarketValue * marketShare;

  // Affordable transfer value: social-rent/intermediate tenure split
  // (§5.13) applied to the affordable GIA share, each tenure's transfer
  // value as a % of the resolved jurisdiction's OMV rate. The source's
  // social-rent basis is % of ACG (Acceptable Cost Guidance, a Welsh
  // Government mechanism), not % of OMV — this engine does not have a
  // published ACG rate table, so ACG is approximated here as equal to
  // OMV, a simplification flagged explicitly (see pembrokeshire.ts and
  // the README) rather than silently assumed.
  const socialRentShare = (localAppraisal?.tenureSplitSocialRentPercent.value ?? 100) / 100;
  const intermediateShare = (localAppraisal?.tenureSplitIntermediatePercent.value ?? 0) / 100;
  const affordableAtMarket = valueBeforePremiums * (1 - marketShare);
  const socialRentValue = affordableAtMarket * socialRentShare * ((localAppraisal?.socialRentTransferValuePercentOfAcg.value ?? 0) / 100);
  const intermediateValue = affordableAtMarket * intermediateShare * ((localAppraisal?.intermediateTransferValuePercentOfOmv.value ?? 0) / 100);
  const affordableRevenue = socialRentValue + intermediateValue;

  const gdv = openMarketGdv + affordableRevenue;

  const buildCost = totalGiaM2 * resolvedBuildCostPerSqm;
  // The council's one figure covers roads and everything outside the house.
  // The roads are measured off this layout instead; what's left of the
  // figure pays for drives, gardens, fences and connections.
  const road = roadToBuild(layout.roads, layout.turningHeadsBng?.length ?? 0);
  const roadPerM = inputs.roadCostPerM ?? ROAD_PER_M;
  const roadWorks = road.asRoadM * roadPerM;
  const plotWorksEach = sizeRow ? plotWorksPerHome(sizeRow.externalWorksPerDwelling.value) : 0;
  // Shaping the ground, measured off the levels. The council's figures are for sites that need little of it.
  const groundRates = { ...GROUND_RATES, ...inputs.groundRates };
  const { groundworks } = inputs;
  const ground = groundworks && totalUnits > 0 ? groundworksCost(groundworks, groundRates) : 0;
  const externalWorks = roadWorks + totalUnits * plotWorksEach + ground;
  const suds = totalUnits * (localAppraisal?.sudsPerDwelling.value ?? 0);
  const s106 = totalUnits * (sizeRow?.s106PerDwelling.value ?? 0);
  // Design fees are a % of construction (plot) costs alone, per FVR
  // §5.31 — not of external works, which is a separate line.
  const designFees = buildCost * ((sizeRow?.designFeesPercent.value ?? 0) / 100);
  // Contingency is applied to construction + external/physical
  // infrastructure costs together, matching the worked Appendix E model.
  const contingency = (buildCost + externalWorks) * ((localAppraisal?.contingencyPercent.value ?? jurisdiction.nationalAppraisal.contingencyPercent.value) / 100);
  const marketingPercent =
    totalUnits >= 20
      ? localAppraisal?.marketingPercent20PlusUnits.value
      : localAppraisal?.marketingPercentUnder20Units.value;
  const marketing = openMarketGdv * ((marketingPercent ?? 0) / 100);
  const legal = totalUnits * (localAppraisal?.legalCostPerDwelling.value ?? jurisdiction.nationalAppraisal.legalCostPerDwelling.value);
  const landAcqFeesPercent =
    (localAppraisal?.landAcquisitionFeesPercent.value ?? jurisdiction.nationalAppraisal.landAcquisitionFeesPercent.value) / 100;

  // Finance: a simplified one-off charge at the resolved "all-in" annual
  // rate against the costs incurred before land, rather than a real
  // month-by-month cash-flow model (the source documents' own DVM/RVM
  // models do run a full cash flow — v0 does not). Flagged as a
  // simplification, consistent with the "crude residual" honesty this
  // engine already applies elsewhere.
  const financeRatePercent = sizeRow?.financeRatePercentPA.value ?? 0;
  const extra = totalUnits * (inputs.extraPerHome ?? 0);
  const costsBeforeFinance = buildCost + externalWorks + extra + suds + s106 + designFees + contingency;
  const finance = costsBeforeFinance * (financeRatePercent / 100);

  const totalCostsExclProfitAndLand = costsBeforeFinance + marketing + legal + finance;

  const developerProfitPercent = inputs.profitPercent ?? sizeRow?.developerProfitPercentGDV.value ?? 0;
  const developerProfit = gdv * (developerProfitPercent / 100);

  // Residual land value: GDV minus every cost above minus target profit,
  // then adjusted so that landAcquisitionFeesPercent (a % of the land
  // price actually paid) comes out of the land value itself rather than
  // being double-counted — i.e. rawResidual = landValue × (1 + fee%), so
  // landValue = rawResidual / (1 + fee%).
  const rawResidual = gdv - totalCostsExclProfitAndLand - developerProfit;
  const residualLandValue = rawResidual / (1 + landAcqFeesPercent);

  const each = (n: number) => `£${Math.round(n).toLocaleString("en-GB")} a home`;
  const costLines: CostLine[] = [
    { id: "build", label: "Building the homes", amount: buildCost, basis: `£${Math.round(resolvedBuildCostPerSqm).toLocaleString("en-GB")}/m² on ${Math.round(totalGiaM2).toLocaleString("en-GB")} m²` },
    {
      id: "roads",
      label: "New roads",
      amount: roadWorks,
      basis: roadWorks === 0 ? "None needed" : `${Math.round(road.roadM)} m at £${Math.round(roadPerM).toLocaleString("en-GB")}${road.heads > 0 ? `, and ${road.heads} turning ${road.heads === 1 ? "circle" : "circles"}` : ""}`,
    },
    { id: "externals", label: "Drives, gardens and connections", amount: totalUnits * plotWorksEach, basis: each(plotWorksEach) },
    ...(groundworks && ground >= 500 ? [{ id: "ground" as const, label: "Walls and earth for the slope", amount: ground, basis: groundBasis(groundworks) }] : []),
    ...(extra > 0 ? [{ id: "extra" as const, label: "Anything else", amount: extra, basis: each(inputs.extraPerHome ?? 0) }] : []),
    { id: "drainage", label: "Sustainable drainage", amount: suds, basis: each(localAppraisal?.sudsPerDwelling.value ?? 0) },
    { id: "s106", label: "Section 106 contributions", amount: s106, basis: each(sizeRow?.s106PerDwelling.value ?? 0) },
    { id: "fees", label: "Design and professional fees", amount: designFees, basis: `${sizeRow?.designFeesPercent.value ?? 0}% of build` },
    { id: "contingency", label: "Contingency", amount: contingency, basis: `${localAppraisal?.contingencyPercent.value ?? jurisdiction.nationalAppraisal.contingencyPercent.value}% of build, roads and drives` },
    { id: "marketing", label: "Marketing and selling", amount: marketing, basis: `${marketingPercent ?? 0}% of open-market sales` },
    { id: "legal", label: "Legal costs", amount: legal, basis: each(localAppraisal?.legalCostPerDwelling.value ?? jurisdiction.nationalAppraisal.legalCostPerDwelling.value) },
    { id: "finance", label: "Finance", amount: finance, basis: `${financeRatePercent}% on costs, one year` },
    { id: "profit", label: "Your profit", amount: developerProfit, basis: `${developerProfitPercent}% of sales value` },
    { id: "land-fees", label: "Fees on buying the land", amount: rawResidual - residualLandValue, basis: `${Math.round(landAcqFeesPercent * 1000) / 10}% of land price` },
  ];

  // "Sufficient to encourage a land owner to sell" (FVR §5.38), per net acre of the site.
  const landValueNeeded =
    bandRow && sizeRow && totalUnits > 0
      ? (boundaryAreaM2 / 4046.8564) * sizeRow.netToGrossRatio.value * bandRow.landValuePerNetAcre.value
      : null;

  const affordableValueOverstated = affordableUnits > 0 && (localAppraisal?.acgApproximatedAsOmv ?? true);

  const metrics: Metrics = {
    totalUnits,
    mix,
    netDensityDph,
    grossDensityDph,
    totalGiaM2,
    gdv,
    buildCost,
    developerProfit,
    residualLandValue,
    affordableValue: affordableRevenue,
    costLines,
    priceEach,
    assumptions: { salesPerSqm: totalGiaM2 > 0 ? Math.round(valueBeforePremiums / totalGiaM2) : areaPerSqm, buildPerSqm: resolvedBuildCostPerSqm, affordablePercent: affordablePercentOnSite, profitPercent: developerProfitPercent, roadPerM, ...groundRates },
    landValueNeeded,
    viable: landValueNeeded === null ? null : residualLandValue >= landValueNeeded,
    affordableUnits,
    affordablePercentOnSite,
    localAuthority: jurisdiction.localAuthority,
    marketBand,
    affordableValueOverstated,
    residualLandValueIndicative: true,
    topologyUsed,
    zeroHomesReason: totalUnits === 0 ? (zeroHomesInfo?.reason ?? "No buildable layout could be found for this boundary and entrance.") : null,
    zeroHomesCause: totalUnits === 0 ? (zeroHomesInfo?.cause ?? null) : null,
    mixFrom: resolveEffectiveHouseMix(inputs, jurisdiction).from,
    mixNote: null,
    nonHousingReservePercent: nonHousingReserve.percent,
    nonHousingReserveSource: nonHousingReserve.source,
  };

  return metrics;
}

/**
 * Assembles the final EngineOutput: runs appraise() for Metrics, then adds
 * the appraisal/planning-policy compliance checks whose status depends on
 * those Metrics (appraisal-sourcing, density-minimum, acg-approximation) —
 * these read as appraisal-domain checks, not layout geometry, so they stay
 * alongside appraise() rather than in the geometric compliance list
 * generateLayout.ts builds up before calling this. `compliance` coming in
 * already holds every geometric/placement check (ndss-gia, garden-depth,
 * back-to-back, turning-head, etc.) from the layout-generation step —
 * nothing about that list changes here, these three are only appended.
 */
export function finalize(
  layout: LayoutResult,
  compliance: ComplianceCheck[],
  boundaryAreaM2: number,
  inputs: EngineInputs,
  jurisdiction: ResolvedJurisdiction,
  topologyUsed: TopologyUsed = "none",
  zeroHomesInfo: ZeroHomesInfo = null,
  nonHousingReserve: NonHousingReserve = { percent: 0, source: null },
  mixNote: string | null = null
): EngineOutput {
  const metrics = { ...appraise(layout, boundaryAreaM2, inputs, jurisdiction, topologyUsed, zeroHomesInfo, nonHousingReserve), mixNote };

  const localAppraisal = jurisdiction.localAppraisal;
  const schemeSizeBand = schemeSizeBandForUnits(metrics.totalUnits);
  const marketBand = metrics.marketBand;
  const grossDensityDph = metrics.grossDensityDph;
  const affordableUnits = metrics.affordableUnits;
  const affordableValueOverstated = metrics.affordableValueOverstated;

  compliance.push({
    id: "appraisal-sourcing",
    label: "Appraisal inputs sourcing",
    status: localAppraisal && !isUnsourced(jurisdiction.nationalAppraisal.salesPricePerSqmPlaceholder) ? "pass" : localAppraisal ? "pass" : "warn",
    ruleRef: localAppraisal
      ? `Resolved local pack: ${localAppraisal.councilName}`
      : "No local appraisal pack resolved for this localAuthority — falling back to national UNSOURCED placeholders",
    detail: localAppraisal
      ? `GDV/build-cost/land-value figures sourced from the resolved jurisdiction's local pack (scheme-size band "${schemeSizeBand}", market band ${marketBand}).`
      : `No local pack found for "${jurisdiction.localAuthority}" — GDV £${jurisdiction.nationalAppraisal.salesPricePerSqmPlaceholder.value}/m² and build cost £${jurisdiction.nationalAppraisal.buildCostPerSqmPlaceholder.value}/m² are UNSOURCED national placeholders, not real figures for this site.`,
  });

  if (jurisdiction.localPlanning) {
    const localPlanning = jurisdiction.localPlanning;
    const boundaryAreaHa = boundaryAreaM2 / 10000;
    const appliesAboveHa = localPlanning.densityAppliesAboveHectares.value;
    if (boundaryAreaHa < appliesAboveHa) {
      compliance.push({
        id: "density-minimum",
        label: "Minimum gross density",
        status: "pass",
        ruleRef: localPlanning.densityAppliesAboveHectares.source,
        detail: `Site is ${boundaryAreaHa.toFixed(2)}ha — below ${localPlanning.councilName}'s ${appliesAboveHa}ha threshold for its minimum-density policy to apply.`,
      });
    } else if (!inputs.settlementTier) {
      // No UI control asks the user for this, and no settlement-tier
      // lookup exists in the engine yet (see types.ts's doc comment on
      // settlementTier — a cheap one would read the Built-Up Area field
      // postcodes.io already returns for a postcode-searched site, not
      // built yet). Rather than skip the rule entirely (a silent pass by
      // omission) or warn every single user who hasn't set a tier (most
      // haven't, and most layouts clear the lower tier anyway), check
      // against the LOWEST minimum this council has — the one that
      // can never be wrong in the "too lenient" direction — and say so
      // plainly in the detail. A genuinely under-density layout still
      // warns; a typical one just gets a quiet pass.
      const [fallbackTier, fallbackRule] = Object.entries(localPlanning.minGrossDensityDphByTier).sort(
        (a, b) => a[1].value - b[1].value
      )[0];
      const higherTiers = Object.entries(localPlanning.minGrossDensityDphByTier)
        .filter(([tier]) => tier !== fallbackTier)
        .map(([tier, d]) => `${d.value} dph in "${tier}"`)
        .join(", ");
      const meetsFallback = grossDensityDph >= fallbackRule.value;
      compliance.push({
        id: "density-minimum",
        label: "Minimum gross density",
        status: meetsFallback ? "pass" : "warn",
        ruleRef: fallbackRule.source,
        detail: meetsFallback
          ? `This layout is ${grossDensityDph.toFixed(1)} dwellings/hectare gross — meets ${localPlanning.councilName}'s baseline minimum of ${fallbackRule.value} dwellings/hectare (settlement type not specified; a higher minimum may apply instead — ${higherTiers}).`
          : `This layout is ${grossDensityDph.toFixed(1)} dwellings/hectare gross — below ${localPlanning.councilName}'s baseline minimum of ${fallbackRule.value} dwellings/hectare, the lowest tier that could apply (settlement type not specified; ${higherTiers} could require even more).`,
      });
    } else {
      const tierRule = localPlanning.minGrossDensityDphByTier[inputs.settlementTier];
      if (!tierRule) {
        compliance.push({
          id: "density-minimum",
          label: "Minimum gross density",
          status: "warn",
          ruleRef: `${localPlanning.councilName} minimum-density policy`,
          detail: `Settlement tier "${inputs.settlementTier}" isn't one ${localPlanning.councilName} has a minimum-density figure for (known tiers: ${Object.keys(localPlanning.minGrossDensityDphByTier).join(", ")}) — density policy not checked.`,
        });
      } else {
        const meetsMinimum = grossDensityDph >= tierRule.value;
        compliance.push({
          id: "density-minimum",
          label: "Minimum gross density",
          status: meetsMinimum ? "pass" : "warn",
          ruleRef: tierRule.source,
          detail: meetsMinimum
            ? `This layout is ${grossDensityDph.toFixed(1)} dwellings/hectare gross — meets ${localPlanning.councilName}'s minimum of ${tierRule.value} dwellings/hectare for "${inputs.settlementTier}".`
            : `This layout is ${grossDensityDph.toFixed(1)} dwellings/hectare gross — below ${localPlanning.councilName}'s minimum of ${tierRule.value} dwellings/hectare for "${inputs.settlementTier}".`,
        });
      }
    }
  }

  if (affordableUnits > 0) {
    compliance.push({
      id: "acg-approximation",
      label: "Affordable-housing transfer value basis",
      status: affordableValueOverstated ? "warn" : "pass",
      ruleRef: localAppraisal?.acgApproximationNote.source ?? "n/a",
      detail: affordableValueOverstated
        ? (localAppraisal?.acgApproximationNote.value ??
          "ACG approximated as OMV — affordable-housing-derived GDV, developer profit and residual land value are OVERSTATED.")
        : "Social-rent transfer value uses a published ACG rate, not an OMV approximation.",
    });
  }

  return { layout, metrics, compliance };
}

/**
 * The same layout with different money assumptions. Prices never change a
 * layout, so the app reprices what is on screen instead of designing the
 * site again.
 */
export function reprice(output: EngineOutput, boundaryAreaM2: number, inputs: EngineInputs): Metrics {
  const { topologyUsed, zeroHomesReason, zeroHomesCause, nonHousingReservePercent, nonHousingReserveSource, mixNote, mixFrom } = output.metrics;
  const zero = zeroHomesReason ? { reason: zeroHomesReason, cause: zeroHomesCause } : null;
  const reserve = { percent: nonHousingReservePercent, source: nonHousingReserveSource };
  return { ...appraise(output.layout, boundaryAreaM2, inputs, resolveJurisdiction(inputs.localAuthority), topologyUsed, zero, reserve), mixNote, mixFrom };
}
