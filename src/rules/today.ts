// Pembrokeshire's cost figures are from its July 2024 viability report (tested
// at May 2024) and the road rates from 2024. Other councils' have dates of their own. These bring them up to date.
// Refresh when the Office for National Statistics updates the index
// ("Construction output price indices", table 2, quarterly).

/** What building new homes costs, Great Britain (2015 = 100). */
export const BUILD_INDEX = { "May 2024": 151.4, "Feb 2025": 153.6, "May 2025": 154.7, "Sep 2026": 162.7 } as const;
export type PricedAt = Exclude<keyof typeof BUILD_INDEX, "Sep 2026">;
export const riseSince = (then: PricedAt) => BUILD_INDEX["Sep 2026"] / BUILD_INDEX[then];
export const BUILD_COST_RISE = riseSince("May 2024");
/** A building cost from then, at today's prices, to £10. */
export const buildCostToday = (perSqm: number, then: PricedAt = "May 2024"): number => Math.round((perSqm * riseSince(then)) / 10) * 10;
export const buildCostRiseSource = (then: PricedAt = "May 2024") => `Up ${((riseSince(then) - 1) * 100).toFixed(1)}% since, by the ONS cost index for new homes`;
/** The same for roads and other infrastructure: 138.6 to 147.9. */
export const ROAD_COST_RISE = 147.9 / 138.6;

export const BUILD_COST_RISE_SOURCE = buildCostRiseSource();
export const ROAD_COST_RISE_SOURCE = `Up ${((ROAD_COST_RISE - 1) * 100).toFixed(1)}% since, by the ONS cost index for infrastructure`;
