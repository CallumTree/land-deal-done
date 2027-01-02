// The layout engine: land in, homes out.
//
// 1. Work out what can be built on, and the sizes of home the mix asks for.
// 2. Roads: designed here (designer.ts), or exactly as the user placed them.
// 3. Fill every road with homes and leave the open space (userRoads.ts).
// 4. Add up the money (appraisal.ts).
//
// Designed and hand-placed roads go through the same steps 3 and 4, so a
// design can be picked up and changed by hand without anything else moving.

import { finalize } from "./appraisal";
import { clearanceMap } from "./clearance";
import { averagePlot } from "./estimate";
import { designRoads, finishRoads, scoutRoads, type Designed, type DesignerInput, type Leader, type RoadDesign, type Scout } from "./designer";
import { followRoads } from "./followRoads";
import * as geo from "./geometry";
import { heightAt } from "./ground";
import { guessGroundworks, roughGroundworks, type Heights } from "./levels";
import { buildMixNote } from "./mixNote";
import { buildMixPlan, dueTypes, homesOffMix, roomInMix, HOUSE_TYPES, resolveEffectiveHouseMix, sharesWithNone } from "./mixPlan";
import { greenNeededM2, worksAsGreen, type OpenSpaceRule } from "./openSpace";
import { layRoads } from "./roadPath";
import * as rules from "./rules";
import { GROUND_RATES } from "../rules/groundRates";
import { resolveJurisdiction } from "../rules/jurisdictions";
import { schemeSizeBandForUnits } from "../rules/jurisdictions/types";
import type { BNGPoint, BNGPolygon, ComplianceCheck, DesignOption, EngineInputs, EngineOutput, HouseTypeId, PlacedPlot, RoadPlan, RoadSegment } from "./types";
import { checkRoads, entranceSide, outsideRoadPath, placeHomes, type Arrangement, type HomeShape, type Placement, type PlacementRules } from "./userRoads";

/** How hard to look for a design. The time limits keep slow phones usable; scripts lift them so results never depend on the machine. */
const EFFORT = {
  full: { tries: 1000, timeBudgetMs: 1500 },
  draft: { tries: 200, timeBudgetMs: 150 },
};

/**
 * What walls and earth count for when designs are compared. Fixed, like the
 * road cost beside them (designer.ts), so changing a price never redraws a
 * site: our starting rates (rules/groundRates.ts), over the £34,000 a home
 * leaves for land less contingency and interest on the work.
 */
const HOME_WORTH = 30000;

export function generateLayout(boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs = {}): EngineOutput {
  return engine(boundary, entrance, inputs, "design") as EngineOutput;
}

/** One search for good roads, working on plans in the world rather than in the engine's own frame. */
export type LayoutScout = Scout<RoadPlan>;
/** The best designs a search has found, each with what a rough look at it came to. */
export type Scouted = Leader<RoadPlan>[];
export function scoutLayouts(boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs): LayoutScout {
  return engine(boundary, entrance, inputs, "scout") as LayoutScout;
}
/** The best of these designs, worked out in full. */
export function finishLayout(boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs, plans: RoadPlan[]): EngineOutput {
  return engine(boundary, entrance, inputs, plans) as EngineOutput;
}
/** Where no road can be tried at all. */
const NOBODY: LayoutScout = {
  *look() {
    return [];
  },
  *polish() {
    return [];
  },
};

function engine(boundary: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs, job: "design" | "scout" | RoadPlan[]): EngineOutput | LayoutScout {
  boundary = geo.stripClosingDuplicate(boundary);
  const draft = inputs.quality === "draft";
  const jurisdiction = resolveJurisdiction(inputs.localAuthority);
  const parkingRatio = inputs.parkingRatioPerUnit ?? rules.PARKING_SPACES_PER_UNIT;
  const gardenDepthM = inputs.minGardenDepthM ?? rules.MIN_GARDEN_DEPTH_M;
  const backToBackM = inputs.backToBackM ?? rules.BACK_TO_BACK_M;
  const compliance: ComplianceCheck[] = [];
  const pass = (id: string, label: string, ruleRef: string, detail: string) => compliance.push({ id, label, status: "pass", ruleRef, detail });

  // ------------------------------------------------------ 1. the land
  const { toLocal, toWorld } = geo.siteFrame(boundary, entrance);

  const site = boundary.map(toLocal);
  const siteM2 = geo.area(site);
  const ground = inputs.ground;
  const heights: Heights | undefined = ground && ((p) => heightAt(ground, toWorld(p)));
  const hard = (inputs.restrictions ?? []).filter((r) => r.hardness === "hard");
  /** "Nothing here" land, and all land houses must keep off (which includes it). */
  const nothingHere = hard.filter((r) => (r.bars ?? "everything") === "everything").map((r) => r.polygon.map(toLocal));
  const noHomes = hard.map((r) => r.polygon.map(toLocal));

  const reserve = openSpaceShare(siteM2, jurisdiction);
  const openSpace: OpenSpaceRule = {
    siteM2,
    leastOpenM2: (siteM2 * reserve.percent) / 100,
    alreadyGreenM2: nothingHere.filter(worksAsGreen).reduce((sum, z) => sum + geo.area(z), 0),
    heights,
  };

  const buildable = geo.offsetPolygonInward(site, rules.BOUNDARY_OFFSET_M);
  if (!geo.isValidOffsetResult(site, buildable)) {
    if (job === "scout") return NOBODY;
    compliance.push({ id: "boundary-offset", label: "Boundary offset / no-build zone", status: "fail", ruleRef: `${rules.BOUNDARY_OFFSET_M}m offset`, detail: "The site is too narrow or complex to work out where homes can go." });
    return finalize({ plots: [], roads: [], parkingSpacesBng: [] }, compliance, siteM2, inputs, jurisdiction, "none", {
      cause: "boundary-too-complex",
      reason: "This boundary shape is too narrow or complex for a buildable area to be worked out.",
    }, reserve);
  }
  pass("boundary-offset", "Boundary offset / no-build zone", `Boundary offset default ${rules.BOUNDARY_OFFSET_M}m (nominal, editable)`, `Houses stand at least ${rules.BOUNDARY_OFFSET_M}m inside the boundary.`);

  const giaM2 = (t: HouseTypeId) => rules.homeGiaM2(t, inputs, jurisdiction.localAuthority);
  const shapes = new Map(
    HOUSE_TYPES.map((houseType): [HouseTypeId, HomeShape] => {
      const { widthM, depthM } = rules.footprintM(houseType, giaM2(houseType));
      const drivewayDepthM = rules.PARKING_SPACE_DEPTH_M;
      const garageWidthM = inputs.garages && rules.canHaveGarage(houseType) ? rules.garageWidthM(jurisdiction.localPlanning?.garageInsideWidthM?.value) : 0;
      return [houseType, {
        houseType,
        garageWidthM,
        frontageWidthM: Math.max(widthM + garageWidthM, parkingRatio * rules.PARKING_SPACE_WIDTH_M),
        drivewayDepthM,
        footprintDepthM: depthM,
        totalDepthM: drivewayDepthM + depthM + gardenDepthM,
      }];
    })
  );
  const { mix, from: mixFrom } = resolveEffectiveHouseMix(inputs, jurisdiction);
  const mixByType = mixFrom === "nearby" || Object.values(inputs.mix ?? {}).some((w) => (w ?? 0) > 0);
  const mixPlan = buildMixPlan(mix, mixByType);

  // Roughly how many homes to expect, only so a mix wanting a few terraces
  // doesn't get one long run of them. About half the land goes to plots.
  const meanPlotM2 = mixPlan.shares.reduce((sum, g) => {
    const shape = shapes.get(g.types[0])!;
    return sum + g.share * shape.frontageWidthM * shape.totalDepthM;
  }, 0);
  const roughHomes = (siteM2 * 0.5) / meanPlotM2;

  // Homes straight onto the road that's already there, where there's enough of it to be worth having.
  const anticlockwise = geo.signedArea(site) > 0;
  const outside = inputs.roadsOutside?.map(([a, b]) => (anticlockwise ? [toLocal(a), toLocal(b)] : [toLocal(b), toLocal(a)]) as [BNGPoint, BNGPoint]) ?? [entranceSide(site)];
  const worthFacing = ([a, b]: [BNGPoint, BNGPoint]) => geo.length(geo.sub(b, a)) >= 2 * rules.PAVEMENT_WIDTH_M + rules.ROAD_WIDTH_M;
  const placing: PlacementRules = {
    frontRoads: inputs.faceExistingRoad === false ? [] : outside.filter(worthFacing).map(outsideRoadPath),
    buildable,
    boundary: site,
    nothingHere,
    noHomes,
    sideGapM: rules.SIDE_GAP_TIER_M[inputs.sideGapTier ?? "tighter"],
    backToBackM,
    probeStepM: draft ? rules.DRAFT_PROBE_STEP_M : rules.PROBE_STEP_M,
    shapeOf: (t) => shapes.get(t)!,
    mixCycle: mixPlan.cycle,
    dueTypes: (preferred, homes, leftOut) => dueTypes(mixPlan, preferred, homes, leftOut),
    sharesWithNone: (homes) => sharesWithNone(mixPlan, homes),
    roomInMix: (t, homes, total, leftOut) => roomInMix(mixPlan, t, homes, total, leftOut),
    longestRun: (t) => Math.min(rules.MAX_BLOCK_UNITS[t], Math.max(2, Math.ceil(mixPlan.shares.find((g) => g.types.includes(t))!.share * roughHomes))),
    offMix: (homes) => homesOffMix(mixPlan, homes),
    // Types left out of a hand-picked mix are never placed, only tested, to say when one would have fitted.
    unchosenTypes: mixFrom === "picked" && !draft ? HOUSE_TYPES.filter((t) => !((mixPlan.weights[t] ?? 0) > 0)) : [],
    draft,
    aim: inputs.aim,
    openSpace,
    clearance: clearanceMap(buildable),
    onSite: clearanceMap(site),
  };

  // ------------------------------------------------------ 2. the roads
  if (inputs.roadEnd) {
    return build({ roadEnd: inputs.roadEnd, roadBend: inputs.roadBend, sideRoads: inputs.sideRoads, secondEntrance: inputs.secondEntrance }, true, draft ? (inputs.startFrom?.arrangement ?? { sideRoadsFirst: false, heads: [] }) : undefined);
  }

  const otherWaysIn = (inputs.secondEntrance ? [inputs.secondEntrance] : (inputs.otherWaysIn ?? [])).map(toLocal);
  const { tries, timeBudgetMs } = inputs.effort ?? EFFORT[draft ? "draft" : "full"];
  // On the grid that dragging and share links use, so nothing moves when a design is picked up or sent on.
  const snap = (p: BNGPoint): BNGPoint => toWorld(p).map((v) => Math.round(v * 10) / 10) as BNGPoint;
  const toPlan = (d: RoadDesign): RoadPlan => ({
    roadEnd: snap(d.end),
    ...(d.bend && { roadBend: snap(d.bend) }),
    ...(d.second && { secondEntrance: snap(d.second) }),
    ...(d.sideRoads.length > 0 && {
      sideRoads: d.sideRoads.map((s, i, all) => ({
        from: s.from,
        at: Math.round(s.at * 1000) / 1000,
        // Where it runs into another road is up to that road, so it's worked out rather than carried along.
        end: snap(s.joins ? layRoads([0, 0], d.end, d.bend, all, d.second)[i + 1].at(-1)! : s.end),
        ...(s.bend && { bend: snap(s.bend) }),
        ...(s.joins && { joins: { road: s.joins.road, at: Math.round(s.joins.at * 1000) / 1000 } }),
      })),
    }),
  });
  const snapped = (d: RoadDesign): RoadDesign => {
    const p = toPlan(d);
    return localPlan(p);
  };
  const localPlan = (p: RoadPlan): RoadDesign => ({
    end: toLocal(p.roadEnd),
    bend: p.roadBend ? toLocal(p.roadBend) : null,
    ...(p.secondEntrance && { second: toLocal(p.secondEntrance) }),
    sideRoads: (p.sideRoads ?? []).map((s) => ({ ...s, end: toLocal(s.end), ...(s.bend && { bend: toLocal(s.bend) }) })),
  });
  let start: RoadDesign | null = null;
  if (inputs.startFrom) {
    const { plan, boundary: was, entrance: from } = inputs.startFrom;
    const now = { entrance: [0, 0] as BNGPoint, boundary: site, nothingHere };
    start = followRoads({ ...localPlan(plan), entrance: toLocal(from), boundary: geo.stripClosingDuplicate(was).map(toLocal) }, now);
    if (start && draft) {
      const kept = build(toPlan(start), false, inputs.startFrom.arrangement ?? { sideRoadsFirst: false, heads: [] });
      if (kept.layout.plots.length > 0) return kept;
      compliance.length = 1; // Back to just the boundary check.
    }
  }
  const onGround = heights && {
    guess: (paths: BNGPoint[][]) => guessGroundworks(paths, heights, GROUND_RATES) / HOME_WORTH,
    cost: (paths: BNGPoint[][], placed: Placement) => roughGroundworks(paths, placed.homes, placed.heads, heights, GROUND_RATES) / HOME_WORTH,
  };
  const asked: DesignerInput = { start, keep: inputs.keep && localPlan(inputs.keep), onGround, seed: inputs.effort?.seed, part: inputs.effort?.part, counted: inputs.effort?.counted, rules: placing, tries, timeBudgetMs, finalists: draft ? 1 : timeBudgetMs === Infinity && tries >= 3000 ? 8 : 2, snapped, otherWaysIn };
  if (job === "scout") {
    const scout = scoutRoads(asked);
    const outside = (leaders: Leader<RoadDesign>[]): Scouted => leaders.map((l) => ({ ...l, plan: toPlan(l.plan) }));
    return {
      *look(most, from) {
        return outside(yield* scout.look(most, from && localPlan(from)));
      },
      *polish(most, best) {
        return outside(yield* scout.polish(most, best.map(localPlan)));
      },
    } satisfies LayoutScout as LayoutScout;
  }
  const designs = job === "design" ? designRoads(asked) : finishRoads(asked, job.map(localPlan));

  // No new road at all: every home on the one outside.
  const front = placeHomes([], [], placing);
  const frontScore = Math.min(front.homes.length - placing.offMix(front.homes), inputs.aim?.homes ?? Infinity) - (onGround?.cost([], front) ?? 0);
  const toOption = (d: Designed): DesignOption => ({ label: d.label, homes: d.homes, offMix: d.offMix, score: d.score, roadM: d.roadM, openPercent: d.openPercent, plan: toPlan(d.design) });
  if (!inputs.keep && front.homes.length > 0 && frontScore >= (designs[0]?.score ?? -Infinity)) {
    // A road would earn less than it costs, but say how many homes it would bring.
    const most = designs.reduce<Designed | null>((a, d) => (d.homes > (a?.homes ?? front.homes.length + 1) ? d : a), null);
    const plots = front.homes.reduce((sum, h) => sum + geo.area(h.plot), 0);
    const options: DesignOption[] = [{ label: "Best value", homes: front.homes.length, offMix: placing.offMix(front.homes), score: frontScore, roadM: 0, openPercent: (1 - plots / siteM2) * 100, plan: null }];
    return { ...finish(front, [], "frontage-ribbon"), score: frontScore, options: most ? [...options, { ...toOption(most), label: "Most homes" }] : options };
  }

  if (designs.length === 0) return noRoom();
  const best = build(toPlan(designs[0].design), false, designs[0].arrangement);
  const options = designs.map(toOption);
  return { ...best, options, score: designs[0].score };

  // ------------------------------------------------------ 3. the homes
  function build(plan: RoadPlan, byHand: boolean, only?: Arrangement): EngineOutput {
    const sideRoads = plan.sideRoads ?? [];
    const worldPaths = layRoads(entrance, plan.roadEnd, plan.roadBend, sideRoads, plan.secondEntrance);
    const paths = worldPaths.map((p) => p.map(toLocal));
    const { fault, headChoices } = checkRoads(paths, sideRoads, site, nothingHere, placing.onSite, { homeWidthM: averagePlot(placing).widthM });
    const roads: RoadSegment[] = worldPaths.map((centerlineBng, i) => ({
      id: `road-${i + 1}`,
      centerlineBng,
      widthM: rules.ROAD_WIDTH_M,
      pavementWidthM: rules.PAVEMENT_WIDTH_M,
      ...(fault?.road === i && { broken: true }),
    }));
    compliance.push({
      id: "user-road",
      label: "Road position",
      status: fault ? "fail" : "pass",
      ruleRef: `Roads on site, clear of each other and of "Nothing here" land, bends of at least ${rules.MIN_BEND_RADIUS_M}m radius, a turning bay at every dead end over ${rules.MAX_REVERSE_M}m`,
      detail: fault?.reason ?? (byHand ? "The roads are where you put them, and they fit." : "The roads fit the site."),
    });
    if (fault) {
      return finalize({ plots: [], roads, parkingSpacesBng: [] }, compliance, siteM2, inputs, jurisdiction, "none", { cause: "road-breaks-rule", reason: fault.reason }, reserve);
    }
    // One arrangement is quick enough to try every position, even mid-drag.
    const placed = placeHomes(paths, headChoices, only ? { ...placing, probeStepM: rules.PROBE_STEP_M, draft: false } : placing, only);
    return { ...finish(placed, roads, "roads"), plan, arrangement: placed.arrangement };
  }

  function finish(placed: Placement, roads: RoadSegment[], topology: "roads" | "frontage-ribbon"): EngineOutput {
    const plots = placed.homes.map((h, i): PlacedPlot => ({
      id: `plot-${i + 1}`,
      houseType: h.houseType,
      plotBng: h.plot.map(toWorld),
      footprintBng: h.footprint.map(toWorld),
      ...(h.garage && { garageBng: h.garage.map(toWorld) }),
      gardenBng: h.garden.map(toWorld),
      giaM2: giaM2(h.houseType),
      blockId: `block-${h.block + 1}`,
      blockPosition: h.blockPosition,
      blockSize: h.blockSize,
    }));
    const spaces = Math.max(1, Math.round(parkingRatio));
    const parkingSpacesBng = placed.homes.flatMap(({ plot: [a, b, , d] }) => {
      const intoPlot = geo.scale(geo.normalize(geo.sub(d, a)), rules.PARKING_SPACE_DEPTH_M / 2);
      return Array.from({ length: spaces }, (_, s) => toWorld(geo.add(geo.add(a, geo.scale(geo.sub(b, a), (s + 0.5) / spaces)), intoPlot)));
    });
    // With as many as were asked for, land left over is what was wanted.
    const isShort = !inputs.aim || plots.length < inputs.aim.homes;
    const mixNote = draft ? null : buildMixNote(mixFrom, mixByType, mixPlan.weights, plots, isShort && placed.roomForOtherTypes, isShort && placed.heldBack);

    // Every home was tested against each of these before it was placed;
    // scripts/invariants.ts checks them again from the finished shapes alone.
    if (roads.length > 0) {
      pass("turning-head", "Turning head at road end", `Manual for Streets (DfT, 2007) 6.8.3 — somewhere to turn on dead ends over ${rules.MAX_REVERSE_M}m`, `${placed.heads.length} turning bay(s) fit.`);
      pass("road-width", "Road carriageway width", `Manual for Streets (DfT, 2007) — ${rules.ROAD_WIDTH_M}m`, `Every road is ${rules.ROAD_WIDTH_M}m wide.`);
      pass("pavement", "Pavements", `Manual for Streets (DfT, 2007) 6.3.22 — ${rules.PAVEMENT_WIDTH_M}m`, `Every new road has a ${rules.PAVEMENT_WIDTH_M}m pavement each side.`);
      pass("road-connects-entrance", "Road connects to entrance", "Brief requirement — road-to-entrance connector", "Every road starts at an entrance or joins a road that does.");
    }
    if (plots.length > 0) {
      pass("plot-frontage", "Every plot has road frontage", "Brief requirement — every plot must front a road", `${plots.length} plot(s) front a road.`);
      pass("plots-inside-boundary", "All plots inside boundary, clear of setbacks", `Boundary + ${rules.BOUNDARY_OFFSET_M}m offset`, "Every plot is on the site, and every house clear of its edge.");
      pass("no-overlaps", "No overlaps between plots, road and parking", "Brief requirement — geometric non-overlap", "No plot overlaps another plot, a road, a pavement or a turning bay.");
      pass("block-length", "Attached block length cap", "rules.ts MAX_BLOCK_UNITS", "Every block is within its house type's cap.");
      pass("attached-share-wall", "Attached units genuinely share a wall", "Brief requirement — terrace/semi units must be structurally adjacent", "Attached homes share walls.");
      pass("no-wasted-gaps", "No gap a home in the mix would fit", "Brief requirement — try every type still due before leaving a gap empty", "Every position along every road was tried.");
      pass("ndss-gia", "NDSS minimum GIA", "DCLG, NDSS, March 2015, Table 1", "Every home meets its minimum floor area.");
      pass("garden-depth", "Minimum garden depth", `Brief default ${gardenDepthM}m`, `Every garden is ${gardenDepthM}m deep.`);
      pass("back-to-back", `${backToBackM}m back-to-back distance`, `Brief default ${backToBackM}m (Essex Design Guide, 1973, convention)`, `No two homes back onto each other closer than ${backToBackM}m, house to house.`);
      pass("parking", `Parking (${parkingRatio}/unit)`, `Default ${rules.PARKING_SPACES_PER_UNIT}/unit (common UK local parking SPD figure, editable)`, "Every plot is wide enough for its parking.");
      pass("fire-access", "Fire/refuse appliance access", `Approved Document B / common ${rules.MAX_FIRE_ACCESS_DISTANCE_M}m hose-run convention`, "Every home fronts a road.");
      pass("restrictions", "Keep-clear (restriction) zones respected", "Brief requirement — nothing may be built inside a hard restriction zone", hard.length === 0 ? "No hard restriction zones set." : `${hard.length} keep-clear zone(s) respected.`);
      const green = greenNeededM2(plots.length, openSpace);
      pass("open-space", "Open space", `${reserve.percent}% open land: ${reserve.source ?? "no local figure"}. One green of ${rules.GREEN_SHARE * 100}% of the site from ${rules.GREEN_FROM_HOMES} homes: modelling choice, not a sourced standard`, green > 0 ? `At least ${reserve.percent}% of the site is open, including one green of ${Math.round(green)}m².` : `At least ${reserve.percent}% of the site is open.`);
    }
    const zero = plots.length > 0
      ? null
      : mixNote
        ? ({ cause: "mix-does-not-fit", reason: mixNote } as const)
        : ({ cause: "no-homes-along-road", reason: "The roads fit here, but there's no room for homes along them." } as const);
    const output = finalize(
      { plots, roads, parkingSpacesBng, turningHeadsBng: placed.heads.map((h) => h.map(toWorld)), greensBng: placed.greens.map((g) => g.map(toWorld)) },
      compliance, siteM2, inputs, jurisdiction, plots.length > 0 ? topology : "none", zero, reserve, mixNote
    );
    return placed.spare ? { ...output, spare: placed.spare } : output;
  }

  /** Nothing worked anywhere: say why in plain English. */
  function noRoom(): EngineOutput {
    const mixNote = draft ? null : buildMixNote(mixFrom, mixByType, mixPlan.weights, [], front.roomForOtherTypes, false);
    if (front.roomForOtherTypes && mixNote) {
      return finalize({ plots: [], roads: [], parkingSpacesBng: [] }, compliance, siteM2, inputs, jurisdiction, "none", { cause: "mix-does-not-fit", reason: mixNote }, reserve, mixNote);
    }
    const shallowest = Math.min(...mixPlan.cycle.map((t) => shapes.get(t)!.totalDepthM));
    const width = Math.max(...site.map((p) => p[0])) - Math.min(...site.map((p) => p[0]));
    const depth = Math.max(...site.map((p) => p[1]));
    const homeStrip = rules.ROAD_WIDTH_M / 2 + rules.PAVEMENT_WIDTH_M + shallowest;
    const reason = nothingHere.length > 0
      ? "No road with homes fits around the land you've marked “Nothing here”."
      : `No road with homes fits this shape from this entrance. A road with homes on one side needs about ${Math.ceil(homeStrip + rules.ROAD_WIDTH_M / 2 + rules.PAVEMENT_WIDTH_M)}m; from here the site is about ${Math.round(width)}m wide and ${Math.round(depth)}m deep.`;
    return finalize({ plots: [], roads: [], parkingSpacesBng: [] }, compliance, siteM2, inputs, jurisdiction, "none", { cause: nothingHere.length > 0 ? "restriction-blocks-road" : "area-too-small", reason }, reserve);
  }
}

/** Share of the site to leave open, from the council's own evidence for a scheme of about this size. */
function openSpaceShare(siteM2: number, jurisdiction: ReturnType<typeof resolveJurisdiction>): { percent: number; source: string | null } {
  if (!jurisdiction.localAppraisal) return { percent: 0, source: null };
  // The size of scheme isn't known yet, so judge it from the council's lowest density.
  const densities = Object.values(jurisdiction.localPlanning?.minGrossDensityDphByTier ?? {}).map((d) => d.value);
  const homes = Math.max(1, Math.round((siteM2 / 10000) * (densities.length > 0 ? Math.min(...densities) : 25)));
  const { value, source } = jurisdiction.localAppraisal.bySchemeSize[schemeSizeBandForUnits(homes)].netToGrossRatio;
  const percent = Math.round((1 - value) * 100);
  return percent > 0 ? { percent, source } : { percent: 0, source: null };
}
