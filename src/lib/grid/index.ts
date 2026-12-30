// Longitude and latitude to National Grid metres and back, to within a few
// centimetres. proj4 alone is up to about 5 m out in Britain, which is enough
// to put a red line in the wrong garden. The table puts it right: see
// scripts/grid-shift.py.

import proj4 from "proj4";
import type { BNGPoint } from "@/engine/types";
import { EPSG_27700_PROJ4 } from "@/lib/grid/bng";
import shift from "./shift.json";

/** How far proj4 is out here, m. Nothing is known out at sea, so nothing is put right there. */
function outBy([x, y]: BNGPoint): [number, number] {
  const [i, j] = [Math.floor(x / shift.stepM), Math.floor(y / shift.stepM)];
  const [fx, fy] = [x / shift.stepM - i, y / shift.stepM - j];
  const corners = [[i, j, (1 - fx) * (1 - fy)], [i + 1, j, fx * (1 - fy)], [i, j + 1, (1 - fx) * fy], [i + 1, j + 1, fx * fy]];
  let [e, n, share] = [0, 0, 0];
  for (const [a, b, w] of corners) {
    const at = b * shift.wide + a;
    const [de, dn] = a >= 0 && a < shift.wide && b >= 0 ? [shift.e[at], shift.n[at]] : [null, null];
    if (de == null || dn == null) continue;
    e += de * w;
    n += dn * w;
    share += w;
  }
  return share > 0 ? [e / share / 100, n / share / 100] : [0, 0];
}

export function toGrid(lonLat: [number, number]): BNGPoint {
  const p = proj4("WGS84", EPSG_27700_PROJ4, lonLat) as BNGPoint;
  const [e, n] = outBy(p);
  return [p[0] + e, p[1] + n];
}

export function fromGrid(p: BNGPoint): [number, number] {
  const [e, n] = outBy(p);
  return proj4(EPSG_27700_PROJ4, "WGS84", [p[0] - e, p[1] - n]) as [number, number];
}
