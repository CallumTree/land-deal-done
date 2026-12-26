// Asking a public map service (WFS, on GeoServer) what's on or near a site.

import polygonClipping, { type MultiPolygon, type Polygon as Ring } from "polygon-clipping";
import type { BNGPolygon } from "@/engine/types";
import { coverRectangles } from "@/lib/siteLayers/server/flood";

export interface Feature {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown } | null;
}

const wkt = (b: BNGPolygon) => `POLYGON((${[...b, b[0]].map(([e, n]) => `${e} ${n}`).join(",")}))`;

export interface Layer {
  url: string;
  type: string;
  /** The column the shape is in. */
  shape: string;
  /** The columns wanted back. */
  fields: string[];
  /** The Environment Agency won't take a question any other way. */
  asked?: "in the address";
}

/** What's within so many metres of the site, or on it at 0. */
export async function near(layer: Layer, site: BNGPolygon, metres: number, withShapes = false, where?: string): Promise<Feature[]> {
  const place = metres > 0 ? `DWITHIN(${layer.shape},${wkt(site)},${metres},meters)` : `INTERSECTS(${layer.shape},${wkt(site)})`;
  // Posted where it can be, because the outline of a site can be longer than an address may be.
  const question = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "GetFeature",
    outputFormat: "application/json",
    typeNames: layer.type,
    srsName: "EPSG:27700",
    count: "50",
    propertyName: [...layer.fields, ...(withShapes ? [layer.shape] : [])].join(","),
    cql_filter: where ? `${place} AND ${where}` : place,
  });
  const signal = AbortSignal.timeout(15000);
  const res = await (layer.asked === "in the address" ? fetch(`${layer.url}?${question}`, { signal }) : fetch(layer.url, { method: "POST", body: question, signal }));
  const text = await res.text();
  // It answers a bad question with a page of XML and a 200.
  if (!res.ok || !text.startsWith("{")) throw new Error(`${layer.type}: ${res.status} ${text.slice(0, 300).replace(/\s+/g, " ")}`);
  return (JSON.parse(text) as { features: Feature[] }).features;
}

/** Rectangles covering the parts of these shapes on the site, and so many metres round them. */
export function coverOf(features: Feature[], site: BNGPolygon, roundM: number): BNGPolygon[] {
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs) - roundM, Math.min(...ys) - roundM, Math.max(...xs) + roundM, Math.max(...ys) + roundM];
  const frame: Ring = [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
  const shapes = features.flatMap(({ geometry: g }) => (g?.type === "Polygon" ? [g.coordinates as Ring] : g?.type === "MultiPolygon" ? (g.coordinates as MultiPolygon) : []));
  if (shapes.length === 0) return [];
  return coverRectangles(polygonClipping.intersection(shapes, frame)).map(([[x0, y0], , [x1, y1]]) => [
    [x0 - roundM, y0 - roundM],
    [x1 + roundM, y0 - roundM],
    [x1 + roundM, y1 + roundM],
    [x0 - roundM, y1 + roundM],
  ]);
}

/** Names worth showing: no blanks, no repeats, English first where a name is given in both languages. */
export const namesIn = (features: Feature[], field: string) =>
  tidyNames(features.map((f) => String(f.properties[field] ?? "").split(" / ")[0]));

/** Registers can shout, and can run to a paragraph. */
export const tidyNames = (names: string[]) => [
  ...new Set(
    names
      .map((n) => n.trim())
      .filter(Boolean)
      .map((n) => (n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s(-])\p{L}/gu, (c) => c.toUpperCase()) : n))
      .map((n) => (n.length <= 60 ? n : `${n.slice(0, 60).replace(/[\s,(]+\S*$/, "")} and more`))
  ),
].slice(0, 3);
