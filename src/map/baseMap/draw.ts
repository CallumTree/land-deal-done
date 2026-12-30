// How each thing on Ordnance Survey's map is drawn. The open part of the map
// goes by code, because it has no words in it. The detailed part goes by OS's
// own description, because its codes move whenever OS adds a new kind of thing.
//
// Everything is worked out from metres per pixel: from far off a road is as
// wide as it needs to be to be seen, close to it's as wide as it really is.

import type { FeatureLike } from "ol/Feature";
import type { StyleFunction } from "ol/style/Style";
import type { BaseLook } from "./look";

/** Metres per pixel. Closer than this the detailed map takes over. */
export const DETAIL_FROM = 0.6;

type Kit = {
  Style: typeof import("ol/style/Style").default;
  Fill: typeof import("ol/style/Fill").default;
  Stroke: typeof import("ol/style/Stroke").default;
  Text: typeof import("ol/style/Text").default;
};

/** The order things are laid down in. */
const Z = { sea: -1, land: 0, cover: 1, water: 3, garden: 2, pavement: 4, roadUnder: 5, road: 6, bigRoad: 7, rail: 8, line: 9, building: 10, words: 20 };

/** OS's codes for roads on the open map, by how much each matters: width in metres, and how wide it's drawn from afar. */
const ROADS: Record<number, { kind: "small" | "middle" | "main" | "motorway"; metres: number; weight: number }> = {};
for (const [codes, road] of [
  [[0, 1, 2], { kind: "motorway", metres: 14, weight: 1.35 }],
  [[3, 4, 5], { kind: "main", metres: 9, weight: 1.1 }],
  [[6, 7], { kind: "middle", metres: 8, weight: 0.95 }],
  [[8, 9], { kind: "middle", metres: 7, weight: 0.85 }],
  [[10, 11, 12], { kind: "small", metres: 6, weight: 0.7 }],
  [[13, 14, 15, 16, 17, 18], { kind: "small", metres: 5.5, weight: 0.5 }],
] as const)
  for (const code of codes) ROADS[code] = road;
const TUNNEL = 19;

/** Pixels wide for a road that matters most, from country down to street. */
const fromAfar = (r: number) => (r > 400 ? 1.1 : r > 150 ? 1.5 : r > 60 ? 2 : r > 25 ? 2.6 : r > 10 ? 3.4 : r > 4 ? 4.6 : 6);

/** How big a place's name is, and how far out it's shown. The biggest wins where two would touch. */
const PLACES: [RegExp, { px: number; weight: number; tone: "words" | "wordsQuiet" | "wordsWater" | "wordsGreen"; matters: number }][] = [
  [/^Country/, { px: 15, weight: 500, tone: "wordsQuiet", matters: 100 }],
  [/^Capital/, { px: 16, weight: 650, tone: "words", matters: 95 }],
  [/^City/, { px: 15, weight: 650, tone: "words", matters: 90 }],
  [/^Town/, { px: 14, weight: 620, tone: "words", matters: 80 }],
  [/^Village/, { px: 13, weight: 600, tone: "words", matters: 70 }],
  [/^Suburban/, { px: 12, weight: 600, tone: "words", matters: 60 }],
  [/^National Park/, { px: 12, weight: 500, tone: "wordsGreen", matters: 55 }],
  [/^Railway_stations|^Airports/, { px: 11.5, weight: 600, tone: "words", matters: 52 }],
  [/^(Hamlet|Small Settlement)/, { px: 11.5, weight: 550, tone: "wordsQuiet", matters: 50 }],
  [/^(Water:|wtr_)/, { px: 11, weight: 500, tone: "wordsWater", matters: 25 }],
  [/^(Woodland:\d|Greenspace:1|Landcover|Landform)/, { px: 11, weight: 500, tone: "wordsGreen", matters: 20 }],
  [/^(Sites|lus_fts_site)/, { px: 11, weight: 500, tone: "wordsQuiet", matters: 30 }],
];

const TREES = /Trees|Orchard/;
const ROUGH = /Heath|Rough Grassland|Scrub|Marsh|Games Court|Tennis|Bowling|Pitch/;
const BARE = /Sand|Shingle|Mud|Quarry|Spoil|Landfill/;
const HARD = /Construction|Made Surface|Runway|Taxiway|Helipad|Slipway|Masonry|Steps|Solar/;
const PAVED = /Pavement|Pedestrian|Path|Cycle|Steps|Walkway|Curtilage|Central Reservation|Towing/;
/** Things standing on the ground worth a shape of their own. The rest is clutter at this scale. */
const STANDING = /Tank|Silo|Glasshouse|Tower|Chimney|Shelter|Reservoir|Grandstand|Conveyor|Gas Holder|Solar/;

export interface Wanted {
  names: boolean;
  /** With no detailed map to come over it, so the open one keeps its names however close. */
  alone: boolean;
}

export async function drawBase(c: BaseLook, { names, alone }: Wanted): Promise<{ open: StyleFunction; detailed: StyleFunction }> {
  const [{ default: Style }, { default: Fill }, { default: Stroke }, { default: Text }] = await Promise.all([
    import("ol/style/Style"),
    import("ol/style/Fill"),
    import("ol/style/Stroke"),
    import("ol/style/Text"),
  ]);
  const kit: Kit = { Style, Fill, Stroke, Text };

  const font = getComputedStyle(document.body).fontFamily;

  // Thousands of shapes and a few dozen ways to draw them, so each is made once.
  const made = new Map<string, InstanceType<Kit["Style"]>>();
  const keep = (key: string, make: () => InstanceType<Kit["Style"]>) => {
    let s = made.get(key);
    if (!s) made.set(key, (s = make()));
    return s;
  };
  const area = (colour: string, zIndex: number, edge?: string, edgePx = 1) =>
    keep(`a${colour}${zIndex}${edge ?? ""}${edgePx}`, () => new kit.Style({ zIndex, fill: new kit.Fill({ color: colour }), stroke: edge ? new kit.Stroke({ color: edge, width: edgePx }) : undefined }));
  const line = (colour: string, width: number, zIndex: number, dash?: number[]) =>
    keep(`l${colour}${width.toFixed(1)}${zIndex}${dash ?? ""}`, () => new kit.Style({ zIndex, stroke: new kit.Stroke({ color: colour, width: Number(width.toFixed(1)), lineCap: dash ? "butt" : "round", lineJoin: "round", lineDash: dash }) }));
  /** Names change with every shape, so these aren't kept. */
  const name = (text: string, px: number, weight: number, colour: string, matters: number, along = false) =>
    new kit.Style({
      zIndex: Z.words + matters,
      text: new kit.Text({
        text: along || text.length < 18 ? text : wrap(text),
        font: `${weight} ${px}px ${font}`,
        placement: along ? "line" : "point",
        maxAngle: Math.PI / 6,
        fill: new kit.Fill({ color: colour }),
        stroke: new kit.Stroke({ color: c.halo, width: 3 }),
        padding: [3, 6, 3, 6],
      }),
    });
  const say = (f: FeatureLike) => {
    if (!names) return "";
    const all = String(f.get("_name") ?? f.get("_name1") ?? f.get("_name2") ?? "").trim();
    // A long name in both languages covers the thing it's for.
    const text = all.length > 30 ? all.split("/")[0] : all;
    return text.length > 3 && /^[^\da-z]+$/.test(text) ? text.toLowerCase().replace(/(^|[\s(-])\p{L}/gu, (l) => l.toUpperCase()) : text;
  };
  const place = (layer: string, f: FeatureLike, r: number) => {
    // Every farm in the county, all at once, says nothing.
    if (r > 4.5 && /^Small Settlement/.test(layer)) return undefined;
    const text = say(f);
    const how = text && PLACES.find(([is]) => is.test(layer))?.[1];
    return how ? name(text, how.px, how.weight, c[how.tone], how.matters) : undefined;
  };

  const open: StyleFunction = (f, r) => {
    const words = alone || r >= DETAIL_FROM;
    const layer = String(f.get("layer"));
    const code = Number(f.get("_symbol"));
    switch (layer) {
      case "Background":
        return area(c.sea, Z.sea);
      case "GB_land":
        return area(c.land, Z.land);
      case "European_land":
        return area(c.abroad, Z.land);
      case "Urban_areas":
        return area(c.town, Z.cover);
      case "Functional_sites":
        return area(c.town, Z.cover);
      case "Greenspace:2":
        return area(c.green, Z.garden);
      case "Woodland:3":
        return area(c.wood, Z.garden);
      case "Foreshore":
        return area(c.sand, Z.cover);
      case "Surfacewater":
        return area(c.water, Z.water);
      case "Waterlines":
        // The tide lines are drawn by the edge of the land already.
        return code === 2 || code === 3 || r > 40 ? undefined : line(c.water, r > 10 ? 1 : 1.8, Z.water);
      case "District_buildings":
        return r > 12 ? area(c.building, Z.building) : undefined;
      case "Local_buildings":
        return r <= 12 ? area(c.building, Z.building, r < 2.5 ? c.buildingEdge : undefined, 0.8) : undefined;
      case "Railways":
        return line(c.rail, r > 60 ? 0.8 : r > 10 ? 1.2 : 2, Z.rail, r < 10 ? [7, 4] : undefined);
      case "Roads": {
        if (code === TUNNEL) return line(c.kerb, Math.max(1, 6 / r), Z.roadUnder, [4, 4]);
        const road = ROADS[code];
        if (!road) return undefined;
        const px = Math.max(road.metres / r, fromAfar(r) * road.weight);
        const top = road.kind === "small" ? Z.road : Z.bigRoad;
        // A dark edge only once a road is wide enough to have one.
        return px < 2.2 ? line(road.kind === "main" || road.kind === "motorway" ? c.road[road.kind] : c.lane, px, top) : [line(c.kerb, px + 1.6, Z.roadUnder), line(c.road[road.kind], px, top)];
      }
      case "Roads/label": {
        const text = words && say(f);
        return text ? name(text, /^[ABM]\d/.test(text) ? 10 : 10.5, 550, c.wordsQuiet, 10, true) : undefined;
      }
    }
    return words ? place(layer, f, r) : undefined;
  };

  const detailed: StyleFunction = (f, r) => {
    const layer = String(f.get("layer"));
    const what = String(f.get("description") ?? "");
    const fine = Math.max(0.7, Math.min(1.4, 0.18 / r));
    switch (layer) {
      case "Background":
        return area(c.sea, Z.sea);
      case "GB_land":
        return area(c.land, Z.land);
      case "lnd_fts_land":
        if (/Garden/.test(what)) return area(c.garden, Z.cover);
        if (TREES.test(what)) return area(/^Scattered|And Scattered/.test(what) ? c.green : c.wood, Z.cover);
        if (ROUGH.test(what)) return area(c.green, Z.cover);
        if (HARD.test(what)) return area(c.town, Z.cover);
        if (BARE.test(what)) return area(c.sand, Z.cover);
        return area(c.land, Z.cover);
      case "wtr_fts_water":
        return area(c.water, Z.water);
      case "trn_fts_roadtrackorpath":
        if (PAVED.test(what)) return area(c.pavement, Z.pavement);
        return area(/^Track/.test(what) ? c.pavement : c.road.small, Z.road, c.kerb, fine);
      case "trn_fts_rail":
        return area(c.town, Z.pavement);
      case "trn_fts_cartographicraildetail":
        return line(c.rail, 1, Z.rail);
      case "bld_fts_buildingpart":
        return area(c.building, Z.building, c.buildingEdge, fine);
      case "str_fts_structure":
        return STANDING.test(what) ? area(c.building, Z.building, c.buildingEdge, fine) : undefined;
      case "str_fts_compoundstructure":
        return /Bridge|Viaduct|Pier/.test(what) ? area(c.road.small, Z.road) : undefined;
      case "str_fts_fieldboundary":
        if (/Canopy/.test(what)) return line(c.hedge, 1, Z.line);
        return /Hedge|Wooded/.test(what) ? line(c.hedge, Math.max(1.6, 1.6 / r), Z.line) : line(c.wall, fine, Z.line);
      case "str_fts_structureline":
        return /Obstruction|Wall|Fence/.test(what) ? line(c.wall, fine, Z.line) : /Electricity/.test(what) ? line(c.rail, 1, Z.line, [10, 5]) : undefined;
      case "trn_ntwk_pathlink":
        return line(c.path, 1.4, Z.line, [4, 4]);
      case "trn_ntwk_road/label":
      case "trn_ntwk_path/label": {
        const text = say(f);
        return text ? name(text, layer.includes("road") ? 11.5 : 10, 550, c.wordsQuiet, 10, true) : undefined;
      }
    }
    // Each house has its number, once you're close enough for it to fit on the roof.
    if (layer === "lus_fts_site/label" && /^\d+[A-Za-z]?$/.test(say(f))) return r < 0.2 ? name(say(f), 9.5, 500, c.wordsQuiet, 0) : undefined;
    if (layer === "gnm_fts_namedpoint") return say(f) ? name(say(f), 11, 500, c.wordsQuiet, 15) : undefined;
    return place(layer, f, r);
  };
  return { open, detailed };
}

/** A long name over two lines, or three. */
function wrap(text: string): string {
  const lines: string[] = [""];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length > 17) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines.join("\n");
}
