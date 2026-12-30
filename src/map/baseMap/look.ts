// The map under everything, in our own colours: dark and light. It's there to
// say where you are, so it stays quieter than anything drawn on top of it.
// Colours for the drawing itself are in ../palette.ts.

export interface BaseLook {
  sea: string;
  land: string;
  /** Ireland and France. OS's map cuts them off square, so they only just show. */
  abroad: string;
  /** Towns from far off, and yards and drives close to. */
  town: string;
  garden: string;
  wood: string;
  /** Parks, pitches, scattered trees and rough ground. */
  green: string;
  sand: string;
  water: string;
  building: string;
  buildingEdge: string;
  pavement: string;
  /** Estate roads and lanes, then B and A roads, then the main ones and motorways. */
  road: { small: string; middle: string; main: string; motorway: string };
  /** Small roads from too far off to have two sides. */
  lane: string;
  /** The line down each side of a road. */
  kerb: string;
  rail: string;
  hedge: string;
  wall: string;
  path: string;
  words: string;
  wordsQuiet: string;
  wordsWater: string;
  wordsGreen: string;
  halo: string;
}

export const DARK_BASE: BaseLook = {
  sea: "#0c1d28",
  land: "#121516",
  abroad: "#0f1f29",
  town: "#191d1f",
  garden: "#161d19",
  wood: "#15291f",
  green: "#17251d",
  sand: "#1d1d18",
  water: "#102a38",
  building: "#2b3236",
  buildingEdge: "#414b50",
  pavement: "#1f2427",
  road: { small: "#363f44", middle: "#46525a", main: "#586670", motorway: "#73838e" },
  lane: "#363f44",
  kerb: "#0d1011",
  rail: "#46525a",
  hedge: "#26472f",
  wall: "#2c3438",
  path: "#3c474d",
  words: "#d3dade",
  wordsQuiet: "#939ea5",
  wordsWater: "#6a9fba",
  wordsGreen: "#78a68a",
  halo: "#0d1011",
};

export const LIGHT_BASE: BaseLook = {
  sea: "#b4d8e6",
  land: "#f4f3ee",
  abroad: "#bedce7",
  town: "#ebe9e4",
  garden: "#e9eedf",
  wood: "#c5dfc4",
  green: "#d5e8cb",
  sand: "#f1e8cf",
  water: "#a9d3e4",
  building: "#dcd8d0",
  buildingEdge: "#bdb7ac",
  pavement: "#e6e3dc",
  road: { small: "#ffffff", middle: "#ffffff", main: "#ffe9b0", motorway: "#ffcf73" },
  lane: "#dad5ca",
  kerb: "#cfcac0",
  rail: "#a9a69e",
  hedge: "#a3c79a",
  wall: "#cfcabf",
  path: "#c9b99a",
  words: "#2f3a41",
  wordsQuiet: "#6a757c",
  wordsWater: "#3b7d9b",
  wordsGreen: "#4c8055",
  halo: "#fbfaf7",
};
