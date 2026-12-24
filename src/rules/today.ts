// The council's cost figures are from its July 2024 viability report (tested
// at May 2024) and the road rates from 2024. These bring them up to date.
// Refresh when the Office for National Statistics updates the index
// ("Construction output price indices", table 2, quarterly).

/** What building new homes costs, Great Britain: 151.4 in May 2024, 162.7 in September 2026. */
export const BUILD_COST_RISE = 162.7 / 151.4;
/** The same for roads and other infrastructure: 138.6 to 147.9. */
export const ROAD_COST_RISE = 147.9 / 138.6;

const INDEX = "Office for National Statistics, Construction output price indices, September 2026";
export const BUILD_COST_RISE_SOURCE = `Moved from May 2024 to September 2026 by the cost of building new homes, up ${((BUILD_COST_RISE - 1) * 100).toFixed(1)}% (${INDEX})`;
export const ROAD_COST_RISE_SOURCE = `Moved from 2024 to September 2026 by the cost of building infrastructure, up ${((ROAD_COST_RISE - 1) * 100).toFixed(1)}% (${INDEX})`;
