// Flood zones for a site in England: the Environment Agency's Flood Map for
// Planning, as Planning Data republishes it, in latitude and longitude.
// Its zone 2 takes in zone 3, so what's in 3 comes out of 2. It covers
// rivers and the sea. Rain running off the land isn't on it.

import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import proj4 from "proj4";
import type { BNGPolygon } from "@/engine/types";
import { EPSG_27700_PROJ4 } from "@/map/osTiles";
import type { FloodSource, FloodZoneNumber } from "../types";
import { zonesOn, type FloodResult, type FloodShapes } from "./flood";

export const ENGLAND_FLOOD_NAME = "Environment Agency, Flood Map for Planning";

interface Entity {
  "flood-risk-level"?: string;
  "flood-risk-type"?: string;
  geometry?: string;
}

/** "MULTIPOLYGON (((1 2, 3 4)))" to rings of numbers. */
export function shapeOf(wkt: string): MultiPolygon {
  const rings = JSON.parse(wkt.replace(/^[A-Z ]+/, "").replace(/(-?[\d.]+) (-?[\d.]+)/g, "[$1,$2]").replace(/\(/g, "[").replace(/\)/g, "]"));
  return wkt.startsWith("MULTI") ? rings : [rings];
}

export async function floodInEngland(boundary: BNGPolygon): Promise<FloodResult> {
  const [xs, ys] = [boundary.map((p) => p[0]), boundary.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs) - 5, Math.min(...ys) - 5, Math.max(...xs) + 5, Math.max(...ys) + 5];
  const round = ([[w, s], [e, s], [e, n], [w, n], [w, s]] as [number, number][]).map((p) => proj4(EPSG_27700_PROJ4, "WGS84", p));
  const url = new URL("https://www.planning.data.gov.uk/entity.json");
  for (const [k, v] of [["dataset", "flood-risk-zone"], ["geometry", `POLYGON((${round.map((p) => p.map((d) => d.toFixed(6)).join(" ")).join(",")}))`], ["geometry_relation", "intersects"], ["limit", "100"], ["field", "flood-risk-level"], ["field", "flood-risk-type"], ["field", "geometry"]])
    url.searchParams.append(k, v);
  const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`flood zones ${res.status}`);
  const { entities } = (await res.json()) as { entities: Entity[] };

  const byZone: Record<FloodSource, Record<FloodZoneNumber, MultiPolygon[]>> = { rivers: { 2: [], 3: [] }, sea: { 2: [], 3: [] }, surface: { 2: [], 3: [] } };
  const box: Polygon = [round];
  for (const x of entities) {
    const zone = x["flood-risk-level"] === "3" ? 3 : x["flood-risk-level"] === "2" ? 2 : null;
    if (!zone || !x.geometry) continue;
    // One shape can be a whole river, so it's cut down before anything else is done to it.
    const here = polygonClipping.intersection(shapeOf(x.geometry), box).map((poly) => poly.map((ring) => ring.map((p) => proj4("WGS84", EPSG_27700_PROJ4, p) as [number, number])));
    const type = x["flood-risk-type"] ?? "";
    if (here.length > 0) byZone[/tidal/i.test(type) && !/fluvial/i.test(type) ? "sea" : "rivers"][zone].push(here);
  }
  const in3 = [...byZone.rivers[3], ...byZone.sea[3]];
  const less3 = (shapes: MultiPolygon[]) => (in3.length === 0 ? shapes : shapes.map((m) => polygonClipping.difference(m, ...in3)).filter((m) => m.length > 0));
  // Nor is land that both a river and the sea could reach counted twice.
  const seaOnly = (zone: FloodZoneNumber, shapes: MultiPolygon[]) => (byZone.rivers[zone].length === 0 ? shapes : shapes.map((m) => polygonClipping.difference(m, ...byZone.rivers[zone])).filter((m) => m.length > 0));
  const shapes: FloodShapes = { rivers: { 3: byZone.rivers[3], 2: less3(byZone.rivers[2]) }, sea: { 3: seaOnly(3, byZone.sea[3]), 2: seaOnly(2, less3(byZone.sea[2])) } };
  return { ...zonesOn(boundary, shapes), sourceDate: "" };
}
