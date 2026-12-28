// Every default the engine applies, in one place, each with where it comes
// from. Nothing in generateLayout.ts/compliance.ts should hardcode a number
// that isn't read from here (or from EngineInputs, which overrides these).
//
// If a figure below isn't genuinely sourced, that's a bug — flag it rather
// than trust the comment.
//
// Hard planning-rule figures (NDSS, back-to-back, garden depth, parking,
// road width, turning head, fire access) now live in the layered
// jurisdiction rules system (src/rules/jurisdictions/national.ts) and are
// re-exported below unwrapped (plain numbers, not Sourced<T>) so existing
// call sites don't need to change. See national.ts for the actual source
// citations. Only v0's own engineering-modelling assumptions (footprint
// depth, storeys, side gap, block size caps, boundary offset) stay local
// to this file, since those aren't planning-rule figures a local authority
// could override — they're how this specific engine turns a GIA number
// into a footprint rectangle.

import type { EngineInputs, HouseTypeId } from "./types";
import { builtNearby } from "../rules/jurisdictions/builtNearby";
import * as national from "../rules/jurisdictions/national";

export const NDSS_MIN_GIA_M2: Record<HouseTypeId, number> = {
  "2-bed-terrace": national.NDSS_MIN_GIA_M2["2-bed-terrace"].value,
  "2-bed-semi": national.NDSS_MIN_GIA_M2["2-bed-semi"].value,
  "2-bed-detached": national.NDSS_MIN_GIA_M2["2-bed-detached"].value,
  "3-bed-terrace": national.NDSS_MIN_GIA_M2["3-bed-terrace"].value,
  "3-bed-semi": national.NDSS_MIN_GIA_M2["3-bed-semi"].value,
  "3-bed-detached": national.NDSS_MIN_GIA_M2["3-bed-detached"].value,
  "3-bed-bungalow": national.NDSS_MIN_GIA_M2["3-bed-bungalow"].value,
  "4-bed-terrace": national.NDSS_MIN_GIA_M2["4-bed-terrace"].value,
  "4-bed-semi": national.NDSS_MIN_GIA_M2["4-bed-semi"].value,
  "4-bed-detached": national.NDSS_MIN_GIA_M2["4-bed-detached"].value,
  "5-bed-detached": national.NDSS_MIN_GIA_M2["5-bed-detached"].value,
};

/**
 * Floor area each home is built at, m2.
 * - Market homes: the middle size really built nearby, and never under the
 *   smallest the space standard allows for that many bedrooms.
 * - Social homes, and councils we hold no evidence for: the standard's
 *   figure for the usual number of people (NDSS_MIN_GIA_M2).
 */
export function homeGiaM2(houseType: HouseTypeId, inputs: Pick<EngineInputs, "tenure" | "ndssMinGiaM2">, localAuthority: string): number {
  const built = inputs.tenure === "social" ? undefined : builtNearby(localAuthority)?.medianGiaM2[houseType];
  return inputs.ndssMinGiaM2?.[houseType] ?? (built ? Math.max(built, national.NDSS_SMALLEST_GIA_M2[houseType]) : NDSS_MIN_GIA_M2[houseType]);
}

/** Storeys assumed per house type, for footprint = GIA / storeys. Bungalow is single-storey by definition (confirmed from Fern Rise's own elevations); every other type is fixed at 2 for v0. */
export const STOREYS: Record<HouseTypeId, number> = {
  "2-bed-terrace": 2,
  "2-bed-semi": 2,
  "2-bed-detached": 2,
  "3-bed-terrace": 2,
  "3-bed-semi": 2,
  "3-bed-detached": 2,
  "3-bed-bungalow": 1,
  "4-bed-terrace": 2,
  "4-bed-semi": 2,
  "4-bed-detached": 2,
  "5-bed-detached": 2,
};

/**
 * Shape of a two-storey home, measured from the approved Slade Lane plans
 * (house-type sheets at 1:100, and the 1:500 planning layout).
 * External sizes, width x depth, against the floor area printed on the sheet:
 *
 *   Gainsborough 2-bed semi       4.8 x 8.0m    61.6 m2
 *   4.2.1        2-bed semi       5.9 x 8.1m    82.3 m2
 *   Lambourne    3-bed semi       5.6 x 8.7m    79.8 m2
 *   Lambourne    3-bed detached   5.7 x 8.7m    79.8 m2
 *   Lansdown     3-bed detached   6.0 x 8.7m    83.3 m2
 *   5.3.1        3-bed semi       5.9 x 9.4m    92.0 m2
 *   7.4.1        4-bed semi       6.4 x 10.7m  114.3 m2
 *   7.4.1        4-bed detached   6.6 x 10.7m  114.3 m2
 *
 * Both figures below are medians of those eight. Pond Bridge's approved
 * layout agrees (rows of 4.6-5.2m wide, 8.0-8.9m deep), but doesn't say
 * which home is which size. No approved plan we hold has a 5-bed, so its
 * shape is carried over, not measured.
 */
export const DEPTH_TO_WIDTH = 1.57;
/** External footprint of both floors ÷ internal floor area: the walls. Same source as DEPTH_TO_WIDTH. */
export const WALL_ALLOWANCE = 1.22;

/**
 * Bungalow depth, m. Informed by Fern Rise's approved plans (14.2-14.35m
 * wide x 8.3-9.4m deep including the integral garage), which the resulting
 * 13.4m market width already matches, so it is left as it was.
 */
export const BUNGALOW_DEPTH_M = 8;

/** External width and depth of one home, m, for its type and internal floor area. */
export function footprintM(houseType: HouseTypeId, giaM2: number): { widthM: number; depthM: number } {
  if (STOREYS[houseType] === 1) return { widthM: giaM2 / BUNGALOW_DEPTH_M, depthM: BUNGALOW_DEPTH_M };
  const widthM = Math.sqrt(((giaM2 / STOREYS[houseType]) * WALL_ALLOWANCE) / DEPTH_TO_WIDTH);
  return { widthM, depthM: widthM * DEPTH_TO_WIDTH };
}

/**
 * Outside size of a single garage, m. Councils commonly count one as a
 * parking space only from 3.0m x 6.0m inside (e.g. Monmouthshire,
 * Buckinghamshire, New Forest); 0.2m of wall each side makes 3.4m x 6.4m.
 * The garages at Beaconing Fields (18/0503/PA) measure about 3.4m wide. Some
 * councils ask for more: see garageInsideWidthM in their pack.
 */
export const GARAGE_INSIDE_WIDTH_M = 3;
const GARAGE_WALL_M = 0.2;
export const garageWidthM = (localInsideM: number | undefined) => (localInsideM ?? GARAGE_INSIDE_WIDTH_M) + 2 * GARAGE_WALL_M;
export const GARAGE_DEPTH_M = 6.4;

/** Homes that stand alone get a garage when garages are asked for; terraces and semis don't (the pattern at Beaconing Fields). */
export const canHaveGarage = (houseType: HouseTypeId): boolean => MAX_BLOCK_UNITS[houseType] === 1;

/** Internal floor area a footprint of this size really gives, m2: the reverse of footprintM. */
export function internalAreaM2(houseType: HouseTypeId, footprintAreaM2: number): number {
  return STOREYS[houseType] === 1 ? footprintAreaM2 : (footprintAreaM2 * STOREYS[houseType]) / WALL_ALLOWANCE;
}

/** Minimum distance between facing habitable-room windows on opposing plots. See national.ts for source. Editable via EngineInputs. */
export const BACK_TO_BACK_M = national.BACK_TO_BACK_M.value;

/** Minimum private garden (rear amenity space) depth. See national.ts for source. Editable via EngineInputs. */
export const MIN_GARDEN_DEPTH_M = national.MIN_GARDEN_DEPTH_M.value;

/** Off-street parking spaces required per dwelling. See national.ts for source — explicitly not a national standard, always check the local pack. Editable via EngineInputs. */
export const PARKING_SPACES_PER_UNIT = national.PARKING_SPACES_PER_UNIT.value;

/** Plan dimensions of a single on-plot parking space, m. See national.ts for source. */
export const PARKING_SPACE_WIDTH_M = national.PARKING_SPACE_WIDTH_M.value;
export const PARKING_SPACE_DEPTH_M = national.PARKING_SPACE_DEPTH_M.value;

/** Minimum carriageway width for a short access road serving housing. See national.ts for source. */
export const ROAD_WIDTH_M = national.ROAD_WIDTH_M.value;

/** Pavement width each side of a new road. See national.ts for source. */
export const PAVEMENT_WIDTH_M = national.PAVEMENT_WIDTH_M.value;

/** Turning head diameter for a dead-end road. See national.ts for source. */
export const MIN_BEND_RADIUS_M = national.MIN_BEND_RADIUS_M.value;
export const MAX_REVERSE_M = national.MAX_REVERSE_M.value;
export const PAST_JUNCTION_M = national.PAST_JUNCTION_M.value;
export const MIN_JUNCTION_ANGLE_DEG = national.MIN_JUNCTION_ANGLE_DEG.value;
export const TURNING_HEAD_DIAMETER_M = national.TURNING_HEAD_DIAMETER_M.value;

/** Maximum distance from a fire appliance's pumping position to a dwelling's entrance. See national.ts for source. */
export const MAX_FIRE_ACCESS_DISTANCE_M = national.MAX_FIRE_ACCESS_DISTANCE_M.value;

/**
 * Inward setback from the site boundary within which nothing may be
 * built (building footprints and private amenity space only — the
 * access road is allowed to meet the boundary at the entrance, since
 * that's definitionally where access is taken). This is a nominal v0
 * default, not a specific published standard — real schemes take this
 * from the site's actual boundary treatment (fences, retaining
 * structures, party-wall agreements). Editable via EngineInputs would be
 * a sensible future addition (not yet wired up).
 */
export const BOUNDARY_OFFSET_M = 1;

/**
 * Minimum gap between separate buildings/blocks (i.e. between the last
 * unit of one terrace/semi/detached block and the first unit of the
 * next). Source: a nominal fire/visual-separation convention — Approved
 * Document B and most UK design guides expect SOME clear gap between
 * unattached external walls, commonly around 1m minimum. This is
 * distinct from BACK_TO_BACK_M (rear-to-rear) and MIN_GARDEN_DEPTH_M
 * (front-to-back) — this is side-to-side, between blocks along the
 * street.
 *
 * Default (unchanged from before the tiers below existed). Kept as its
 * own export, still used directly by anything that doesn't pass
 * EngineInputs.sideGapTier — see SIDE_GAP_TIER_M for the editable
 * version.
 */
export const SIDE_GAP_M = 1;

/**
 * User-facing design-standard tiers for the side gap between blocks —
 * the real lever behind the plain-English "Tighter / Typical / Roomier"
 * control (see EngineInputs.sideGapTier). Resolved via
 * resolveSideGapM() in generateLayout.ts, never used to go BELOW the
 * sourced minimum above — "roomier" only ever widens.
 *
 * - tighter: exactly SIDE_GAP_M (1m) — today's existing default,
 *   unchanged, and the floor this engine will ever build at. This is
 *   already at the documented ~1m fire/visual-separation convention;
 *   nothing here goes any tighter than that sourced minimum.
 * - typical: 2m. A step up with no specific citation — flagged
 *   honestly as this engine's own modelling choice (same status as the
 *   "Generous (+20%)" NDSS toggle elsewhere), not a second sourced
 *   standard.
 * - roomier: 4m. Estimated BY EYE from the real Fern Rise, Neyland
 *   site plan (test-sites/source/fern-rise/PA-Plans_general-
 *   15092008.pdf, page 5, the 1:500 "Site Plan" sheet) against its own
 *   printed graphic scale bar — the gap between adjacent detached
 *   bungalow plots (e.g. plots 20/22, 14/16) reads as roughly 3-5m on
 *   that drawing, not pixel-measured precisely. Same eyeball-against-
 *   a-real-scale-bar method, and the same kind of error margin, this
 *   fixture's other measurements already use throughout test-sites/
 *   README.md — not a new, lower evidence bar invented for this one
 *   number. This is exactly the "general capability improvement...
 *   justified on its own terms" that same README flagged as future
 *   work when SIDE_GAP_M (1m) was found to under-space real detached
 *   schemes like this one.
 */
export const SIDE_GAP_TIER_M: Record<"tighter" | "typical" | "roomier", number> = {
  tighter: SIDE_GAP_M,
  typical: 2,
  roomier: 4,
};

/**
 * Maximum units per attached block, by ATTACHMENT FORM — independent of
 * bedroom count, since "semi" definitionally means a pair and "detached"
 * definitionally means never sharing a wall, regardless of how many
 * bedrooms that semi/detached house has. Only the terrace figure is
 * genuinely configurable: common UK streetscape convention breaks
 * terraces into runs of around 4-6 units for visual variety and to cap
 * cumulative party-wall runs; 6 is used here as the v0 default for every
 * bedroom count's terrace form.
 */
export const MAX_BLOCK_UNITS: Record<HouseTypeId, number> = {
  "2-bed-terrace": 6,
  "2-bed-semi": 2,
  "2-bed-detached": 1,
  "3-bed-terrace": 6,
  "3-bed-semi": 2,
  "3-bed-detached": 1,
  // Confirmed standalone from the site plan (each of the 9 plots is a
  // separate freestanding footprint with its own driveway, no shared walls).
  "3-bed-bungalow": 1,
  "4-bed-terrace": 6,
  "4-bed-semi": 2,
  "4-bed-detached": 1,
  "5-bed-detached": 1,
};

/**
 * Candidate-position search step, metres, along a side's frontage —
 * "full" (the default, used whenever EngineInputs.quality isn't set to
 * "draft") probes every 0.5m; "draft" probes every 2m, a deliberately
 * coarser/faster search intended for live use WHILE a user is dragging a
 * boundary vertex or the entrance (one full-quality recalculation on
 * release gets the best layout; draft just needs to be fast and still
 * valid while the pointer is moving). This is a search-granularity
 * trade-off, not a rule — draft can place fewer units than full (it's a
 * strict subset of the candidates full would try) but every unit it DOES
 * place passes the exact same hard-rule checks, so it's never less
 * correct, only less exhaustive. Both the engine (generateLayout.ts) and
 * the test harness (scripts/invariants.ts) import this same pair of
 * constants so the "no gap big enough for a smaller unit to fit"
 * tolerance — which is inherently a function of how finely the search
 * actually probed — stays consistent between what the engine checks and
 * what the harness independently re-checks, for either quality level.
 */
export const PROBE_STEP_M = 0.5;
export const DRAFT_PROBE_STEP_M = 2;

/**
 * One proper green on schemes this size and up, taking this share of the
 * site, and nowhere narrower than this. Modelling choices, NOT sourced
 * standards: enough to hold the drainage basin and play space real schemes
 * show (Sageston's basin alone is about 4% of its site). Replace with each
 * council's own open space policy as its rules are added.
 */
export const GREEN_FROM_HOMES = 10;
export const GREEN_SHARE = 0.05;
export const MIN_GREEN_WIDTH_M = 10;
/** A green must come this close to a pavement, so people can get to it. */
export const GREEN_TO_STREET_M = 4;
