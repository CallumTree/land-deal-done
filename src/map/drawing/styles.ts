// How each part of a site drawing is painted: in colour, in the dark
// version of it, or in black and white like a planning drawing.

import { mix } from "./colour";
import { homeRoof, mapPalette } from "../palette";
import { HOME_KEYS, type HomeKey, type Label, type Role, type Tone } from "./shapes";

export interface Paint {
  fill?: string;
  stroke?: string;
  /** Width on the ground, m. */
  widthM?: number;
  /** Never thinner than this on screen, px. */
  minPx?: number;
}

/** `bare` is the site, its roads and its green. For drawings that put their own things on top. */
export type Look = "colour" | "lines" | "bare";

export interface Style {
  paint: (role: Role) => Paint | null;
  label: Record<Label["kind"], { ink: string; halo: string; weight: number }>;
}

const line = (stroke: string, widthM: number, minPx = 0): Paint => ({ stroke, widthM, minPx });

function colour(theme: "light" | "dark"): Style {
  const c = mapPalette(theme);
  const night = theme === "dark";
  const pick = (day: string, dark: string) => (night ? dark : day);
  const paints: Partial<Record<Role, Paint>> = {
    ground: { fill: c.ground },
    tufts: line(pick("#a9bd8c", "#3c5546"), 0.09),
    green: { fill: c.green },
    mown: { fill: pick("#a9cb87", "#3a6148") },
    greenPath: { fill: c.path },
    pavement: { fill: c.pavement },
    kerb: line(pick("#f4f2ec", "#93a0a7"), 0.5, 0.6),
    lit: line(c.handle, 1.6, 6),
    road: { fill: c.road },
    broken: { fill: c.fault },
    roadMarks: line(pick("#f7f6f1", "#c3cbcf"), 0.16),
    lawn: { fill: c.garden },
    front: { fill: c.garden },
    drive: { fill: c.drive },
    driveJoints: line(pick("rgba(120,98,74,0.22)", "rgba(0,0,0,0.25)"), 0.05),
    path: { fill: c.path },
    patio: { fill: c.path },
    patioJoints: line(pick("rgba(110,100,85,0.28)", "rgba(0,0,0,0.3)"), 0.04),
    bed: { fill: pick("#8f7a5e", "#4a4034") },
    plotLine: line(pick("rgba(70,60,45,0.35)", "rgba(0,0,0,0.35)"), 0.09, 0.4),
    fence: line(pick("#8b6f50", "#7b6a55"), 0.16, 0.5),
    shadow: { fill: pick("rgba(28,38,30,0.3)", "rgba(0,0,0,0.42)") },
    bushShadow: { fill: pick("rgba(28,38,30,0.3)", "rgba(0,0,0,0.42)") },
    bush: { fill: pick("#55803f", "#2f5a3b") },
    hedge: { fill: pick("#55803f", "#2f5a3b") },
    hedgeLight: { fill: pick("#79a45a", "#47794f") },
    shed: { fill: pick("#a98c69", "#6d5c48") },
    shedRidge: line("rgba(60,42,22,0.5)", 0.06),
    table: { fill: pick("#c9b89a", "#57503f") },
    parasol: { fill: pick("#f6efe0", "#b9b09c"), stroke: "rgba(60,42,22,0.35)", widthM: 0.05 },
    carGlass: { fill: pick("#27323a", "#10181d") },
    tiles: line(pick("rgba(30,14,6,0.2)", "rgba(0,0,0,0.25)"), 0.05),
    panels: { fill: "#1d2a35", stroke: "#0c141a", widthM: 0.05 },
    panelLines: line("rgba(190,210,225,0.35)", 0.04),
    ridge: line(pick("rgba(255,246,236,0.55)", "rgba(255,240,225,0.35)"), 0.13, 0.4),
    eaves: line(c.wall, 0.1, 0.4),
    chimney: { fill: pick("#a65a3c", "#8a4f38"), stroke: "rgba(40,20,10,0.6)", widthM: 0.08 },
    treeDark: { fill: pick("#4c7a3b", "#284d33") },
    tree: { fill: pick("#6a9a4c", "#38673f") },
    treeLight: { fill: pick("#93bd6a", "#508551") },
    treeDark2: { fill: pick("#6d7f38", "#3f5232") },
    tree2: { fill: pick("#8ea04a", "#566b3c") },
    treeLight2: { fill: pick("#b5c26b", "#768a4e") },
  };
  const cars = ["#f3f4f2", "#b9bfc3", "#3b4247", "#8b2f28", "#d8cfbd"];
  cars.forEach((paint, i) => {
    const fill = night ? mix(paint, "#0b1216", 0.3) : paint;
    paints[`car${i}`] = { fill };
    paints[`carTop${i}`] = { fill: mix(fill, "#ffffff", 0.14) };
  });
  for (const k of HOME_KEYS) {
    for (const t of [0, 1, 2, 3, 4] as Tone[]) paints[`roof-${k}-${t}`] = { fill: slopeColour(night ? mix(homeRoof(c, k), "#0e171c", 0.16) : homeRoof(c, k), t) };
  }
  const ink = pick("#1f2f1c", "#eaf0f2");
  return {
    paint: (role) => paints[role] ?? null,
    label: {
      plot: { ink, halo: c.garden, weight: 600 },
      detail: { ink, halo: c.garden, weight: 500 },
      land: { ink, halo: c.green, weight: 600 },
    },
  };
}

/** A roof colour in more or less sun. */
export const slopeColour = (base: string, tone: Tone) => [mix(base, "#1a0d08", 0.42), mix(base, "#1a0d08", 0.26), mix(base, "#1a0d08", 0.1), mix(base, "#fff1e0", 0.08), mix(base, "#fff1e0", 0.24)][tone];

const INK = "#15191c";
const PAPER = "#ffffff";
const paper = (widthM: number, minPx: number): Paint => ({ fill: PAPER, stroke: INK, widthM, minPx });

const LINES: Partial<Record<Role, Paint>> = {
  ground: { fill: PAPER },
  green: { fill: "#f6f7f5" },
  mown: { fill: "#ecefea" },
  greenPath: paper(0.08, 0.4),
  pavement: paper(0.12, 0.6),
  kerb: line(INK, 0.3, 1.2),
  lit: line("#1553e0", 1.6, 6),
  road: { fill: "#eceeee" },
  broken: { fill: "#d3202f" },
  roadMarks: line(INK, 0.12),
  lawn: { fill: PAPER },
  front: { fill: PAPER },
  drive: { fill: PAPER },
  driveJoints: line("rgba(21,25,28,0.18)", 0.04),
  path: { fill: PAPER, stroke: "rgba(21,25,28,0.55)", widthM: 0.07, minPx: 0.4 },
  patio: { fill: PAPER, stroke: "rgba(21,25,28,0.5)", widthM: 0.07, minPx: 0.4 },
  patioJoints: line("rgba(21,25,28,0.2)", 0.04),
  plotLine: line(INK, 0.1, 0.6),
  fence: line(INK, 0.12, 0.7),
  hedge: paper(0.08, 0.5),
  bush: paper(0.08, 0.5),
  shed: paper(0.08, 0.5),
  shedRidge: line(INK, 0.05),
  table: paper(0.05, 0.4),
  ridge: line(INK, 0.09, 0.5),
  tiles: line("rgba(21,25,28,0.14)", 0.04),
  panels: paper(0.06, 0.4),
  panelLines: line("rgba(21,25,28,0.5)", 0.04),
  eaves: line(INK, 0.24, 1.4),
  chimney: paper(0.07, 0.5),
  carGlass: { stroke: INK, widthM: 0.05, minPx: 0.4 },
  treeDark: paper(0.1, 0.6),
  treeDark2: paper(0.1, 0.6),
  tree: line("rgba(21,25,28,0.3)", 0.06, 0.4),
  tree2: line("rgba(21,25,28,0.3)", 0.06, 0.4),
};
/** What stays in a bare drawing. */
const BARE = new Set<Role>(["ground", "green", "pavement", "kerb", "road"]);
const LINE_STYLE: Style = {
  paint: (role) => {
    if (role.startsWith("roof-")) return { fill: PAPER };
    if (/^car\d/.test(role)) return paper(0.07, 0.5);
    return LINES[role] ?? null;
  },
  label: { plot: { ink: INK, halo: PAPER, weight: 650 }, detail: { ink: INK, halo: PAPER, weight: 500 }, land: { ink: INK, halo: PAPER, weight: 650 } },
};

const BARE_STYLE: Style = { ...LINE_STYLE, paint: (role) => (BARE.has(role) ? LINE_STYLE.paint(role) : null) };

const made = new Map<string, Style>();
/** Black and white stays black on white in the dark theme: it is a sheet of paper. */
export function styleFor(look: Look, theme: "light" | "dark"): Style {
  if (look === "lines") return LINE_STYLE;
  if (look === "bare") return BARE_STYLE;
  if (!made.has(theme)) made.set(theme, colour(theme));
  return made.get(theme)!;
}

export type { HomeKey };
