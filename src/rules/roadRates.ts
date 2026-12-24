// What a new estate road costs, so roads can be priced off the layout
// itself. Devon County Council's own rates for costing new estate roads
// before it adopts them: the nearest council that publishes them, and the
// same year as the rest of the cost figures we hold (2024). Others for the
// same road and pavements: Birmingham £1,970 a metre (2026 to 2027).
// A lighting column every 30m is our assumption.

import * as rules from "../engine/rules";
import type { RoadSegment } from "../engine/types";
import { BUILD_COST_RISE, ROAD_COST_RISE, ROAD_COST_RISE_SOURCE } from "./today";

const CARRIAGEWAY_PER_M2 = 1130.81 / 5.5;
const PAVEMENT_PER_M = 89.8;
const LIGHTING_PER_M = 1436.5 / 30;
export const ROAD_RATE_SOURCE =
  `Devon County Council’s rates for new estate roads, 2024: £1,130.81 a metre for a 5.5m road, £89.80 for each pavement and £1,436.50 a street light, taken as one every 30m. ${ROAD_COST_RISE_SOURCE}. Other councils run up to about £2,000 a metre, so put in your own if you have one`;

const IN_2024 = CARRIAGEWAY_PER_M2 * rules.ROAD_WIDTH_M + 2 * PAVEMENT_PER_M + LIGHTING_PER_M;
/** £ for each metre of new road, with a pavement each side. */
export const ROAD_PER_M = Math.round((IN_2024 * ROAD_COST_RISE) / 10) * 10;

/** A turning circle, as metres of road costing the same: the part that isn't already the road running through it. */
const HEAD = rules.TURNING_HEAD_DIAMETER_M;
export const HEAD_AS_ROAD_M = (HEAD * (HEAD - rules.ROAD_WIDTH_M - 2 * rules.PAVEMENT_WIDTH_M) * CARRIAGEWAY_PER_M2) / IN_2024;

/** How much road this layout needs, turning circles included. */
export function roadToBuild(roads: RoadSegment[], heads: number): { roadM: number; heads: number; asRoadM: number } {
  const roadM = roads.reduce((sum, r) => sum + r.centerlineBng.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - r.centerlineBng[i][0], p[1] - r.centerlineBng[i][1]), 0), 0);
  return { roadM, heads, asRoadM: roadM + heads * HEAD_AS_ROAD_M };
}

/**
 * Metres of road a home usually needs, turning circles included: the four
 * real schemes in test-sites with their own mix of homes, laid out by the
 * engine. Only used to split the council's one figure for "external works"
 * into roads and everything else, so a scheme with a usual amount of road
 * costs what the council's report says and one with more costs more.
 */
export const USUAL_ROAD_M_PER_HOME = 6.8;

/** What's left of the council's 2024 figure for everything outside the house once the usual road is taken off, at today's prices. */
export const plotWorksPerHome = (externalWorksIn2024: number): number => Math.max(0, externalWorksIn2024 - USUAL_ROAD_M_PER_HOME * IN_2024) * BUILD_COST_RISE;
