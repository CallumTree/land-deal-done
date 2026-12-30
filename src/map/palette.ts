// Every map colour, shared by the 2D map, the 3D view, the report plan and
// the small plan pictures, so a home is the same colour wherever it appears.
//
// Homes are coloured like roof tiles, light to dark by size. Bungalows are
// slate, because they are a different kind of home rather than another size.

import type { HouseTypeId } from "@/engine/types";

export interface MapPalette {
  siteLine: string;
  /** Laid over the base map inside the site, so the drawing reads as the subject. */
  siteWash: string;
  /** Rough grass: land nothing is built on. */
  ground: string;
  road: string;
  pavement: string;
  /** Front path and patio. */
  path: string;
  /** Front of a plot: drive and parking. */
  drive: string;
  garden: string;
  green: string;
  garage: string;
  /** Outline of a home. */
  wall: string;
  plotLine: string;
  /** 2, 3, 4 and 5-bed homes, then bungalows. */
  homes: { 2: string; 3: string; 4: string; 5: string; bungalow: string };
  /** Anything the user can hold and drag. */
  handle: string;
  handleRim: string;
  keepClear: string;
  flood: string;
  fault: string;
  /** A home that breaks a rule for its own plot. */
  tight: string;
}

/** The Levels view is always ink on paper, like the outline under it: contours, floors, retaining walls. */
export const LEVELS_INK = { paper: "#ffffff", line: "#a9814a", floor: "#13212a", wall: "#8a3b12" };

export const LIGHT_MAP: MapPalette = {
  siteLine: "#d3202f",
  siteWash: "rgba(255,255,255,0.6)",
  ground: "#d3dfbd",
  road: "#8a8f90",
  pavement: "#d9d8d1",
  path: "#e9e3d5",
  drive: "#d5c6b2",
  garden: "#bcd59c",
  green: "#9cc379",
  garage: "#b9b0a8",
  wall: "rgba(58,28,14,0.7)",
  plotLine: "rgba(19,33,42,0.28)",
  homes: { 2: "#efc3a2", 3: "#d98e63", 4: "#ae5a34", 5: "#743518", bungalow: "#7d93a3" },
  handle: "#1553e0",
  handleRim: "#ffffff",
  keepClear: "#52636d",
  flood: "#0f7fa8",
  fault: "#d3202f",
  tight: "#c26a00",
};

export const DARK_MAP: MapPalette = {
  siteLine: "#ff6b6b",
  siteWash: "rgba(22,34,42,0.55)",
  ground: "#263a30",
  road: "#4a565d",
  pavement: "#6f7b82",
  path: "#7d7a70",
  drive: "#5f574c",
  garden: "#335440",
  green: "#3f6b4d",
  garage: "#7f7a75",
  wall: "rgba(10,14,17,0.75)",
  plotLine: "rgba(234,240,242,0.25)",
  homes: { 2: "#f3cdb1", 3: "#e09a70", 4: "#c46e45", 5: "#96492a", bungalow: "#9db2c1" },
  handle: "#7ba4ff",
  handleRim: "#0b1626",
  keepClear: "#a4b3ba",
  flood: "#4fb6dc",
  fault: "#ff6b6b",
  tight: "#e9a94b",
};

export const mapPalette = (theme: "light" | "dark") => (theme === "dark" ? DARK_MAP : LIGHT_MAP);

export const homeRoof = (p: MapPalette, key: "2" | "3" | "4" | "5" | "bungalow") => (key === "bungalow" ? p.homes.bungalow : p.homes[Number(key) as 2 | 3 | 4 | 5]);

export function homeColour(p: MapPalette, type: HouseTypeId): string {
  return type === "3-bed-bungalow" ? p.homes.bungalow : p.homes[Number(type[0]) as 2 | 3 | 4 | 5];
}
