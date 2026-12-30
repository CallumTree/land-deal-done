// The engine only ever places house types the chosen mix asks for. When
// they don't all fit, this says so in one plain sentence, so a short
// count is never mistaken for a full site (Metrics.mixNote).

import { SIZE_TIERS, SIZE_TIER_DEFINITIONS, BUNGALOW_HOUSE_TYPE } from "./sizeTiers";
import type { HouseTypeId, Metrics, PlacedPlot } from "./types";

/** Share a group may fall behind its target before it's worth mentioning, on top of being at least a whole home short. */
const SHORTFALL_SHARE = 0.1;

function typeName(t: HouseTypeId, n: number): string {
  if (t === "3-bed-bungalow") return n === 1 ? "bungalow" : "bungalows";
  const [beds, , form] = t.split("-");
  if (form === "detached") return `${beds}-bed detached ${n === 1 ? "home" : "homes"}`;
  return `${beds}-bed ${n === 1 ? form : `${form}s`}`;
}

/** In words up to nine, so a count never runs into "4-bed". */
const inWords = (n: number) => ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] ?? String(n);

interface MixGroup {
  weight: number;
  placed: number;
  name: (n: number) => string;
}

export function buildMixNote(
  from: Metrics["mixFrom"],
  /** Shares are held type by type, not size by size. */
  byType: boolean,
  weights: Partial<Record<HouseTypeId, number>>,
  plots: PlacedPlot[],
  roomForOtherTypes: boolean,
  /** Homes in the mix were left out because their type had had its share. */
  heldBack: boolean
): string | null {
  const count = (types: HouseTypeId[]) => plots.filter((p) => types.includes(p.houseType)).length;
  const weigh = (types: HouseTypeId[]) => types.reduce((s, t) => s + (weights[t] ?? 0), 0);

  const groups: MixGroup[] = (
    byType
      ? (Object.keys(weights) as HouseTypeId[]).map((t) => ({ weight: weights[t] ?? 0, placed: count([t]), name: (n: number) => typeName(t, n) }))
      : [
          ...SIZE_TIERS.map((tier) => {
            const { forms, bedrooms } = SIZE_TIER_DEFINITIONS[tier];
            return { weight: weigh(forms), placed: count(forms), name: (n: number) => `${bedrooms}-bed ${n === 1 ? "home" : "homes"}` };
          }),
          { weight: weigh([BUNGALOW_HOUSE_TYPE]), placed: count([BUNGALOW_HOUSE_TYPE]), name: (n: number) => typeName(BUNGALOW_HOUSE_TYPE, n) },
        ]
  ).filter((g) => g.weight > 0);
  if (groups.length === 0) return null;

  const totalWeight = groups.reduce((s, g) => s + g.weight, 0);
  const total = plots.length;
  const whose = from === "picked" ? "your mix" : from === "nearby" ? "the mix built nearby" : "the council mix";
  const parts: string[] = [];

  if (total === 0) {
    if (roomForOtherTypes) parts.push(`None of the homes in ${whose} fit here.`);
  } else if (groups.length === 1) {
    if (roomForOtherTypes) parts.push(`Only ${total} of your ${groups[0].name(2)} fit.`);
  } else {
    for (const g of groups) {
      const target = (g.weight / totalWeight) * total;
      if (target - g.placed < 1 || (target - g.placed) / total <= SHORTFALL_SHARE) continue;
      parts.push(
        g.placed === 0
          ? `No ${g.name(2)} fit, though ${whose} asks for about ${Math.round(target)}.`
          : `Only ${inWords(g.placed)} ${g.name(g.placed)} ${g.placed === 1 ? "fits" : "fit"}, though ${whose} asks for about ${Math.round(target)}.`
      );
    }
  }
  if (roomForOtherTypes) parts.push(total === 0 ? "A smaller type would." : "A smaller type would fit in the space left.");
  // Only worth saying next to a shortfall: it explains the empty land.
  else if (heldBack && parts.length > 0) parts.push("More would fit with a different mix.");
  return parts.length > 0 ? parts.join(" ") : null;
}
