// The money side: turns a finished layout into sales value, build cost and
// what the land is worth. Never places or moves anything.

import { resolveEffectiveHouseMix } from "./mixPlan";
import * as geo from "./geometry";
import { resolveJurisdiction, type ResolvedJurisdiction } from "../rules/jurisdictions";
import { GROUND_RATES } from "../rules/groundRates";
import { plotWorksPerHome, roadToBuild, ROAD_PER_M } from "../rules/roadRates";
import { areaSalesPerSqm } from "../rules/jurisdictions/priceAreas";
import { forItsSize, USUAL_NEW_HOME_M2 } from "../rules/homeSize";
import { formOf, TYPICAL_SIZE_M2 } from "../rules/soldPrices";
import { buildCostToday } from "../rules/today";
import { schemeSizeBandForUnits, isUnsourced, type LocalAppraisalDefaults, type MarketBand, type Sourced } from "../rules/jurisdictions/types";
import type { ComplianceCheck, CostLine, EngineInputs, EngineOutput, HouseTypeId, LayoutResult, Metrics, OtherRates } from "./types";

/** The share of affordable homes a scheme this size is asked for. Null = the council's evidence expects a payment instead. */
export function affordableShareFor(local: LocalAppraisalDefaults, band: MarketBand, homes: number): Sourced<number> | null {
  const by = local.affordableHousingPercent;
  return typeof by === "function" ? by(homes) : (by[band]?.[schemeSizeBandForUnits(homes)] ?? null);
}

type TopologyUsed = Metrics["topologyUsed"];
type ZeroHomesInfo = { cause: Metrics["zeroHomesCause"]; reason: string } | null;
type NonHousingReserve = { percent: number; source: string | null };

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
  const bandRow = localAppraisal?.byMarketBand?.[marketBand];

  // Fall back to the (deliberately UNSOURCED) national appraisal
  // placeholders when no local pack is resolved at all — see
  // src/rules/jurisdictions/national.ts for why these are never
  // presented as "real" figures.
  const areaPerSqm = bandRow ? areaSalesPerSqm(bandRow) : jurisdiction.nationalAppraisal.salesPricePerSqmPlaceholder.value;
  const sold = inputs.soldPerSqm;
  // Costs are from whenever the study was: see rules/today.ts.
  const resolvedBuildCostPerSqm =
    inputs.buildCostPerSqm ?? (sizeRow ? buildCostToday(sizeRow.buildCostPerSqm.value, sizeRow.buildCostFrom) : jurisdiction.nationalAppraisal.buildCostPerSqmPlaceholder.value);

  // --- Affordable housing % (on-site), by [marketBand][schemeSizeBand] ---
  // `null`/missing in the source table means "off-site financial
  // contribution expected instead of an on-site %" (see pembrokeshire.ts
  // comments) — treated as 0% on-site here, which is honest about what
  // v0 actually delivers (it doesn't model an off-site commuted sum at
  // all yet), not a claim that 0% is the real policy position.
  const affordableEntry = localAppraisal && affordableShareFor(localAppraisal, marketBand, totalUnits);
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
  // prices by kind, which hold bungalows and small sites already.
  const bungalowPremium = localAppraisal && !sold ? localAppraisal.bungalowSalesPremiumPercent.value / 100 : 0;
  const smallSitePremium = totalUnits > 0 && totalUnits <= 10 && localAppraisal && !sold ? localAppraisal.smallSitePremiumPercent.value / 100 : 0;
  const priceEach: Metrics["priceEach"] = {};
  let valueBeforePremiums = 0;
  let openMarketValue = 0;
  for (const p of layout.plots) {
    const form = formOf(p.houseType);
    // One price per m² is for a home of the usual size, in the usual part of the council.
    const fits = (inputs.priceHere ?? 1) * forItsSize(p.giaM2, sold ? (TYPICAL_SIZE_M2[form] ?? USUAL_NEW_HOME_M2) : USUAL_NEW_HOME_M2);
    const value = p.giaM2 * (sold ? sold[form] : areaPerSqm) * fits;
    const price = value * (1 + (p.houseType === "3-bed-bungalow" ? bungalowPremium : 0)) * (1 + smallSitePremium);
    priceEach[p.houseType] = price;
    valueBeforePremiums += value;
    openMarketValue += price;
  }
  // The user's own price is the average over every m² sold, so the area times
  // the price is always the sales. Which homes are dearer stays as it was.
  const toTheirs = inputs.gdvPerSqm !== undefined && openMarketValue > 0 ? (inputs.gdvPerSqm * totalGiaM2) / openMarketValue : 1;
  for (const type of Object.keys(priceEach) as HouseTypeId[]) priceEach[type]! *= toTheirs;
  valueBeforePremiums *= toTheirs;
  openMarketValue *= toTheirs;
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

  // The council's own rates, unless the user has put in theirs.
  const rates: OtherRates = {
    // The council's one figure covers roads and everything outside the house.
    // The roads are measured off this layout instead; what's left of the
    // figure pays for drives, gardens, fences and connections.
    plotWorksPerHome: sizeRow ? plotWorksPerHome(sizeRow.externalWorksPerDwelling.value) : 0,
    drainagePerHome: localAppraisal?.sudsPerDwelling.value ?? 0,
    s106PerHome: sizeRow?.s106PerDwelling.value ?? 0,
    cilPerSqm: localAppraisal?.cilPerSqm?.value ?? 0,
    designFeesPercent: sizeRow?.designFeesPercent.value ?? 0,
    contingencyPercent: localAppraisal?.contingencyPercent.value ?? jurisdiction.nationalAppraisal.contingencyPercent.value,
    marketingPercent: (totalUnits >= 20 ? localAppraisal?.marketingPercent20PlusUnits.value : localAppraisal?.marketingPercentUnder20Units.value) ?? 0,
    legalPerHome: localAppraisal?.legalCostPerDwelling.value ?? jurisdiction.nationalAppraisal.legalCostPerDwelling.value,
    financePercent: sizeRow?.financeRatePercentPA.value ?? 0,
    landFeesPercent: localAppraisal?.landAcquisitionFeesPercent.value ?? jurisdiction.nationalAppraisal.landAcquisitionFeesPercent.value,
    ...inputs.otherRates,
  };
  const roadPerM = inputs.roadCostPerM ?? ROAD_PER_M;
  const extraPerHome = inputs.extraPerHome ?? 0;
  const groundRates = { ...GROUND_RATES, ...inputs.groundRates };
  // Affordable homes are as good as sold before they're built, so studies in
  // England allow less profit on them. Shown as one figure across all sales.
  const onSales = sizeRow?.developerProfitPercentGDV.value ?? 0;
  const onAffordable = localAppraisal?.affordableProfitPercent?.value ?? onSales;
  const profitPercent = inputs.profitPercent ?? (gdv > 0 && onAffordable !== onSales ? Math.round(((openMarketGdv * onSales + affordableRevenue * onAffordable) / gdv) * 10) / 10 : onSales);

  const line = (id: CostLine["id"], label: string, quantity: number, per: Exclude<CostLine["per"], "%">, rate: number): CostLine => ({ id, label, quantity, per, rate, amount: quantity * rate });
  const share = (id: CostLine["id"], label: string, quantity: number, of: string, rate: number): CostLine => ({ id, label, quantity, per: "%", rate, of, amount: (quantity * rate) / 100 });
  const sum = (lines: CostLine[]) => lines.reduce((t, l) => t + l.amount, 0);

  const build = line("build", "Building the homes", totalGiaM2, "m²", resolvedBuildCostPerSqm);
  const road = roadToBuild(layout.roads, layout.turningHeadsBng?.length ?? 0);
  // Shaping the ground, measured off the levels. The council's figures are for sites that need little of it.
  const { wallM2, cutM3, fillM3 } = (totalUnits > 0 && inputs.groundworks) || { wallM2: 0, cutM3: 0, fillM3: 0 };
  const spare = cutM3 - fillM3;
  const outside = [
    line("roads", road.heads > 0 ? "New roads and turning circles" : "New roads", road.asRoadM, "m", roadPerM),
    line("externals", "Drives, gardens and connections", totalUnits, "home", rates.plotWorksPerHome),
    line("walls", "Retaining walls", wallM2, "m²", groundRates.wallPerSqm),
    line("earth", "Earth moved on site", Math.min(cutM3, fillM3), "m³", groundRates.earthPerM3),
    line("away", spare >= 0 ? "Earth taken away" : "Earth brought in", Math.abs(spare), "m³", groundRates.awayPerM3),
  ];
  const drainage = line("drainage", "Sustainable drainage", totalUnits, "home", rates.drainagePerHome);
  const s106 = line("s106", "Section 106", totalUnits, "home", rates.s106PerHome);
  const cil = line("cil", "Community Infrastructure Levy", totalGiaM2 * marketShare, "m²", rates.cilPerSqm);
  const extra = line("extra", "Extras", totalUnits, "home", extraPerHome);
  // Design fees are a % of building the homes alone, per FVR §5.31, and
  // contingency of that and everything outside, matching its Appendix E model.
  const fees = share("fees", "Design and professional fees", build.amount, "building", rates.designFeesPercent);
  const contingency = share("contingency", "Contingency", build.amount + sum(outside), "building, roads and outside", rates.contingencyPercent);
  const marketing = share("marketing", "Marketing and selling", openMarketGdv, "open-market sales", rates.marketingPercent);
  const legal = line("legal", "Legal costs", totalUnits, "home", rates.legalPerHome);
  // One year's interest on the costs before land, not a month-by-month cash
  // flow (the source documents' own models do run one).
  const beforeFinance = [build, ...outside, drainage, s106, cil, extra, fees, contingency];
  const finance = share("finance", "Finance for a year", sum(beforeFinance), "costs", rates.financePercent);
  const profit = share("profit", "Profit", gdv, "sales", profitPercent);

  // Land value: sales minus every cost above minus target profit. The fees on
  // buying the land are a % of the price really paid, so they come out of it:
  // what's left = land value × (1 + fee%).
  const left = gdv - sum([...beforeFinance, marketing, legal, finance, profit]);
  const residualLandValue = left / (1 + rates.landFeesPercent / 100);
  const landFees = share("land-fees", "Fees on buying the land", residualLandValue, "land value", rates.landFeesPercent);
  // Pembrokeshire charges no levy. Anywhere else one might be, so its line is there to fill in.
  const noLevy = localAppraisal?.cilPerSqm === undefined && rates.cilPerSqm === 0;
  const costLines = [build, ...outside, drainage, s106, cil, extra, fees, marketing, legal, landFees, contingency, finance, profit].filter((l) => (l.quantity !== 0 || !["walls", "earth", "away"].includes(l.id)) && !(l.id === "cil" && noLevy));

  // "Sufficient to encourage a land owner to sell" (FVR §5.38), per net acre of the site.
  const landPerNetAcre = bandRow?.landValuePerNetAcre.value ?? localAppraisal?.landValuePerNetAcre?.value;
  const landValueNeeded = landPerNetAcre !== undefined && sizeRow && totalUnits > 0 ? (boundaryAreaM2 / 4046.8564) * sizeRow.netToGrossRatio.value * landPerNetAcre : null;

  const affordableValueOverstated = affordableUnits > 0 && (localAppraisal?.acgApproximatedAsOmv ?? true);

  const metrics: Metrics = {
    totalUnits,
    mix,
    netDensityDph,
    grossDensityDph,
    totalGiaM2,
    gdv,
    buildCost: build.amount,
    developerProfit: profit.amount,
    residualLandValue,
    affordableValue: affordableRevenue,
    costLines,
    priceEach,
    assumptions: { salesPerSqm: inputs.gdvPerSqm ?? (totalGiaM2 > 0 ? Math.round(openMarketValue / totalGiaM2) : areaPerSqm), buildPerSqm: resolvedBuildCostPerSqm, affordablePercent: affordablePercentOnSite, profitPercent, roadPerM, extraPerHome, ...groundRates, ...rates },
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
