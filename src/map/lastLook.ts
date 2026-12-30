// Where the map was last looked at while finding land, so coming back
// doesn't start from the whole country again.

import type { BNGPoint } from "@/engine/types";

const KEY = "arnor.look";
export interface Look {
  center: BNGPoint;
  /** Metres per pixel. */
  resolution: number;
}

export function lastLook(): Look | null {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "null") as Look | null;
    return l && l.center.length === 2 && [...l.center, l.resolution].every(Number.isFinite) ? l : null;
  } catch {
    return null;
  }
}

export function keepLook(l: Look) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    // No storage: it opens on the whole country next time.
  }
}
