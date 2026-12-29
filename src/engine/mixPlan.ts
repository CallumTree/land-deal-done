// Which house types the engine may place, and in what order it tries them.

import type { ResolvedJurisdiction } from "../rules/jurisdictions";
import { builtNearby } from "../rules/jurisdictions/builtNearby";
import { BUNGALOW_HOUSE_TYPE, expandSizeMixToHouseMix, SIZE_TIER_DEFINITIONS, SIZE_TIERS } from "./sizeTiers";
import type { EngineInputs, HouseTypeId, Metrics } from "./types";

export const HOUSE_TYPES: HouseTypeId[] = [
  "2-bed-terrace",
  "2-bed-semi",
  "2-bed-detached",
  "3-bed-terrace",
  "3-bed-semi",
  "3-bed-detached",
  "3-bed-bungalow",
  "4-bed-terrace",
  "4-bed-semi",
  "4-bed-detached",
  "5-bed-detached",
];

/**
 * Decides which mix the engine builds from, in priority order:
 *   1. `inputs.mix`: exact house types picked by hand.
 *   2. `inputs.sizeMix`: sizes picked by hand, spread over the ways each can be attached.
 *   3. `scheme: "likely"`: what has been built nearby, if we hold it. Not for
 *      social housing, whose mix follows the housing register.
 *   4. The council's own dwelling-mix evidence, or an equal split of small,
 *      medium and large where there is no council pack.
 */
export function resolveEffectiveHouseMix(inputs: EngineInputs, jurisdiction: ResolvedJurisdiction): { mix: Partial<Record<HouseTypeId, number>>; from: Metrics["mixFrom"] } {
  const some = (weights: object | undefined) => Object.values(weights ?? {}).some((w) => (w ?? 0) > 0);
  if (some(inputs.mix)) return { mix: inputs.mix!, from: "picked" };
  const bungalows = Math.max(0, inputs.bungalows ?? 0);
  if (some(inputs.sizeMix) || bungalows > 0) return { mix: { ...expandSizeMixToHouseMix(inputs.sizeMix ?? {}), ...(bungalows > 0 && { [BUNGALOW_HOUSE_TYPE]: bungalows }) }, from: "picked" };
  if (inputs.scheme === "likely" && inputs.tenure !== "social") {
    const built = builtNearby(jurisdiction.localAuthority);
    if (built) return { mix: built.homes, from: "nearby" };
  }
  if (!jurisdiction.localAppraisal) return { mix: expandSizeMixToHouseMix({ Small: 1, Medium: 1, Large: 1, XL: 0 }), from: "none" };
  const council = Object.fromEntries(SIZE_TIERS.map((t) => [t, jurisdiction.localAppraisal!.defaultAutoSizeMixPercent[t].value]));
  return { mix: expandSizeMixToHouseMix(council), from: "council" };
}

const DEFAULT_HOUSE_TYPES: HouseTypeId[] = ["2-bed-terrace", "3-bed-semi", "4-bed-detached"];

/** House types that share one target: a single type when types were hand-picked, a whole size when sizes were. */
export interface MixShare {
  types: HouseTypeId[];
  /** 0 to 1; all shares add up to 1. */
  share: number;
}

export interface MixPlan {
  cycle: HouseTypeId[];
  /** Target weight per type, missing for anything not requested. */
  weights: Partial<Record<HouseTypeId, number>>;
  shares: MixShare[];
}

/**
 * `byType`: exact types were picked, or counted from homes built nearby, so each is held to its own share.
 * Otherwise sizes were picked (or came from the council's evidence), and
 * how a 2-bed is attached stays the engine's choice: only the size is held.
 */
function sharesOf(weights: Partial<Record<HouseTypeId, number>>, byType: boolean): MixShare[] {
  const groups: HouseTypeId[][] = byType
    ? HOUSE_TYPES.map((t) => [t])
    : [...SIZE_TIERS.map((tier) => SIZE_TIER_DEFINITIONS[tier].forms), [BUNGALOW_HOUSE_TYPE]];
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
  return groups
    .map((types) => ({ types, share: types.reduce((sum, t) => sum + (weights[t] ?? 0), 0) / total }))
    .filter((g) => g.share > 0);
}

const LONGEST_CYCLE = 3000;

export function buildMixPlan(mix: Partial<Record<HouseTypeId, number>> | undefined, byType: boolean): MixPlan {
  // EngineInputs.mix's own doc comment says "missing types default to 0"
  // — the code used to default them to 1 instead, which would have
  // silently pulled bungalows into every unlabelled mix the moment a 4th
  // type existed. Missing really does mean 0 now; an explicit mix with
  // only "3-bed-bungalow" set builds bungalows only, nothing else.
  //
  // Round UP (not to nearest) for any positive weight. `inputs.mix`'s own
  // direct pro-view weights are always already integers, so ceil is a
  // no-op there — this only changes behaviour for sizeMix-derived
  // weights, which sizeTiers.expandSizeMixToHouseMix splits EQUALLY
  // across a tier's 3 forms (e.g. a tier weight of 1 becomes 0.333 per
  // form). Rounding to nearest turned every one of those into 0, so a
  // single-tier request like sizeMix={Small:1} ("All Small") had its
  // entire cycle vanish and silently fall back to DEFAULT_HOUSE_TYPES
  // below — which includes 3-bed-semi and 4-bed-detached, nothing like
  // what was actually asked for. Rounding up instead guarantees any
  // explicitly-requested nonzero tier/type is always represented by at
  // least one form, never discarded outright.
  //
  // The cycle has one entry per unit of weight, so a whole region's homes
  // (over 100,000) are scaled down first. The shares below stay exact.
  const total = HOUSE_TYPES.reduce((sum, t) => sum + Math.max(0, mix?.[t] ?? 0), 0);
  const scale = Math.min(1, LONGEST_CYCLE / total);
  const ceiledWeights = HOUSE_TYPES.map((t) => {
    const w = mix?.[t] ?? 0;
    return w > 0 ? Math.ceil(w * scale) : 0;
  });
  const cycle: HouseTypeId[] = [];
  for (let i = 0; i < HOUSE_TYPES.length; i++) {
    for (let k = 0; k < ceiledWeights[i]; k++) cycle.push(HOUSE_TYPES[i]);
  }
  if (cycle.length > 0) {
    const weights: Partial<Record<HouseTypeId, number>> = {};
    for (const t of HOUSE_TYPES) {
      const w = mix?.[t] ?? 0;
      if (w > 0) weights[t] = w;
    }
    return { cycle, weights, shares: sharesOf(weights, byType) };
  }
  // Nothing requested at all (mix omitted, or every weight came out 0) —
  // fall back to the original three-type equal mix. Bungalow stays
  // opt-in rather than joining the unlabelled default: it's provisional
  // (see rules.ts) and scheme-specific, not a general-purpose house type yet.
  const weights: Partial<Record<HouseTypeId, number>> = {};
  for (const t of DEFAULT_HOUSE_TYPES) weights[t] = 1;
  return { cycle: [...DEFAULT_HOUSE_TYPES], weights, shares: sharesOf(weights, true) };
}

/** Homes a share may run ahead of its target while a site is being filled, before it has to wait its turn. */
const AHEAD = 1;

const countOf = (g: MixShare, homes: { houseType: HouseTypeId }[]) => homes.reduce((n, h) => (g.types.includes(h.houseType) ? n + 1 : n), 0);

/**
 * The types that may be built next, in the order to try them: the cycle's
 * turn first, then whichever is furthest behind. A type that has had its
 * share is not in the list at all, however well it would fit. Small homes
 * fit almost anywhere, so letting them fill in used to turn a mix that
 * asked for 4 two-bed terraces into one with 16.
 *
 * `leftOut`: shares that turned out not to fit this site anywhere. The
 * rest are then held to their proportions of each other.
 */
export function dueTypes(plan: MixPlan, preferred: HouseTypeId, homes: { houseType: HouseTypeId }[], leftOut: MixShare[] = []): HouseTypeId[] {
  const shares = plan.shares.filter((g) => !leftOut.includes(g));
  const whole = shares.reduce((sum, g) => sum + g.share, 0);
  const behind = shares
    .map((g) => ({ g, by: (g.share / whole) * (homes.length + 1) - countOf(g, homes) }))
    .filter(({ by }) => by >= -AHEAD)
    .sort((a, b) => b.by - a.by)
    .flatMap(({ g }) => {
      const forms = g.types.filter((t) => (plan.weights[t] ?? 0) > 0);
      const built = new Map(forms.map((t) => [t, homes.filter((h) => h.houseType === t).length / plan.weights[t]!]));
      return forms.sort((a, b) => built.get(a)! - built.get(b)!);
    });
  return behind.includes(preferred) ? [preferred, ...behind.filter((t) => t !== preferred)] : behind;
}

/** How many more of this type there may be, out of `total` homes: its share, and the one over that lets every type be started. */
export function roomInMix(plan: MixPlan, type: HouseTypeId, homes: { houseType: HouseTypeId }[], total: number, leftOut: MixShare[] = []): number {
  const shares = plan.shares.filter((g) => !leftOut.includes(g));
  const g = shares.find((s) => s.types.includes(type));
  if (!g) return 0;
  // What's left out may have had its homes already: bungalows go in first. Where those came to less than their share,
  // nothing else makes up the difference. Where none fit at all, the rest has the whole site.
  const rest = total - leftOut.reduce((sum, s) => (countOf(s, homes) > 0 ? sum + Math.max(countOf(s, homes), s.share * total) : sum), 0);
  return Math.ceil((g.share / shares.reduce((sum, s) => sum + s.share, 0)) * rest) + 1 - countOf(g, homes);
}

/** Shares with no home at all: they don't fit this site. */
export const sharesWithNone = (plan: MixPlan, homes: { houseType: HouseTypeId }[]): MixShare[] => plan.shares.filter((g) => countOf(g, homes) === 0);

/** Homes over and above their share, beyond rounding. The search counts these as worth nothing. */
export function homesOffMix(plan: MixPlan, homes: { houseType: HouseTypeId }[]): number {
  return plan.shares.reduce((sum, g) => sum + Math.max(0, countOf(g, homes) - Math.ceil(g.share * homes.length)), 0);
}
