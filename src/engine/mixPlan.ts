// Which house types the engine may place, and in what order it tries them.

import type { ResolvedJurisdiction } from "../rules/jurisdictions";
import { expandSizeMixToHouseMix, SIZE_TIERS } from "./sizeTiers";
import type { EngineInputs, HouseTypeId } from "./types";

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
 * Decides which mix the engine actually builds from, in priority order:
 *   1. `inputs.mix` (pro/advanced override) — any real HouseTypeId weight
 *      given at all wins outright, exactly as before this feature existed.
 *   2. `inputs.sizeMix` (the simplified Small/Medium/Large/XL control) —
 *      expanded into real HouseTypeId weights via sizeTiers.ts.
 *   3. "Auto" — the resolved jurisdiction's own sourced dwelling-mix
 *      evidence (see pembrokeshire.ts's defaultAutoSizeMixPercent), or an
 *      equal Small/Medium/Large split with XL excluded if no local pack
 *      is resolved at all (there's nothing council-specific to fall back
 *      on in that case, so this stays a flat, clearly-unsourced default
 *      rather than inventing evidence).
 */
export function resolveEffectiveHouseMix(
  inputs: EngineInputs,
  jurisdiction: ResolvedJurisdiction
): Partial<Record<HouseTypeId, number>> {
  if (inputs.mix && Object.values(inputs.mix).some((w) => (w ?? 0) > 0)) {
    return inputs.mix;
  }
  const includeBungalows = inputs.includeBungalows ?? false;
  if (inputs.sizeMix && Object.values(inputs.sizeMix).some((w) => (w ?? 0) > 0)) {
    return expandSizeMixToHouseMix(inputs.sizeMix, includeBungalows);
  }
  const autoSizeMix = jurisdiction.localAppraisal
    ? Object.fromEntries(SIZE_TIERS.map((t) => [t, jurisdiction.localAppraisal!.defaultAutoSizeMixPercent[t].value]))
    : { Small: 1, Medium: 1, Large: 1, XL: 0 };
  return expandSizeMixToHouseMix(autoSizeMix, includeBungalows);
}

const DEFAULT_HOUSE_TYPES: HouseTypeId[] = ["2-bed-terrace", "3-bed-semi", "4-bed-detached"];

export interface MixPlan {
  cycle: HouseTypeId[];
  /** Raw (non-ceiled) target weight per type, 0 for anything not requested. Used to compute each type's TARGET share for the mix-tolerance ordering below — not itself a placement order. */
  weights: Partial<Record<HouseTypeId, number>>;
  /** Sum of `weights` — 0 only when the mix fell all the way back to DEFAULT_HOUSE_TYPES (an unweighted 1/1/1 fallback is used for target-share purposes in that case). */
  totalWeight: number;
}

export function buildMixPlan(mix: Partial<Record<HouseTypeId, number>> | undefined): MixPlan {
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
  const ceiledWeights = HOUSE_TYPES.map((t) => {
    const w = mix?.[t] ?? 0;
    return w > 0 ? Math.ceil(w) : 0;
  });
  const cycle: HouseTypeId[] = [];
  for (let i = 0; i < HOUSE_TYPES.length; i++) {
    for (let k = 0; k < ceiledWeights[i]; k++) cycle.push(HOUSE_TYPES[i]);
  }
  if (cycle.length > 0) {
    const weights: Partial<Record<HouseTypeId, number>> = {};
    let totalWeight = 0;
    for (const t of HOUSE_TYPES) {
      const w = mix?.[t] ?? 0;
      if (w > 0) {
        weights[t] = w;
        totalWeight += w;
      }
    }
    return { cycle, weights, totalWeight };
  }
  // Nothing requested at all (mix omitted, or every weight came out 0) —
  // fall back to the original three-type equal mix. Bungalow stays
  // opt-in rather than joining the unlabelled default: it's provisional
  // (see rules.ts) and scheme-specific, not a general-purpose house type yet.
  const weights: Partial<Record<HouseTypeId, number>> = {};
  for (const t of DEFAULT_HOUSE_TYPES) weights[t] = 1;
  return { cycle: [...DEFAULT_HOUSE_TYPES], weights, totalWeight: DEFAULT_HOUSE_TYPES.length };
}

/**
 * How far a type's running share may run ahead of its target share
 * (from the active mix's own weights) before the placement search
 * stops preferring it over an under-represented type that also
 * physically fits. 0.10 = 10 percentage points — a deliberate BAND,
 * not an exact match requirement: small positions-vs-geometry noise
 * (e.g. a run of terraces that happens to fit three in a row) is
 * expected and fine; what this stops is the mix collapsing entirely
 * onto whichever single type is easiest to pack (see the comment on
 * orderTypesForMixTolerance below for the failure mode this fixes).
 */
const MIX_TOLERANCE_BAND = 0.1;

/**
 * The placement loops below try a list of house types at each
 * candidate position, in order, and build the first one that fits.
 * Before this existed, that order was always [preferred-by-cycle,
 * ...everything else by ascending frontage] — and because the
 * smallest-frontage type (2-bed-terrace) fits in almost any gap a
 * larger preferred type doesn't, every position where the cycle's
 * current "turn" didn't physically fit fell through to 2-bed-terrace
 * as the universal filler. Over a whole site that starves the larger
 * types the mix evidence actually calls for — confirmed directly on
 * the Milford Haven fixture (102/102 placed units were 2-bed-terrace,
 * despite an Auto mix targeting roughly a third Small/under half
 * Medium/a fifth Large).
 *
 * Fix: reorder the *in-mix* types (weight > 0) by how far UNDER their
 * own target share they currently are, each time a position is
 * probed — the cycle's nominal preferred type still goes first as
 * long as it isn't running more than MIX_TOLERANCE_BAND ahead of its
 * target, but once a type has run that far ahead, a still-behind type
 * gets first refusal instead, even if the cycle "says" otherwise.
 * Out-of-mix types are never placed: a gap nothing chosen can fill
 * stays empty and is reported in Metrics.mixNote, rather than being
 * silently filled with a home the user didn't ask for.
 */
export function orderTypesForMixTolerance(mixPlan: MixPlan, preferredType: HouseTypeId, placedSoFar: { houseType: HouseTypeId }[]): HouseTypeId[] {
  const { weights, totalWeight } = mixPlan;
  const totalPlaced = placedSoFar.length;
  const deficit = (t: HouseTypeId): number => {
    const target = (weights[t] ?? 0) / totalWeight;
    const current = totalPlaced > 0 ? placedSoFar.filter((p) => p.houseType === t).length / totalPlaced : 0;
    return target - current; // positive = under-represented vs its target share
  };

  const inMixTypes = HOUSE_TYPES.filter((t) => (weights[t] ?? 0) > 0);
  const rankedByDeficit = [...inMixTypes].sort((a, b) => deficit(b) - deficit(a));

  return (weights[preferredType] ?? 0) > 0 && deficit(preferredType) >= -MIX_TOLERANCE_BAND
    ? [preferredType, ...rankedByDeficit.filter((t) => t !== preferredType)]
    : rankedByDeficit;
}
