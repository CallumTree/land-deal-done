// The bin lorry councils test new roads with, and the shape it takes up.
//
// Its sizes are printed on swept path drawings all over the country, e.g.
// Aylesbury (programmeofficers.co.uk CD3.2.7), Burghfield Common (West
// Berkshire CD2.43) and Chelmsford (CD209): a Phoenix 2 Duo on an Elite 6x4
// chassis, 11.2 m long, turning in 9.5 m kerb to kerb.

import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { hull } from "@/map/greens";

export const LORRY = {
  lengthM: 11.2,
  widthM: 2.53,
  /** Front bumper to front axle. */
  frontM: 1.67,
  /** Front axle to the middle of the back pair: 4.815 to the first, 1.385 between them. */
  wheelbaseM: 4.815 + 1.385 / 2,
  trackM: 2.5,
  /** Radius the outside front wheel runs round on full lock. */
  kerbToKerbM: 9.5,
  source: "Phoenix 2 Duo refuse vehicle, as used on councils’ swept path drawings",
} as const;

/** How far the body may swing over the pavement, m. Pavements are 2 m wide. */
export const SWING_M = 0.5;
/** Birmingham and Suffolk both ask for it to turn in three moves or fewer: forward, back, forward. */
export const MOVES_ALLOWED = 3;

export const BEHIND_M = LORRY.lengthM - LORRY.frontM - LORRY.wheelbaseM;
export const AHEAD_M = LORRY.wheelbaseM + LORRY.frontM;
/** Tightest circle for the middle of the back axle, which is the point everything here steers by. */
export const TIGHTEST_M = Math.sqrt(LORRY.kerbToKerbM ** 2 - LORRY.wheelbaseM ** 2) - LORRY.trackM / 2;

/** Where the middle of the back axle is and which way the lorry faces, radians anticlockwise from east. */
export interface Pose {
  x: number;
  y: number;
  turn: number;
  /** Reversing into this spot. */
  back: boolean;
}

/** The four wheels that count, back then front: how far ahead of the back axle, and how far to the left. */
export const WHEELS: [number, number][] = [0, LORRY.wheelbaseM].flatMap((u) => [-1, 1].map((side): [number, number] => [u, (side * LORRY.trackM) / 2]));

export const wheelAt = ({ x, y, turn }: Pose, [u, v]: [number, number]): BNGPoint => [x + Math.cos(turn) * u - Math.sin(turn) * v, y + Math.sin(turn) * u + Math.cos(turn) * v];

/** The lorry's four corners, seen from above: back right, front right, front left, back left. */
export function bodyAt({ x, y, turn }: Pose): BNGPolygon {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (u: number, v: number): BNGPoint => [x + c * u - s * v, y + s * u + c * v];
  const half = LORRY.widthM / 2;
  return [at(-BEHIND_M, -half), at(AHEAD_M, -half), at(AHEAD_M, half), at(-BEHIND_M, half)];
}

/**
 * All the ground the lorry covers, a stretch at a time: `to` is the pose each
 * stretch ends at. Short ones in the turns, so the edge comes out smooth.
 */
export function groundCovered(poses: Pose[]): { to: number; ring: BNGPolygon }[] {
  const out: { to: number; ring: BNGPolygon }[] = [];
  let from = 0;
  for (let i = 1; i < poses.length; i++) {
    const [a, b] = [poses[from], poses[i]];
    const turned = Math.abs(Math.atan2(Math.sin(b.turn - a.turn), Math.cos(b.turn - a.turn)));
    if (i < poses.length - 1 && turned < 0.06 && Math.hypot(b.x - a.x, b.y - a.y) < 4 && poses[i + 1].back === b.back) continue;
    out.push({ to: i, ring: hull([...bodyAt(a), ...bodyAt(b)]) });
    from = i;
  }
  return out;
}
