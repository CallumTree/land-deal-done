// What /api/site-checks says about a piece of land: which open maps it
// falls on, which it's clear of, and which couldn't be read. What each one
// means, costs and needs is in what.ts.

import type { BNGPolygon } from "@/engine/types";

export type Nation = "W" | "E" | "S";

export const CHECK_IDS = [
  "buildings",
  "flooding",
  "nitrogen",
  "phosphorus",
  "water-source",
  "wildlife-europe",
  "wildlife-uk",
  "ancient-woodland",
  "protected-trees",
  "monument",
  "listed",
  "conservation-area",
  "historic-park",
  "national-park",
  "national-landscape",
  "green-belt",
  "best-farmland",
  "common-land",
  "old-landfill",
  "coal",
  "titles",
  "radon",
  "trees",
  "bats",
  "newts",
] as const;
export type CheckId = (typeof CHECK_IDS)[number];
/** These come with their own shapes, so they're worked out from those: siteLayers for flooding, lib/nature for the rest. */
export type MapId = Exclude<CheckId, "flooding" | "trees" | "bats" | "newts">;

export interface Hit {
  id: MapId;
  /** On the site itself. False = only near it. */
  onSite: boolean;
  /** How far out was looked, m. Only for what's near and not on it. */
  withinM: number;
  /** What it's called, most important first. */
  names: string[];
  /** The one thing that changes what it means: the zone, the grade, the share of homes. */
  grade?: string;
  /** Land it takes, as rectangles that fully cover it, for what mustn't be built on. */
  cover?: BNGPolygon[];
}

export interface SiteChecks {
  status: "ok";
  nation: Nation;
  hits: Hit[];
  /** Looked, and nothing there. */
  clear: CheckId[];
  /** The map didn't answer. Never the same as clear. */
  failed: CheckId[];
  /** The day our own copy of England's maps was taken. */
  copied?: string;
}
export type SiteChecksResponse = SiteChecks | { status: "unavailable" };
