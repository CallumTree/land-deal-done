// User-facing house "size" tiers — Small/Medium/Large/XL — and which real
// HouseTypeIds the engine may place for each. The user only ever picks a
// size; which of terrace/semi/detached actually gets built at any given
// position is the engine's own decision, made by generateLayout.ts's
// existing placement search (try the preferred form, fall back through
// the others that fit) — this module only defines the candidate forms per
// tier and documents the mapping, it contains no placement logic itself.

import type { HouseTypeId } from "./types";

export type SizeTier = "Small" | "Medium" | "Large" | "XL";
export const SIZE_TIERS: SizeTier[] = ["Small", "Medium", "Large", "XL"];

export interface SizeTierDefinition {
  tier: SizeTier;
  bedrooms: number;
  /** Real HouseTypeIds the engine may place for this tier (bungalows are separate). */
  forms: HouseTypeId[];
  /** Why this bedroom count maps to this tier, and why these forms (and not others) are offered. */
  note: string;
}

/**
 * Bedroom counts are a direct, definitional mapping (Small=2-bed ...
 * XL=5-bed) — there's nothing to "source" about the mapping itself, only
 * about which FORMS exist for each. NDSS itself doesn't vary GIA by
 * attachment form (terrace/semi/detached), only by bedroom count,
 * bed-space count and storeys (DCLG NDSS, March 2015, Table 1) — so every
 * form within a tier shares the exact same sourced NDSS minimum as the
 * tier's bedroom count (see rules.ts/national.ts NDSS_MIN_GIA_M2).
 *
 * XL (5-bed) offers detached only: 5-bed terrace/semi homes are a
 * realism judgment call this engine declines to make up data for — in UK
 * volume housebuilding a 5-bed home is practically always built detached;
 * fabricating 5-bed-terrace/5-bed-semi NDSS/footprint entries with no
 * real scheme or published convention behind them would be exactly the
 * kind of invented figure this project's brief rules out. If a real
 * 5-bed terrace/semi scheme turns up as evidence later, add the type
 * then, sourced to that scheme.
 */
export const SIZE_TIER_DEFINITIONS: Record<SizeTier, SizeTierDefinition> = {
  Small: {
    tier: "Small",
    bedrooms: 2,
    forms: ["2-bed-terrace", "2-bed-semi", "2-bed-detached"],
    note: "2-bed homes are commonly built in all three attached forms in UK estates — all three offered.",
  },
  Medium: {
    tier: "Medium",
    bedrooms: 3,
    forms: ["3-bed-terrace", "3-bed-semi", "3-bed-detached"],
    note: "3-bed homes are commonly built in all three attached forms — all three offered. Bungalows are separate.",
  },
  Large: {
    tier: "Large",
    bedrooms: 4,
    forms: ["4-bed-terrace", "4-bed-semi", "4-bed-detached"],
    note: "4-bed terraces (townhouses) are less common than semi/detached but genuinely built — all three offered.",
  },
  XL: {
    tier: "XL",
    bedrooms: 5,
    forms: ["5-bed-detached"],
    note: "Detached only — see this file's header comment for why terrace/semi 5-bed variants aren't modelled.",
  },
};

/** Bungalows are one type of their own, beside the four sizes. Their size is what gets built nearby, whatever the bedrooms (see builtNearby.ts). */
export const BUNGALOW_HOUSE_TYPE: HouseTypeId = "3-bed-bungalow";

/**
 * Sizes into house types. Each size's weight is split equally between a
 * terrace, a semi and a detached house: only a starting order, as the
 * engine holds the size to its share and picks how it is attached.
 */
export function expandSizeMixToHouseMix(sizeMix: Partial<Record<SizeTier, number>>): Partial<Record<HouseTypeId, number>> {
  const result: Partial<Record<HouseTypeId, number>> = {};
  for (const tier of SIZE_TIERS) {
    const weight = Math.max(0, sizeMix[tier] ?? 0);
    if (weight <= 0) continue;
    const { forms } = SIZE_TIER_DEFINITIONS[tier];
    for (const f of forms) result[f] = (result[f] ?? 0) + weight / forms.length;
  }
  return result;
}
