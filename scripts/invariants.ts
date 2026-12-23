// Independent invariant checks for the test harness — recomputed from the
// engine's OUTPUT geometry (world/BNG coordinates), not by reading the
// engine's own ComplianceCheck claims. A layout that breaks any of these
// is a hard FAIL regardless of unit count, per the brief: "no compliance
// green on a rule violation."

import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, HouseTypeId, PlacedPlot } from "../src/engine/types";
import { geo, rules, SIZE_TIER_DEFINITIONS, type SizeTier } from "../src/engine";
import { checkOpenSpace, checkRoadLayout } from "./invariants-roads";
import { resolveJurisdiction } from "../src/rules/jurisdictions";
import { approvedNearby } from "../src/rules/jurisdictions/approvedSchemes";
import { schemeSizeBandForUnits } from "../src/rules/jurisdictions/types";

export interface InvariantResult {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

/**
 * Independent re-verification that nothing placed overlaps a HARD
 * restriction ("keep clear" zone) from inputs.restrictions — recomputed
 * directly against each restriction's own polygon, not by trusting the
 * engine's own "restrictions" ComplianceCheck. Shared by both
 * checkInvariants and checkBranchingInvariants: restriction enforcement
 * is identical across every topology (see generateLayout.ts's
 * overlapsAnyHardRestriction/overlapsEverythingRestriction), so one
 * shared check covers all of them. roadPolys is every road segment's
 * rectangle in WORLD/BNG coords (checkBranchingInvariants passes all of
 * them; checkInvariants passes just its one road, or none for frontage
 * ribbon).
 *
 * Split by `bars` (RestrictionBars, defaulting to "everything" when
 * omitted, same as the engine): a "buildings"-bars zone only keeps a
 * house FOOTPRINT out — a whole plot's driveway/garden, a road corridor
 * or a turning head may freely cross or run along it — while
 * "everything" keeps a whole plot/road out entirely.
 */
function checkRestrictions(plots: PlacedPlot[], roadPolys: BNGPolygon[], inputs: EngineInputs): InvariantResult {
  const hardRestrictions = (inputs.restrictions ?? []).filter((r) => r.hardness === "hard");
  const allHardPolys = hardRestrictions.map((r) => r.polygon);
  const everythingPolys = hardRestrictions.filter((r) => (r.bars ?? "everything") === "everything").map((r) => r.polygon);
  if (allHardPolys.length === 0) {
    return { id: "restrictions", label: "Keep-clear (restriction) zones respected", pass: true, detail: "No hard restriction zones set." };
  }
  const violatingPlots = plots.filter(
    (p) =>
      allHardPolys.some((h) => geo.convexPolygonsOverlap(p.footprintBng, h)) ||
      everythingPolys.some((h) => geo.convexPolygonsOverlap(fullPlotRect(p), h))
  );
  const violatingRoads = roadPolys.filter((rp) => everythingPolys.some((h) => geo.convexPolygonsOverlap(rp, h)));
  const ok = violatingPlots.length === 0 && violatingRoads.length === 0;
  return {
    id: "restrictions",
    label: "Keep-clear (restriction) zones respected",
    pass: ok,
    detail: ok
      ? `${allHardPolys.length} hard restriction zone(s) — no plot/footprint or road segment overlaps any of them.`
      : `${violatingPlots.length} plot(s) and ${violatingRoads.length} road segment(s) overlap a hard restriction zone.`,
  };
}

function fullPlotRect(p: PlacedPlot): BNGPolygon {
  return p.plotBng;
}

function hardRestrictionPolygons(inputs: EngineInputs): BNGPolygon[] {
  return (inputs.restrictions ?? []).filter((r) => r.hardness === "hard").map((r) => r.polygon);
}

function everythingRestrictionPolygons(inputs: EngineInputs): BNGPolygon[] {
  return (inputs.restrictions ?? [])
    .filter((r) => r.hardness === "hard" && (r.bars ?? "everything") === "everything")
    .map((r) => r.polygon);
}

function overlapsAnyHardRestrictionPoly(rect: BNGPolygon, hardPolys: BNGPolygon[]): boolean {
  return hardPolys.some((h) => geo.convexPolygonsOverlap(rect, h));
}

/** The house types this run was asked for, worked out from the inputs alone. Null when neither picked by hand nor taken from approved schemes (the council mix, whose smallest type is the 2-bed terrace). */
function requestedTypes(inputs: EngineInputs): HouseTypeId[] | null {
  const pick = (mix: object | undefined) => Object.entries(mix ?? {}).filter(([, w]) => (w ?? 0) > 0).map(([k]) => k);
  const byType = pick(typesAsked(inputs) ?? undefined) as HouseTypeId[];
  if (byType.length > 0) return byType;
  const tiers = pick(inputs.sizeMix) as SizeTier[];
  if (tiers.length === 0) return null;
  return tiers.flatMap((t) => [
    ...SIZE_TIER_DEFINITIONS[t].forms,
    ...(inputs.includeBungalows && t === "Medium" ? (["3-bed-bungalow"] as HouseTypeId[]) : []),
  ]);
}

/** Everything the engine's own choice of mix may build. */
const AUTO_TYPES: HouseTypeId[] = ["2-bed-terrace", "2-bed-semi", "2-bed-detached", "3-bed-terrace", "3-bed-semi", "3-bed-detached", "4-bed-terrace", "4-bed-semi", "4-bed-detached"];
const DEFAULT_GAP_TYPES: HouseTypeId[] = ["2-bed-terrace", "3-bed-semi", "4-bed-detached", "3-bed-bungalow"];

/** What was asked for, type by type: picked by hand, or what has been approved nearby. Null when only sizes are held. */
function typesAsked(inputs: EngineInputs): Partial<Record<HouseTypeId, number>> | null {
  const some = (mix: object | undefined) => Object.values(mix ?? {}).some((w) => (w ?? 0) > 0);
  if (some(inputs.mix)) return inputs.mix!;
  if (some(inputs.sizeMix) || inputs.scheme !== "likely" || inputs.tenure === "social") return null;
  return approvedNearby(resolveJurisdiction(inputs.localAuthority).localAuthority, inputs.ignoreApproved)?.mix ?? null;
}

/** Each part of the mix and the share of homes it should get, worked out from the inputs alone. Sizes picked as sizes are one part each, with bungalows apart. */
function wantedShares(inputs: EngineInputs): { types: HouseTypeId[]; share: number }[] {
  const some = (mix: object | undefined) => Object.values(mix ?? {}).some((w) => (w ?? 0) > 0);
  const parts: { types: HouseTypeId[]; share: number }[] = [];
  const asked = typesAsked(inputs);
  if (asked) for (const [t, w] of Object.entries(asked)) parts.push({ types: [t as HouseTypeId], share: w ?? 0 });
  else {
    const council = resolveJurisdiction(inputs.localAuthority).localAppraisal?.defaultAutoSizeMixPercent;
    for (const tier of ["Small", "Medium", "Large", "XL"] as SizeTier[]) {
      const w = some(inputs.sizeMix) ? (inputs.sizeMix![tier] ?? 0) : council ? council[tier].value : tier === "XL" ? 0 : 1;
      const bungalows = inputs.includeBungalows === true && tier === "Medium";
      parts.push({ types: SIZE_TIER_DEFINITIONS[tier].forms, share: bungalows ? w * 0.75 : w });
      if (bungalows) parts.push({ types: ["3-bed-bungalow"], share: w * 0.25 });
    }
  }
  const total = parts.reduce((s, p) => s + Math.max(0, p.share), 0);
  return parts.filter((p) => p.share > 0).map((p) => ({ ...p, share: p.share / total }));
}

const built = (plots: PlacedPlot[], types: HouseTypeId[]) => plots.filter((p) => types.includes(p.houseType)).length;

/**
 * Types still behind their share, so a gap one of them fits is a real
 * waste. Homes given up for open space shift the shares afterwards, so
 * each one given up allows a type to be one home behind.
 */
function behindShare(output: EngineOutput, inputs: EngineInputs): HouseTypeId[] {
  const { plots, greensBng = [] } = output.layout;
  const parts = wantedShares(inputs);
  if (parts.length === 1) return parts[0].types;
  return parts.filter((p) => p.share * (plots.length + 1) - built(plots, p.types) >= greensBng.length).flatMap((p) => p.types);
}

/** The homes come out in the mix asked for, give or take one terrace. Parts of the mix that don't fit the site at all are left out of the sum. */
function checkMixKept(output: EngineOutput, inputs: EngineInputs): InvariantResult {
  const { plots, greensBng = [] } = output.layout;
  const parts = wantedShares(inputs).filter((p) => built(plots, p.types) > 0);
  const whole = parts.reduce((s, p) => s + p.share, 0);
  // One block may be started when its type is a home ahead; homes given up for open space take their share with them.
  const most = ({ types, share }: { types: HouseTypeId[]; share: number }) =>
    Math.ceil((share / whole) * (plots.length + greensBng.length)) + 1 + Math.max(...types.map((t) => rules.MAX_BLOCK_UNITS[t]));
  const over = parts.find((p) => built(plots, p.types) > most(p));
  return {
    id: "mix-kept",
    label: "Homes in the mix asked for",
    pass: !over,
    detail: over ? `${built(plots, over.types)} of ${plots.length} homes are ${over.types.join("/")}, which should be about ${Math.round((over.share / whole) * 100)}%.` : "Every part of the mix is within one terrace of its share.",
  };
}

/** Every home is a type the mix asked for; a zero-home "mix" excuse needs a mix picked by hand. */
function checkChosenTypes(plots: PlacedPlot[], inputs: EngineInputs): InvariantResult {
  const chosen = requestedTypes(inputs);
  const swapped = chosen ? plots.filter((p) => !chosen.includes(p.houseType)) : [];
  return {
    id: "chosen-types-only",
    label: "Only house types the mix asked for",
    pass: swapped.length === 0,
    detail:
      swapped.length === 0
        ? "No home was swapped for a type the mix didn't ask for."
        : `${swapped.length} home(s) are a type the mix didn't ask for: ${[...new Set(swapped.map((p) => p.houseType))].join(", ")}.`,
  };
}

/**
 * The NDSS minimum GIA a house type is ACTUALLY placed at, mirroring
 * generateLayout.ts's own `ndssMinGia` exactly (jurisdiction-driven
 * market-size uplift applied to the default NDSS figure for "market"
 * tenure — the default tenure whenever inputs.tenure is unset — then
 * inputs.ndssMinGiaM2 overridden on top). Using the raw
 * rules.NDSS_MIN_GIA_M2 figure here instead (as earlier code in this
 * file did) makes every "smallest possible unit" dimension derived from
 * it — frontage width, footprint depth — SMALLER than any unit the
 * engine would ever actually place under market tenure, which can make
 * someUnitFitsInGap report a "fit" no real placement search could ever
 * produce. Confirmed directly on a fuzz-generated restricted shape
 * (irregular-5-8-26): the engine's own fitsSpurBlockAt correctly
 * rejected a 2-bed-terrace at the exact position this checker claimed
 * one fit, because its ACTUAL (uplifted) footprint was ~1.3m wider than
 * this function assumed before this fix.
 */
function effectiveNdssMinGiaM2(inputs: EngineInputs, houseType: HouseTypeId): number {
  const jurisdiction = resolveJurisdiction(inputs.localAuthority);
  const marketSizeUpliftPercent =
    (inputs.tenure ?? "market") === "social" ? 0 : (jurisdiction.localAppraisal?.typicalMarketSizeUpliftPercent.value ?? 0);
  return (
    inputs.ndssMinGiaM2?.[houseType] ??
    Math.round(rules.NDSS_MIN_GIA_M2[houseType] * (1 + marketSizeUpliftPercent / 100))
  );
}

/** Where homes may go: the site less its boundary offset, worked out from scratch. */
function erodedBuildableBoundary(boundary: BNGPolygon): BNGPolygon {
  return geo.offsetPolygonInward(boundary, rules.BOUNDARY_OFFSET_M);
}

/** Share of the site the council's own evidence says to leave open, for a scheme of about this size. */
function openShare(boundary: BNGPolygon, inputs: EngineInputs): number {
  const jurisdiction = resolveJurisdiction(inputs.localAuthority);
  if (!jurisdiction.localAppraisal) return 0;
  const densities = jurisdiction.localPlanning ? Object.values(jurisdiction.localPlanning.minGrossDensityDphByTier).map((d) => d.value) : [25];
  const homes = Math.max(1, Math.round((geo.area(boundary) / 10000) * Math.min(...densities)));
  return 1 - jurisdiction.localAppraisal.bySchemeSize[schemeSizeBandForUnits(homes)].netToGrossRatio.value;
}

function roadRect(centerline: BNGPoint[], widthM: number): BNGPolygon {
  const p0 = centerline[0];
  const p1 = centerline[centerline.length - 1];
  const dir = geo.normalize(geo.sub(p1, p0));
  const normal: BNGPoint = [dir[1], -dir[0]];
  const offset = geo.scale(normal, widthM / 2);
  return [geo.add(p0, offset), geo.add(p1, offset), geo.sub(p1, offset), geo.sub(p0, offset)];
}

export function checkInvariants(
  output: EngineOutput,
  boundary: BNGPolygon,
  entrance: BNGPoint,
  inputs: EngineInputs = {}
): InvariantResult[] {
  boundary = geo.stripClosingDuplicate(boundary);
  const results: InvariantResult[] = [];
  const { plots, roads } = output.layout;
  const due = behindShare(output, inputs);

  // Layouts on new roads, designed or placed by hand: judged against the roads the engine says it built on.
  if (inputs.roadEnd || output.plan) {
    return [checkMixKept(output, inputs), ...checkRoadLayout(output, boundary, entrance, { ...inputs, ...(inputs.roadEnd ? {} : output.plan) }, {
      buildable: erodedBuildableBoundary(boundary),
      openShare: openShare(boundary, inputs),
      nothingHere: everythingRestrictionPolygons(inputs),
      noHomes: hardRestrictionPolygons(inputs),
      due,
      types: (requestedTypes(inputs) ?? AUTO_TYPES).map((type) => ({ type, giaM2: effectiveNdssMinGiaM2(inputs, type) })),
    })];
  }

  if (plots.length === 0) {
    // A zero-plot result is only a genuine invariant failure if the
    // engine gave no reason — per generateLayout.ts's "never a silent
    // zero" rule, every zero-unit EngineOutput carries
    // metrics.zeroHomesReason. A reasoned zero (e.g. "Frontage is 9m: a
    // road and one plot need about 14m.") is the engine correctly
    // recognising an infeasible site, not a bug — PASS. An unreasoned
    // zero would mean that rule broke somewhere, which IS a bug — FAIL.
    const hasReason = !!output.metrics.zeroHomesReason;
    results.push({
      id: "has-plots",
      label: "Layout produced at least one plot, or a plain-English reason for zero",
      pass: hasReason,
      detail: hasReason
        ? `Zero plots, with a reason given: "${output.metrics.zeroHomesReason}"`
        : "Zero plots generated and NO reason was given — this breaks the 'never a silent zero' rule.",
    });
    return results;
  }

  const road = roads[0];
  const roadPoly = road ? roadRect(road.centerlineBng, road.widthM) : null;
  const isFrontageRibbon = output.metrics.topologyUsed === "frontage-ribbon";
  // Frontage ribbon (generateLayout.ts's tryFrontageRibbon) builds no
  // road at all — plots front directly onto the EXISTING boundary edge
  // the entrance sits on. Independently find that edge the same way the
  // engine itself does (entranceEdgeFrame), rather than trusting the
  // engine's own placement — this is still a from-geometry recheck, just
  // against the boundary edge instead of a road polygon.
  const entranceFrame = isFrontageRibbon ? geo.entranceEdgeFrame(boundary, entrance) : null;

  // 1. All plots fully inside the boundary and clear of the boundary offset.
  const erodedBoundary = geo.offsetPolygonInward(boundary, rules.BOUNDARY_OFFSET_M);
  const erosionValid = geo.isValidOffsetResult(boundary, erodedBoundary);
  const insideBoundary =
    erosionValid && plots.every((p) => geo.convexPolygonFullyInside(fullPlotRect(p), erodedBoundary));
  results.push({
    id: "inside-boundary",
    label: "All plots inside boundary, clear of setbacks",
    pass: insideBoundary,
    detail: erosionValid
      ? insideBoundary
        ? "Every plot sits within the boundary minus its offset."
        : "At least one plot falls outside the boundary (or inside the offset no-build zone)."
      : "Independent boundary-offset recomputation was invalid — cannot confirm.",
  });

  // 2. No overlaps between plots, road and parking.
  const plotRects = plots.map(fullPlotRect);
  let overlap = false;
  outer: for (let i = 0; i < plotRects.length; i++) {
    if (roadPoly && geo.convexPolygonsOverlap(plotRects[i], roadPoly)) {
      overlap = true;
      break outer;
    }
    for (let j = i + 1; j < plotRects.length; j++) {
      if (geo.convexPolygonsOverlap(plotRects[i], plotRects[j])) {
        overlap = true;
        break outer;
      }
    }
  }
  const parkingInsideAPlot = output.layout.parkingSpacesBng.every((pt) =>
    plotRects.some((rect) => geo.pointInPolygon(pt, rect))
  );
  results.push({
    id: "no-overlaps",
    label: "No overlaps between plots, road and parking",
    pass: !overlap && parkingInsideAPlot,
    detail: overlap
      ? "At least one pair of plots/road overlap."
      : !parkingInsideAPlot
        ? "At least one parking space falls outside every plot (not independently confirmed non-overlapping)."
        : "No plot/road overlaps found; every parking space sits within a plot.",
  });

  // 3. Every plot has road frontage; road connects to the entrance.
  // Frontage ribbon has no road to check against — independently find
  // the entrance's own boundary edge (same tolerance the engine's
  // entranceEdgeFrame uses) and check plots front THAT instead.
  let entranceEdge: { a: BNGPoint; b: BNGPoint } | null = null;
  if (isFrontageRibbon) {
    const nearest = boundary
      .map((a, i) => ({ a, b: boundary[(i + 1) % boundary.length] }))
      .sort((x, y) => geo.distancePointToSegment(entrance, x.a, x.b) - geo.distancePointToSegment(entrance, y.a, y.b))[0];
    if (geo.distancePointToSegment(entrance, nearest.a, nearest.b) <= 0.5) entranceEdge = nearest;
  }
  const frontageOk = isFrontageRibbon
    ? entranceEdge != null &&
      plots.every((p) => {
        const d = geo.minDistanceBetweenPolygons(fullPlotRect(p), [entranceEdge!.a, entranceEdge!.b, entranceEdge!.b, entranceEdge!.a]);
        return Math.abs(d - rules.BOUNDARY_OFFSET_M) <= 1e-1;
      })
    : roadPoly != null && plots.every((p) => Math.abs(geo.minDistanceBetweenPolygons(fullPlotRect(p), roadPoly) - rules.PAVEMENT_WIDTH_M) <= 1e-2);
  results.push({
    id: "frontage",
    label: "Every plot has road frontage",
    pass: frontageOk,
    detail: frontageOk
      ? isFrontageRibbon
        ? "All plots front the existing boundary edge, offset by the standard boundary setback."
        : "Every plot sits right behind a full-width pavement."
      : isFrontageRibbon
        ? "At least one plot does not correctly front the existing boundary edge."
        : "At least one plot is not right behind a full-width pavement.",
  });

  const roadConnectsEntrance = isFrontageRibbon
    ? entranceEdge != null
    : roadPoly != null && geo.pointInPolygon(entrance, roadPoly);
  results.push({
    id: "road-entrance",
    label: "Road connects to the entrance point",
    pass: roadConnectsEntrance,
    detail: isFrontageRibbon
      ? roadConnectsEntrance
        ? "No new road is built — the entrance sits directly on the frontage edge every plot fronts."
        : "Could not independently find the entrance's own boundary edge."
      : roadConnectsEntrance
        ? "Entrance point lies on the road."
        : "Entrance point is not on the road.",
  });

  // 4. NDSS GIA, garden depth, back-to-back — recomputed from geometry, not the engine's claimed metrics.
  const ndss: Record<HouseTypeId, number> = { ...rules.NDSS_MIN_GIA_M2, ...inputs.ndssMinGiaM2 };
  const ndssOk = plots.every((p) => {
    return rules.internalAreaM2(p.houseType, geo.area(p.footprintBng)) >= ndss[p.houseType] - 1e-6;
  });
  results.push({
    id: "ndss",
    label: "NDSS minimum GIA",
    pass: ndssOk,
    detail: ndssOk
      ? "Every home's internal floor area (footprint less walls, × storeys) meets its NDSS minimum."
      : "At least one plot's recomputed GIA is below its NDSS minimum.",
  });

  const gardenDepthRequired = inputs.minGardenDepthM ?? rules.MIN_GARDEN_DEPTH_M;
  // "Tangent" = the direction frontage width stacks along (the road, for
  // the estate-road topologies; the existing boundary edge itself, for
  // frontage ribbon). "Depth" is perpendicular to it, into the site.
  // Frontage ribbon has no road to derive this from, so it uses the same
  // entranceEdgeFrame the engine itself resolves the edge from —
  // normal/tangent there are already exact perpendiculars (see
  // geometry.ts), so this never disagrees with how the engine reasons
  // about its own local frame.
  const roadDir: BNGPoint = road
    ? geo.normalize(geo.sub(road.centerlineBng[road.centerlineBng.length - 1], road.centerlineBng[0]))
    : entranceFrame
      ? entranceFrame.tangent
      : [1, 0];
  const depthAxis: BNGPoint = entranceFrame ? entranceFrame.normal : [roadDir[1], -roadDir[0]];
  const gardenOk = plots.every((p) => {
    if (!p.gardenBng) return false;
    const projections = p.gardenBng.map((pt) => geo.dot(pt, depthAxis));
    const depth = Math.max(...projections) - Math.min(...projections);
    return depth >= gardenDepthRequired - 1e-6;
  });
  results.push({
    id: "garden-depth",
    label: `Minimum garden depth (${gardenDepthRequired}m)`,
    pass: gardenOk,
    detail: gardenOk ? "Every garden meets the minimum depth." : "At least one garden is shallower than required.",
  });

  const backToBackRequired = inputs.backToBackM ?? rules.BACK_TO_BACK_M;
  const tangentAxis = roadDir as BNGPoint;
  // Reference point to subtract before taking any dot product used for a
  // sign/bucket decision (which side of the road). BNG eastings/northings
  // are large and always positive, so a dot product of the raw coordinate
  // has the same sign for every plot regardless of which side it's on —
  // this bit once already (see the no-wasted-gaps side filter below,
  // fixed the same way). Localizing relative to the road's own start
  // point removes that offset; differences (depths, gaps) don't need it,
  // only signs do.
  const localOrigin = road ? road.centerlineBng[0] : entrance;
  function rearInfo(p: PlacedPlot) {
    const garden = p.gardenBng!.map((pt) => geo.sub(pt, localOrigin));
    const depthProj = garden.map((pt) => geo.dot(pt, depthAxis));
    const tangentProj = garden.map((pt) => geo.dot(pt, tangentAxis));
    const avgDepth = depthProj.reduce((s, v) => s + v, 0) / depthProj.length;
    const side = Math.sign(avgDepth) || 1;
    const rearDepthValue = side < 0 ? Math.min(...depthProj) : Math.max(...depthProj);
    const rearTangentMid = (Math.min(...tangentProj) + Math.max(...tangentProj)) / 2;
    const rearPoint = geo.add(geo.scale(depthAxis, rearDepthValue), geo.scale(tangentAxis, rearTangentMid));
    const outwardNormal = geo.scale(depthAxis, side);
    return { side, rearPoint, outwardNormal };
  }
  let facingPairFound = false;
  let minFacingDistance = Infinity;
  for (let i = 0; i < plots.length; i++) {
    for (let j = i + 1; j < plots.length; j++) {
      if (!plots[i].gardenBng || !plots[j].gardenBng) continue;
      const a = rearInfo(plots[i]);
      const b = rearInfo(plots[j]);
      if (a.side === b.side) continue;
      const d = geo.sub(b.rearPoint, a.rearPoint);
      const dNorm = geo.normalize(d);
      const facingA = geo.dot(dNorm, a.outwardNormal) > 0.7;
      const facingB = geo.dot(geo.scale(dNorm, -1), b.outwardNormal) > 0.7;
      if (facingA && facingB) {
        facingPairFound = true;
        minFacingDistance = Math.min(minFacingDistance, geo.length(d));
      }
    }
  }
  const backToBackOk = !facingPairFound || minFacingDistance >= backToBackRequired - 1e-6;
  results.push({
    id: "back-to-back",
    label: `${backToBackRequired}m back-to-back distance`,
    pass: backToBackOk,
    detail: facingPairFound
      ? `Closest facing pair: ${minFacingDistance.toFixed(1)}m (independently recomputed).`
      : "No two plots face each other in this layout — nothing to violate (a real limitation of v0's single-ribbon topology, not proof the rule would hold for a denser one).",
  });

  // 5. Block length cap, independently grouped and counted from blockId.
  const blockGroups = new Map<string, PlacedPlot[]>();
  for (const p of plots) {
    const group = blockGroups.get(p.blockId) ?? [];
    group.push(p);
    blockGroups.set(p.blockId, group);
  }
  let blockLengthOk = true;
  let blockLengthDetail = "";
  for (const [blockId, group] of blockGroups) {
    const houseType = group[0].houseType;
    const maxAllowed = rules.MAX_BLOCK_UNITS[houseType];
    const sameType = group.every((p) => p.houseType === houseType);
    if (!sameType || group.length > maxAllowed) {
      blockLengthOk = false;
      blockLengthDetail = `Block ${blockId}: ${group.length} unit(s) of ${houseType} (max ${maxAllowed}).`;
      break;
    }
  }
  results.push({
    id: "block-length",
    label: "Attached block length cap",
    pass: blockLengthOk,
    detail: blockLengthOk
      ? `${blockGroups.size} block(s), all within their house type's cap (independently counted).`
      : blockLengthDetail,
  });

  // 6. Attached units genuinely share a wall — zero gap between consecutive footprints in a block.
  let attachedOk = true;
  let attachedDetail = "";
  outerAttached: for (const [blockId, group] of blockGroups) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => a.blockPosition - b.blockPosition);
    for (let i = 0; i < sorted.length - 1; i++) {
      const gap = geo.minDistanceBetweenPolygons(sorted[i].footprintBng, sorted[i + 1].footprintBng);
      if (gap > 1e-3) {
        attachedOk = false;
        attachedDetail = `Block ${blockId}: units ${sorted[i].id} and ${sorted[i + 1].id} are ${gap.toFixed(2)}m apart.`;
        break outerAttached;
      }
    }
  }
  results.push({
    id: "attached-share-wall",
    label: "Attached units genuinely share a wall",
    pass: attachedOk,
    detail: attachedOk
      ? "Every multi-unit block's consecutive footprints touch with zero gap."
      : attachedDetail,
  });

  // 7. No gap between blocks big enough that a smaller unit could have fit and didn't.
  const smallestFrontageWidthM = Math.min(
    ...(requestedTypes(inputs) ?? DEFAULT_GAP_TYPES).map((t) => {
      const giaM2 = effectiveNdssMinGiaM2(inputs, t);
      const footprintWidthM = rules.footprintM(t, giaM2).widthM;
      const parkingWidthM = (inputs.parkingRatioPerUnit ?? rules.PARKING_SPACES_PER_UNIT) * rules.PARKING_SPACE_WIDTH_M;
      return Math.max(footprintWidthM, parkingWidthM);
    })
  );
  const hardPolys = hardRestrictionPolygons(inputs);
  let wastedGapFound = false;
  let wastedGapDetail = "";
  for (const sideSign of [-1, 1]) {
    const sideBlocks = [...blockGroups.values()]
      .filter((group) => {
        // Same fix as rearInfo above: localize relative to the road's
        // start point before taking the sign, or every block comes out
        // on the same "side" because raw BNG coordinates are always
        // positive.
        const avgDepth =
          group.reduce((s, p) => s + geo.dot(geo.sub(p.plotBng[0], localOrigin), depthAxis), 0) / group.length;
        return (Math.sign(avgDepth) || 1) === sideSign;
      })
      .map((group) => {
        const tangentProj = group.flatMap((p) => p.plotBng.map((pt) => geo.dot(pt, tangentAxis)));
        const depthProj = group.flatMap((p) => p.plotBng.map((pt) => geo.dot(pt, depthAxis)));
        return {
          blockId: group[0].blockId,
          yStart: Math.min(...tangentProj),
          yEnd: Math.max(...tangentProj),
          depthMin: Math.min(...depthProj),
          depthMax: Math.max(...depthProj),
        };
      })
      .sort((a, b) => a.yStart - b.yStart);
    for (let i = 0; i < sideBlocks.length - 1; i++) {
      const gap = sideBlocks[i + 1].yStart - sideBlocks[i].yEnd;
      const probeStepM = inputs.quality === "draft" ? rules.DRAFT_PROBE_STEP_M : rules.PROBE_STEP_M;
      const maxReasonableGap = rules.SIDE_GAP_M + smallestFrontageWidthM + probeStepM; // probe-step slack, matching the engine's own search granularity for whichever quality this run used
      if (gap > maxReasonableGap) {
        // Before reporting this as wasted, check whether a hard
        // restriction zone (either bars type — a footprint can't stand
        // in either) explains the gap: build the real-world rectangle
        // the gap actually spans (tangent extent of the gap itself,
        // depth extent of the two neighbouring blocks together — depth
        // and tangent axes are orthonormal, so depthAxis*d +
        // tangentAxis*t exactly reconstructs the real point, no origin
        // offset needed) and skip flagging it if a restriction overlaps
        // that rectangle. A restriction-caused gap is the engine
        // correctly leaving land unbuilt, not a wasted-space bug.
        const depthMin = Math.min(sideBlocks[i].depthMin, sideBlocks[i + 1].depthMin);
        const depthMax = Math.max(sideBlocks[i].depthMax, sideBlocks[i + 1].depthMax);
        const corner = (d: number, t: number): BNGPoint => geo.add(geo.scale(depthAxis, d), geo.scale(tangentAxis, t));
        const gapRect: BNGPolygon = [
          corner(depthMin, sideBlocks[i].yEnd),
          corner(depthMin, sideBlocks[i + 1].yStart),
          corner(depthMax, sideBlocks[i + 1].yStart),
          corner(depthMax, sideBlocks[i].yEnd),
        ];
        // Only wasted if a chosen home, with a probe step to spare, would
        // really fit: a boundary corner can pinch a long gap shut.
        const buildable = erodedBuildableBoundary(boundary);
        if (output.layout.greensBng?.some((g) => geo.convexPolygonsOverlap(g, gapRect))) continue;
        const roomForAHome = (requestedTypes(inputs) ?? DEFAULT_GAP_TYPES).filter((t) => due.includes(t)).some((t) => {
          const width = Math.max(
            rules.footprintM(t, effectiveNdssMinGiaM2(inputs, t)).widthM + (inputs.garages && rules.MAX_BLOCK_UNITS[t] === 1 ? 3.4 : 0),
            (inputs.parkingRatioPerUnit ?? rules.PARKING_SPACES_PER_UNIT) * rules.PARKING_SPACE_WIDTH_M
          );
          const depth = rules.PARKING_SPACE_DEPTH_M + rules.footprintM(t, effectiveNdssMinGiaM2(inputs, t)).depthM + gardenDepthRequired;
          const front = sideSign > 0 ? depthMin : depthMax;
          for (let y = sideBlocks[i].yEnd + rules.SIDE_GAP_M; y + width + probeStepM + rules.SIDE_GAP_M <= sideBlocks[i + 1].yStart; y += probeStepM) {
            const home = [corner(front, y), corner(front, y + width + probeStepM), corner(front + sideSign * depth, y + width + probeStepM), corner(front + sideSign * depth, y)];
            const pavement = [corner(front, y), corner(front, y + width + probeStepM), corner(front - sideSign * rules.PAVEMENT_WIDTH_M, y + width + probeStepM), corner(front - sideSign * rules.PAVEMENT_WIDTH_M, y)];
            if (geo.convexPolygonFullyInside(home, buildable) && geo.convexPolygonFullyInside(pavement, boundary)) return true;
          }
          return false;
        });
        if (roomForAHome && !overlapsAnyHardRestrictionPoly(gapRect, hardPolys)) {
          wastedGapFound = true;
          wastedGapDetail = `Between ${sideBlocks[i].blockId} and ${sideBlocks[i + 1].blockId}: ${gap.toFixed(1)}m gap.`;
        }
      }
    }
  }
  results.push({
    id: "no-wasted-gaps",
    label: "No gap large enough for a smaller unit to fit",
    pass: !wastedGapFound,
    detail: wastedGapFound ? wastedGapDetail : "No gap between blocks is large enough to have fit another unit.",
  });

  // The exported road[0] segment's own centerline now already reaches
  // generateLayout.ts's full roadLengthWithHead (roadEndY, or the
  // turning head's own far edge, whichever is further — see the
  // "fix the endpoint first, fit the bulb after" turning-head change),
  // the same convention tryBranchingSpurs' exported spurs already used.
  // This used to need a manual TURNING_HEAD_DIAMETER_M extension here,
  // back when the exported centerline stopped short at the plain
  // placement cursor — adding that extension on top of an ALREADY-full
  // length would double the turning head's reach and could walk the
  // check straight into a restriction the real road never comes near
  // (confirmed directly on sageston-hays-lane once the exported
  // centerline started carrying the true length). roadPoly (plain,
  // unextended) is correct now, same as checkBranchingInvariants below
  // already uses for its own exported segments.
  const restrictionsResult = checkRestrictions(plots, roadPoly ? [roadPoly] : [], inputs);
  results.push(restrictionsResult);
  results.push(checkChosenTypes(plots, inputs), checkMixKept(output, inputs));
  results.push(checkOpenSpace(output, boundary, openShare(boundary, inputs), everythingRestrictionPolygons(inputs)));

  // 8. No compliance "green" on a rule violation — cross-check the subset
  // of engine-reported compliance checks that have a direct independent
  // counterpart above. (Turning head / road width / parking / fire access
  // aren't independently recomputed yet — flagged, not silently assumed covered.)
  const crossCheck: { engineId: string; harnessPass: boolean }[] = [
    { engineId: "plots-inside-boundary", harnessPass: insideBoundary },
    { engineId: "no-overlaps", harnessPass: !overlap && parkingInsideAPlot },
    { engineId: "plot-frontage", harnessPass: frontageOk },
    { engineId: "road-connects-entrance", harnessPass: roadConnectsEntrance },
    { engineId: "ndss-gia", harnessPass: ndssOk },
    { engineId: "garden-depth", harnessPass: gardenOk },
    { engineId: "back-to-back", harnessPass: backToBackOk },
    { engineId: "block-length", harnessPass: blockLengthOk },
    { engineId: "attached-share-wall", harnessPass: attachedOk },
    { engineId: "no-wasted-gaps", harnessPass: !wastedGapFound },
    { engineId: "restrictions", harnessPass: restrictionsResult.pass },
  ];
  const greenOnViolation: string[] = [];
  for (const { engineId, harnessPass } of crossCheck) {
    const engineCheck = output.compliance.find((c) => c.id === engineId);
    if (engineCheck?.status === "pass" && !harnessPass) {
      greenOnViolation.push(engineId);
    }
  }
  results.push({
    id: "no-green-on-violation",
    label: "No compliance 'green' on a rule violation",
    pass: greenOnViolation.length === 0,
    detail:
      greenOnViolation.length === 0
        ? "Every engine-reported PASS (for the checks recomputed above) matches an independently-verified pass."
        : `Engine reported PASS but the harness found a violation for: ${greenOnViolation.join(", ")}.`,
  });

  return results;
}
