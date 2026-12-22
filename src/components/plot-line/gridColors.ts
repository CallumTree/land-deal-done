// "Grid Runner" map/scene palette — the single source of truth shared by
// the 2D map (SiteCanvas.tsx) and the 3D scene (scene3d/*), so a home's
// colour never drifts between the two views. Homes are coloured by size
// (magenta = Small/2-bed forms, violet = everything larger), not a
// per-bedroom-tier gradient — see SiteCanvas.tsx's original comment for
// the reasoning. A plot in `tightPlotIds` (a per-plot hard-rule check the
// engine actually failed) gets amber instead, regardless of its size
// colour, in both views.

import type { HouseTypeId } from "@/engine/types";

export const HOUSE_TYPE_COLOR: Record<HouseTypeId, string> = {
  "2-bed-terrace": "#ff2bd6",
  "2-bed-semi": "#ff2bd6",
  "2-bed-detached": "#ff2bd6",
  "3-bed-terrace": "#8b5cff",
  "3-bed-semi": "#8b5cff",
  "3-bed-detached": "#8b5cff",
  "3-bed-bungalow": "#8b5cff",
  "4-bed-terrace": "#8b5cff",
  "4-bed-semi": "#8b5cff",
  "4-bed-detached": "#8b5cff",
  "5-bed-detached": "#8b5cff",
};

export const GRID_CYAN = "#19f6ff";
export const GRID_AMBER = "#ffb020";
export const GRID_GREEN = "#27ff8a";
export const ROAD_GREY_BLUE = "#4b5a7a";
/** Pavement: a paler step up from the road beside it. */
export const PAVEMENT_GREY_BLUE = "#9aa7c2";
/** Open space the design leaves on purpose. */
export const GREEN_SPACE = "#3f9d5a";
/** A hand-placed road that breaks a rule. Same red as the compliance dot. */
export const GRID_RED = "#ff3b5c";
/**
 * "Keep clear" (restriction zone) colour — land set aside, not an error,
 * so deliberately NOT red/amber (those read as "something's wrong" per
 * the compliance-colour convention elsewhere in this app). A calm,
 * neutral slate-teal instead, distinct from every other accent colour
 * already in use (cyan=boundary, green=entrance/live, amber=tight
 * plot, magenta/violet=house sizes).
 */
export const GRID_KEEPCLEAR = "#6fa8b8";
/**
 * Flood-zone colour (Site Layers) — a plain water blue, distinct from the
 * cyan boundary and the slate-teal keep-clear. Hatched, never a solid
 * block, so the base map and the layout still read through it.
 */
export const GRID_FLOOD = "#3d8bff";
