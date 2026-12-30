// The public roads round a site and the buildings on it, as /api/roads
// returns them. All National Grid metres.

import type { BNGPolygon } from "@/engine/types";

export interface Building {
  outline: BNGPolygon;
  /** Somebody lives there, as far as the map knows. */
  home: boolean;
  /** Up before 1919, as far as the map knows. */
  old?: boolean;
  farm?: boolean;
}

export type RoadsResponse =
  | {
      status: "ok";
      /** The surface vehicles drive on, kerb to kerb: each one its outline, then any holes. */
      roads: BNGPolygon[][];
      /** Everything standing there bigger than a shed. Null when that map didn't answer. */
      buildings: Building[] | null;
    }
  | { status: "unavailable"; reason: "bad-input" | "no-key" | "refused" | "upstream-failed" };

/** Requests go by squares of this size, so a small change to a site asks for nothing new. */
const SQUARE_M = 100;
/** How far beyond the site to look. */
const AROUND_M = 40;
export const MOST_ACROSS_M = 2500;

/** "west,south,east,north" for the roads round a site. */
export function areaRound(boundary: BNGPolygon): string {
  const xs = boundary.map((p) => p[0]);
  const ys = boundary.map((p) => p[1]);
  const down = (v: number) => Math.floor((v - AROUND_M) / SQUARE_M) * SQUARE_M;
  const up = (v: number) => Math.ceil((v + AROUND_M) / SQUARE_M) * SQUARE_M;
  return [down(Math.min(...xs)), down(Math.min(...ys)), up(Math.max(...xs)), up(Math.max(...ys))].join();
}

export function readArea(text: string | null): [number, number, number, number] | null {
  const n = (text ?? "").split(",").map(Number);
  if (n.length !== 4 || n.some((v) => !Number.isInteger(v) || v % SQUARE_M !== 0)) return null;
  const [w, s, e, north] = n;
  return w >= 0 && s >= 0 && e <= 700_000 && north <= 1_300_000 && e > w && north > s && e - w <= MOST_ACROSS_M && north - s <= MOST_ACROSS_M ? [w, s, e, north] : null;
}
