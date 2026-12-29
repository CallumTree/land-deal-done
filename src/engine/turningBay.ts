// Where a bin lorry turns round at a dead end: a short stub off one side of
// the road, a little way back from its end. The lorry drives past, backs in
// and drives out. It's how approved estates do it. Slade Lane's reach about
// 13m from the middle of the road with about 12m of road beyond them, and the
// ones here are the smallest an 11.2m lorry gets round in three moves
// (`npm run test:lorry`).

import * as geo from "./geometry";
import { pathAt, pathLength } from "./roadPath";
import * as rules from "./rules";
import type { BNGPoint, BNGPolygon } from "./types";

const HALF = rules.ROAD_WIDTH_M / 2;
export const BAY = rules.TURNING_BAY_M;
/** The least road that has room for a bay and somewhere to pull past it. */
export const LEAST_DEAD_END_M = BAY + HALF + rules.PAVEMENT_WIDTH_M;
/** The middle of the bay this far back from the end. No further than a lorry may back up. */
const BACK_M = [BAY, BAY + 4, BAY + 8];
/** The one that leaves room for a home beside the road beyond the bay, or the nearest the end if none does. */
export const backFor = (homeWidthM: number): number => BACK_M.find((m) => m - HALF - rules.PAVEMENT_WIDTH_M >= homeWidthM) ?? BACK_M[0];

/** Its four corners. The first two are on the middle of the road, the last two at its far end. */
function bayAt(path: BNGPoint[], backM: number, side: 1 | -1): BNGPolygon {
  const { point, dir } = pathAt(path, pathLength(path) - backM);
  const out: BNGPoint = [-dir[1] * side, dir[0] * side];
  const at = (along: number, across: number): BNGPoint => geo.add(point, geo.add(geo.scale(dir, along), geo.scale(out, across)));
  return [at(-HALF, 0), at(HALF, 0), at(HALF, BAY), at(-HALF, BAY)];
}

/** Every place on a road a bay could go, whether or not there's room, best first for homes this wide. */
export function baysOn(path: BNGPoint[], homeWidthM = 0): BNGPolygon[] {
  const first = backFor(homeWidthM);
  return [first, ...BACK_M.filter((m) => m !== first)].filter((m) => pathLength(path) - m >= HALF).flatMap((m) => [bayAt(path, m, 1), bayAt(path, m, -1)]);
}

const middle = (a: BNGPoint, b: BNGPoint): BNGPoint => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Its own middle line, from the middle of the road to the far end. */
export const bayLine = (bay: BNGPolygon): [BNGPoint, BNGPoint] => [middle(bay[0], bay[1]), middle(bay[2], bay[3])];

/** The part beyond the road and its pavement, with a pavement of its own on the other three sides. */
export function bayWithPavement(bay: BNGPolygon): BNGPolygon {
  const along = geo.scale(geo.normalize(geo.sub(bay[1], bay[0])), rules.PAVEMENT_WIDTH_M);
  const out = geo.normalize(geo.sub(bay[3], bay[0]));
  const near = geo.scale(out, HALF + rules.PAVEMENT_WIDTH_M);
  const far = geo.scale(out, rules.PAVEMENT_WIDTH_M);
  return [geo.sub(geo.add(bay[0], near), along), geo.add(geo.add(bay[1], near), along), geo.add(geo.add(bay[2], far), along), geo.sub(geo.add(bay[3], far), along)];
}
export const BAY_WITH_PAVEMENT_M2 = (BAY - HALF) * (rules.ROAD_WIDTH_M + 2 * rules.PAVEMENT_WIDTH_M);
