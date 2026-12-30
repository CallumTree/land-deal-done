// How far a driver pulling out of the way in can see along the road, before
// the view crosses land that is neither the site nor the highway. Highways
// officers ask for this on every scheme. Hedges, walls, parked cars and
// dips aren't in the road shapes, so this is the most the view could be.

import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { BESIDE_M } from "./besideRoad";

/** The driver's eye is this far back from the kerb (Manual for Streets 7.7.6). */
export const EYE_BACK_M = 2.4;
/** A pavement, which belongs to the highway. Where the red line stands further back than this, so does next door's, as far as we can tell. */
const PAVEMENT_M = 2;
/** The kerb is followed by where it has been heading over this far, so a corner into a side road doesn't lead off down it. */
const HEADING_M = 12;
/** Further than any 40 mph road asks for. */
export const LOOK_M = 80;

/** How far you need to see for the speed traffic really does (Manual for Streets table 7.1, allowing for the bonnet). */
export const VIEW_NEEDED: { mph: number; m: number }[] = [
  { mph: 20, m: 25 },
  { mph: 30, m: 43 },
  { mph: 37, m: 59 },
];

export interface EntranceView {
  /** As seen from the site, looking out at the road. */
  leftM: number;
  rightM: number;
  eye: BNGPoint;
  left: BNGPoint;
  right: BNGPoint;
  /** The fastest road this is enough for, mph. null = not enough for 20. */
  suitsMph: number | null;
}

const inside = (p: BNGPoint, rings: BNGPolygon[]) => geo.pointInPolygon(p, rings[0]) && !rings.slice(1).some((hole) => geo.pointInPolygon(p, hole));

export function entranceView(entrance: BNGPoint, boundary: BNGPolygon, roads: BNGPolygon[][]): EntranceView | null {
  const near = roads.filter(([outer]) => outer?.length >= 3 && [0, 1].every((k) => Math.min(...outer.map((p) => p[k])) < entrance[k] + LOOK_M + 10 && Math.max(...outer.map((p) => p[k])) > entrance[k] - LOOK_M - 10));
  const onRoad = (p: BNGPoint) => near.some((r) => inside(p, r));

  // The side of the site the entrance is on, and straight out from it.
  let side = 0;
  let best = Infinity;
  boundary.forEach((a, i) => {
    const d = geo.distancePointToSegment(entrance, a, boundary[(i + 1) % boundary.length]);
    if (d < best) [best, side] = [d, i];
  });
  const u = geo.normalize(geo.sub(boundary[(side + 1) % boundary.length], boundary[side]));
  const turn = geo.signedArea(boundary) > 0 ? 1 : -1;
  const out: BNGPoint = [u[1] * turn, -u[0] * turn];
  const right: BNGPoint = [out[1], -out[0]];

  /** The kerb nearest the site, looking straight out from a point that may be a little on the road already. */
  const kerbFrom = (from: BNGPoint, look: BNGPoint, backM: number, onM: number): BNGPoint | null => {
    let was = onRoad(geo.add(from, geo.scale(look, -backM)));
    for (let d = -backM + 0.25; d <= onM; d += 0.25) {
      const is = onRoad(geo.add(from, geo.scale(look, d)));
      if (is && !was) return geo.add(from, geo.scale(look, d));
      was = is;
    }
    return null;
  };
  const kerb = kerbFrom(entrance, out, 3, BESIDE_M + 1);
  if (!kerb) return null;
  const eye = geo.sub(kerb, geo.scale(out, EYE_BACK_M));
  const vergeM = Math.max(PAVEMENT_M, geo.dot(geo.sub(kerb, entrance), out));

  const ours = (p: BNGPoint) =>
    geo.pointInPolygon(p, boundary) || near.some((r) => inside(p, r) || r[0].some((a, i) => geo.distancePointToSegment(p, a, r[0][(i + 1) % r[0].length]) <= vergeM));
  const clear = (to: BNGPoint) => {
    const far = geo.length(geo.sub(to, eye));
    for (let d = 0.5; d < far; d += 0.5) if (!ours(geo.add(eye, geo.scale(geo.sub(to, eye), d / far)))) return false;
    return true;
  };

  /** Follow the kerb one way until the view of it is blocked, or the road ends. */
  const follow = (way: BNGPoint): { m: number; at: BNGPoint } => {
    const kerbs = [kerb];
    let at = kerb;
    let sinceKerb = 0;
    let seen = { m: 0, at: kerb };
    for (let m = 1; m <= LOOK_M; m++) {
      const last = kerbs[kerbs.length - 1];
      const from = kerbs[Math.max(0, kerbs.length - HEADING_M)];
      const heading = kerbs.length < 4 ? way : geo.normalize(geo.sub(last, from));
      const next = geo.add(at, heading);
      // Across the road from the side the site is on, whichever way it has bent.
      const across: BNGPoint = way === right ? [-heading[1], heading[0]] : [heading[1], -heading[0]];
      const found = kerbFrom(next, across, 1.5, 1.5);
      if (found && geo.length(geo.sub(found, next)) <= 0.35 + 0.03 * sinceKerb) {
        at = found;
        kerbs.push(at);
        sinceKerb = 0;
      } else {
        // A side road, or a gap between two shapes: carry straight on past it.
        at = next;
        if (++sinceKerb > 20) return { m: LOOK_M, at: seen.at };
      }
      if (!clear(at)) return seen;
      seen = { m, at };
    }
    return seen;
  };
  const l = follow(geo.scale(right, -1));
  const r = follow(right);
  const least = Math.min(l.m, r.m);
  return { leftM: l.m, rightM: r.m, eye, left: l.at, right: r.at, suitsMph: VIEW_NEEDED.filter((v) => v.m <= least).at(-1)?.mph ?? null };
}
