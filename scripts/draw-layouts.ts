// Draws the engine's layout for each real site as an SVG, to look at.
// Run with: npx tsx scripts/draw-layouts.ts [folder] [tries] [site ...]
// OWN=1 uses each scheme's own mix and sizes where we know them.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { generateLayout, geo, pavementPolygons, rules } from "../src/engine";
import type { BNGPoint, BNGPolygon, EngineOutput } from "../src/engine/types";
import { APPROVED_SCHEMES } from "./approved-schemes";
import { checkInvariants } from "./invariants";

const REAL = ["sageston-hays-lane", "fern-rise-neyland", "gibbas-way-pembroke", "meads-priory-road-milford-haven", "slade-lane-haverfordwest", "pond-bridge-johnston"];
const [folder = "layouts", tries = "3000", ...only] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });

const COLOUR: Record<string, string> = { "2": "#7cc4ff", "3": "#5b8cff", "4": "#8a63f2", "5": "#c25bd6" };

function draw(output: EngineOutput, boundary: BNGPolygon, entrance: BNGPoint, zones: BNGPolygon[], title: string): string {
  const xs = boundary.map((p) => p[0]);
  const ys = boundary.map((p) => p[1]);
  const [x0, y1] = [Math.min(...xs) - 12, Math.max(...ys) + 22];
  const [w, h] = [Math.max(...xs) - x0 + 12, y1 - Math.min(...ys) + 12];
  const at = (p: BNGPoint) => `${(p[0] - x0).toFixed(2)},${(y1 - p[1]).toFixed(2)}`;
  const poly = (r: BNGPolygon, style: string) => `<polygon points="${r.map(at).join(" ")}" ${style}/>`;
  const { plots, roads, turningHeadsBng: heads = [], greensBng: greens = [] } = output.layout;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" width="${Math.round(w * 5)}" height="${Math.round(h * 5)}" font-family="sans-serif">
<rect width="100%" height="100%" fill="#f4f5f2"/>
${poly(boundary, 'fill="#dfe8d4" stroke="#d6453d" stroke-width="1"')}
${greens.map((g) => poly(g, 'fill="#9ccb7a"')).join("")}
${zones.map((z) => poly(z, 'fill="#6f9a63" fill-opacity="0.75"')).join("")}
${pavementPolygons(output.layout, boundary, zones).map((rings) => `<path d="${rings.map((r) => `M${r.map(at).join("L")}Z`).join("")}" fill="#c9ccd1" fill-rule="evenodd"/>`).join("")}
${heads.map((p) => poly(p, 'fill="#8d929b"')).join("")}
${roads.map((r) => `<polyline points="${r.centerlineBng.map(at).join(" ")}" fill="none" stroke="#8d929b" stroke-width="${rules.ROAD_WIDTH_M}" stroke-linejoin="round"/>`).join("")}
${plots.map((p) => poly(p.plotBng, 'fill="#eef4e6" stroke="#a9b59b" stroke-width="0.25"') + (p.garageBng ? poly(p.garageBng, 'fill="#b9c0cc" stroke="#26324d" stroke-width="0.2"') : "") + poly(p.footprintBng, `fill="${p.houseType.endsWith("bungalow") ? "#f08a24" : COLOUR[p.houseType[0]]}" stroke="#26324d" stroke-width="0.3"`)).join("")}
<circle cx="${at(entrance).split(",")[0]}" cy="${at(entrance).split(",")[1]}" r="2" fill="#d6453d"/>
<text x="4" y="12" font-size="8" fill="#222">${title}</text>
</svg>`;
}

for (const id of only.length > 0 ? only : REAL) {
  const site = JSON.parse(readFileSync(`test-sites/${id}.json`, "utf8"));
  const own = process.env.OWN ? APPROVED_SCHEMES.find((a) => a.id === id) : undefined;
  const inputs = { ...site.inputs, ...(process.env.NEARBY && { scheme: "likely" as const, mix: undefined }), ...(own && { mix: own.mix, ndssMinGiaM2: own.giaM2 }), effort: { tries: Number(tries), timeBudgetMs: Infinity } };
  const t0 = performance.now();
  const output = generateLayout(site.boundaryBng, site.entranceBng, inputs);
  const seconds = ((performance.now() - t0) / 1000).toFixed(1);
  const broken = checkInvariants(output, site.boundaryBng, site.entranceBng, inputs).filter((r) => !r.pass);
  const zones = (site.inputs?.restrictions ?? []).map((r: { polygon: BNGPolygon }) => r.polygon);
  writeFileSync(`${folder}/${id}.svg`, draw(output, site.boundaryBng, site.entranceBng, zones, `${id}: ${output.metrics.totalUnits} homes (approved plan ${site.expectedUnits})`));
  console.log(id.padEnd(34), `real ${site.expectedUnits}`.padEnd(9), `engine ${output.metrics.totalUnits}`.padEnd(11), `${(geo.area(site.boundaryBng) / 10000).toFixed(2)}ha`, `${seconds}s`, (output.options ?? []).map((o) => `${o.label} ${o.homes}/${o.roadM.toFixed(0)}m/${o.openPercent.toFixed(0)}%`).join(", "), broken.length === 0 ? "rules ok" : broken.map((b) => `BROKEN ${b.label}: ${b.detail}`).join("; "));
}
