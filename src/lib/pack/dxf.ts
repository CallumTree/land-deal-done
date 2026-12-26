// The layout as a CAD file, for an architect or engineer to carry on from.
// DXF release 12: the oldest version every CAD program still opens, and
// simple enough to write by hand. Real National Grid coordinates in metres,
// heights in metres above sea level, one layer for each kind of thing.
//
// Only what the layout says goes in. Trees, cars and roof shapes are for
// show, so they stay out.

import { clipToSite } from "@/engine/clip";
import * as geo from "@/engine/geometry";
import type { Levels } from "@/engine/levels";
import { PARKING_SPACE_DEPTH_M, PARKING_SPACE_WIDTH_M } from "@/engine/rules";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import type { Pipe } from "@/lib/pipes";
import type { Contour } from "@/map/contours";
import { drawRoads } from "@/map/drawing/land";
import { frameOf } from "@/map/drawing/homes";
import { newDrawing } from "@/map/drawing/shapes";
import { greenShapes } from "@/map/greens";
import type { PlotRow } from "./schedule";

/** Name and colour (CAD's own numbered palette). Red for the site is what every UK office uses. */
const LAYERS = {
  "SITE-BOUNDARY": 1,
  "ROAD-KERB": 7,
  "ROAD-PAVEMENT": 8,
  "ROAD-CENTRE-3D": 5,
  "PLOT": 9,
  "HOUSE": 7,
  "GARAGE": 7,
  "PARKING": 8,
  "GREEN": 3,
  "KEEP-CLEAR": 6,
  "PIPES": 4,
  "CONTOURS-EXISTING-3D": 34,
  "RETAINING-WALLS": 30,
  "TEXT-PLOTS": 7,
  "TEXT-FLOOR-LEVELS": 30,
  "TEXT-ROAD-LEVELS": 5,
  "TEXT-NOTES": 7,
} as const;
type Layer = keyof typeof LAYERS;

export interface DxfInputs {
  title: string;
  date: string;
  site: BNGPolygon;
  layout: LayoutResult;
  rows: PlotRow[];
  levels: Levels | null;
  contours: Contour[];
  clear: { polygon: BNGPolygon }[];
  pipes: Pipe[];
}

/** Release 12 only knows plain letters. */
const plain = (s: string) =>
  s
    .replace(/²/g, "2")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "");

/** Short pieces of line that meet, joined into long ones. */
export function joinUp(pieces: [BNGPoint, BNGPoint][]): BNGPoint[][] {
  const key = (p: BNGPoint) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
  const at = new Map<string, number[]>();
  pieces.forEach((s, i) => s.forEach((p) => (at.get(key(p)) ?? at.set(key(p), []).get(key(p))!).push(i)));
  const used = new Set<number>();
  const next = (p: BNGPoint): BNGPoint | null => {
    const i = (at.get(key(p)) ?? []).find((n) => !used.has(n));
    if (i === undefined) return null;
    used.add(i);
    return key(pieces[i][0]) === key(p) ? pieces[i][1] : pieces[i][0];
  };
  const out: BNGPoint[][] = [];
  pieces.forEach((s, i) => {
    if (used.has(i)) return;
    used.add(i);
    const line: BNGPoint[] = [...s];
    for (let p = next(line[line.length - 1]); p; p = next(p)) line.push(p);
    for (let p = next(line[0]); p; p = next(p)) line.unshift(p);
    out.push(line);
  });
  return out;
}

export function siteDxf({ title, date, site, layout, rows, levels, contours, clear, pipes }: DxfInputs): string {
  const out: string[] = [];
  const put = (...pairs: (string | number)[]) => {
    for (let i = 0; i < pairs.length; i += 2) out.push(String(pairs[i]).padStart(3), String(pairs[i + 1]));
  };
  const n = (v: number) => v.toFixed(3);
  const xs = site.map((p) => p[0]);
  const ys = site.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

  /** `z` as one number is a flat line at that height; as a list, one for each point. */
  const line = (layer: Layer, points: BNGPoint[], closed: boolean, z: number | number[] = 0) => {
    if (points.length < 2) return;
    const each = Array.isArray(z);
    put(0, "POLYLINE", 8, layer, 66, 1, 10, "0.0", 20, "0.0", 30, each ? "0.0" : n(z), 70, (closed ? 1 : 0) + (each ? 8 : 0));
    points.forEach((p, i) => {
      put(0, "VERTEX", 8, layer, 10, n(p[0]), 20, n(p[1]), 30, n(each ? z[i] : z));
      if (each) put(70, 32);
    });
    put(0, "SEQEND", 8, layer);
  };
  /** Centred on the point. */
  const text = (layer: Layer, at: BNGPoint, size: number, said: string, turnDeg = 0) =>
    put(0, "TEXT", 8, layer, 10, n(at[0]), 20, n(at[1]), 30, "0.0", 40, n(size), 1, plain(said), 50, n(turnDeg), 72, 1, 11, n(at[0]), 21, n(at[1]), 31, "0.0", 73, 2);

  put(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$EXTMIN", 10, n(x0), 20, n(y0), 30, "0.0", 9, "$EXTMAX", 10, n(x1), 20, n(y1), 30, "0.0", 9, "$LUNITS", 70, 2, 9, "$LUPREC", 70, 3, 0, "ENDSEC");
  put(0, "SECTION", 2, "TABLES");
  put(0, "TABLE", 2, "LTYPE", 70, 1, 0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, "0.0", 0, "ENDTAB");
  put(0, "TABLE", 2, "LAYER", 70, Object.keys(LAYERS).length + 1, 0, "LAYER", 2, "0", 70, 0, 62, 7, 6, "CONTINUOUS");
  for (const [name, colour] of Object.entries(LAYERS)) put(0, "LAYER", 2, name, 70, 0, 62, colour, 6, "CONTINUOUS");
  put(0, "ENDTAB");
  put(0, "TABLE", 2, "STYLE", 70, 1, 0, "STYLE", 2, "STANDARD", 70, 0, 40, "0.0", 41, "1.0", 50, "0.0", 71, 0, 42, "2.5", 3, "txt", 4, "", 0, "ENDTAB");
  put(0, "ENDSEC");
  put(0, "SECTION", 2, "ENTITIES");

  line("SITE-BOUNDARY", site, true);
  // Kerbs and pavements as one outline each, corners and turning places included, from the same shapes as the drawing.
  const like = layout.roads[0];
  if (like) {
    const d = newDrawing();
    drawRoads(d, layout, { lines: layout.roads.map((r) => r.centerlineBng), widthM: like.widthM, pavementM: like.pavementWidthM }, site, clear.map((c) => c.polygon), false);
    for (const rings of clipToSite(d.shapes.get("road") ?? [], site) ?? []) for (const r of rings) line("ROAD-KERB", geo.stripClosingDuplicate(r), true);
    for (const r of d.shapes.get("pavement") ?? []) line("ROAD-PAVEMENT", geo.stripClosingDuplicate(r), true);
  }
  if (levels) {
    for (const { stations } of levels.roads) {
      line("ROAD-CENTRE-3D", stations.map((s) => s.p), false, stations.map((s) => s.z));
      let last = -Infinity;
      for (const s of stations) {
        if (s.at - last < 10) continue;
        last = s.at;
        text("TEXT-ROAD-LEVELS", s.p, 0.9, s.z.toFixed(2));
      }
    }
    for (const w of levels.walls) line("RETAINING-WALLS", [w.a, w.b], false);
  } else for (const r of layout.roads) line("ROAD-CENTRE-3D", r.centerlineBng, false);

  const row = new Map(rows.map((r) => [r.id, r]));
  const spaces = rows[0]?.spaces ?? 0;
  layout.plots.forEach((p, i) => {
    const f = frameOf(p);
    const r = row.get(p.id);
    line("PLOT", p.plotBng, true);
    line("HOUSE", p.footprintBng, true, r?.floorM ?? 0);
    if (p.garageBng) line("GARAGE", p.garageBng, true);
    for (const c of layout.parkingSpacesBng.slice(i * spaces, (i + 1) * spaces)) {
      const [w, l] = [Math.min(PARKING_SPACE_WIDTH_M, f.widthM / spaces) / 2, PARKING_SPACE_DEPTH_M / 2];
      line("PARKING", ([[-w, -l], [w, -l], [w, l], [-w, l]] as BNGPoint[]).map(([x, y]) => geo.add(c, geo.add(geo.scale(f.u, x), geo.scale(f.v, y)))), true);
    }
    if (!r) return;
    // Words the right way up, along the street.
    const turn = (((Math.atan2(f.u[1], f.u[0]) * 180) / Math.PI + 270) % 180) - 90;
    const mid = (f.houseFrontM + f.houseBackM) / 2;
    const up = Math.cos((turn * Math.PI) / 180) * f.v[1] - Math.sin((turn * Math.PI) / 180) * f.v[0] >= 0 ? 1 : -1;
    text("TEXT-PLOTS", f.at(f.widthM / 2, mid + up * 0.9), 1, `${r.no} ${r.code}`, turn);
    if (r.floorM !== null) text("TEXT-FLOOR-LEVELS", f.at(f.widthM / 2, mid - up * 0.9), 0.8, `FFL ${r.floorM.toFixed(2)}`, turn);
  });
  for (const rings of clipToSite(greenShapes(layout), site) ?? []) for (const r of rings) line("GREEN", geo.stripClosingDuplicate(r), true);
  for (const c of clear) line("KEEP-CLEAR", c.polygon, true);
  for (const p of pipes) line("PIPES", p.line, false);
  for (const c of contours) for (const l of joinUp(c.lines)) line("CONTOURS-EXISTING-3D", l, false, c.z);

  [
    title,
    `Feasibility layout by Arnor, ${date}. Not a survey, and not for construction.`,
    "Units: metres. Position: British National Grid (OSGB36).",
    levels ? "Heights: metres above Ordnance Datum, from a survey by plane good to about 0.15 m. Check on the ground." : "No ground heights.",
    ...(levels ? ["FFL is the finished floor level."] : []),
  ].forEach((said, i) => put(0, "TEXT", 8, "TEXT-NOTES", 10, n(x0), 20, n(y0 - 6 - i * 3), 30, "0.0", 40, "1.500", 1, plain(said)));

  put(0, "ENDSEC", 0, "EOF");
  return `${out.join("\r\n")}\r\n`;
}
