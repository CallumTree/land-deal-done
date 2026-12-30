// How a piece of land lies: its fall, its lowest and highest places, and
// how steep it is on the whole.

import { heightAt, type Ground } from "@/engine/ground";
import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";

export interface Slope {
  low: { p: BNGPoint; z: number };
  high: { p: BNGPoint; z: number };
  /** The slope half the site is steeper than, as a share: 0.05 is 1 in 20. */
  typical: number;
}

export function slopeOf(g: Ground, site: BNGPolygon): Slope | null {
  const step = Math.max(4, Math.sqrt(geo.area(site)) / 40);
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const slopes: number[] = [];
  let low: Slope["low"] | null = null;
  let high: Slope["high"] | null = null;
  const seen = (p: BNGPoint) => {
    const z = heightAt(g, p);
    if (!low || z < low.z) low = { p, z };
    if (!high || z > high.z) high = { p, z };
  };
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) {
    for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) {
      if (!geo.pointInPolygon([x, y], site)) continue;
      seen([x, y]);
      // Over 10m, about the width of a house: anything finer is a bump.
      slopes.push(Math.hypot(heightAt(g, [x + 5, y]) - heightAt(g, [x - 5, y]), heightAt(g, [x, y + 5]) - heightAt(g, [x, y - 5])) / 10);
    }
  }
  site.forEach(seen);
  slopes.sort((a, b) => a - b);
  return low && high ? { low, high, typical: slopes[Math.floor(slopes.length / 2)] ?? 0 } : null;
}

/** "1 in 14", or "level" where nobody would notice. */
export const oneIn = (share: number) => (share < 0.01 ? "level" : `1 in ${Math.round(1 / share)}`);
