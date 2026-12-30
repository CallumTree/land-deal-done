// Flood zones for a site in England, from the Environment Agency's own
// service for its Flood Map for Planning. It covers rivers and the sea.
// Rain running off the land isn't on it.
//
// Not Planning Data, which copies the same map: on 29 Dec 2026 that was
// down for over half an hour, and it's slower when it's up.

import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { BNGPolygon } from "@/engine/types";
import { near, type Feature, type Layer } from "@/lib/siteChecks/server/wfs";
import type { FloodSource, FloodZoneNumber } from "../types";
import { zonesOn, type FloodResult, type FloodShapes } from "./flood";

export const ENGLAND_FLOOD_NAME = "Environment Agency, Flood Map for Planning";

const ZONES: Layer = {
  url: "https://environment.data.gov.uk/spatialdata/flood-map-for-planning-flood-zones/wfs",
  type: "dataset-04532375-a198-476e-985e-0579a0a11b47:Flood_Zones_2_3_Rivers_and_Sea",
  shape: "shape",
  fields: ["flood_zone", "flood_source"],
  asked: "in the address",
};

export async function floodInEngland(boundary: BNGPolygon): Promise<FloodResult> {
  return { ...zonesOn(boundary, sorted(await near(ZONES, boundary, 0, true), boundary)), sourceDate: "" };
}

/** Each zone by where the water comes from, with no land in two of them. */
export function sorted(features: Feature[], boundary: BNGPolygon): FloodShapes {
  const [xs, ys] = [boundary.map((p) => p[0]), boundary.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs) - 5, Math.min(...ys) - 5, Math.max(...xs) + 5, Math.max(...ys) + 5];
  const box: Polygon = [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
  const by: Record<Exclude<FloodSource, "surface">, Record<FloodZoneNumber, MultiPolygon[]>> = { rivers: { 2: [], 3: [] }, sea: { 2: [], 3: [] } };
  for (const { properties: p, geometry: g } of features) {
    const zone = p.flood_zone === "FZ3" ? 3 : p.flood_zone === "FZ2" ? 2 : null;
    if (!zone || !g) continue;
    // One shape can be a whole river, so it's cut down before anything else is done to it.
    const here = polygonClipping.intersection((g.type === "Polygon" ? [g.coordinates] : g.coordinates) as MultiPolygon, box);
    if (here.length > 0) by[p.flood_source === "sea" ? "sea" : "rivers"][zone].push(here);
  }
  const less = (shapes: MultiPolygon[], ...taken: MultiPolygon[]) => (taken.length === 0 ? shapes : shapes.map((m) => polygonClipping.difference(m, ...taken)).filter((m) => m.length > 0));
  const { rivers, sea } = by;
  return {
    rivers: { 3: rivers[3], 2: less(rivers[2], ...rivers[3], ...sea[3]) },
    sea: { 3: less(sea[3], ...rivers[3]), 2: less(sea[2], ...rivers[3], ...sea[3], ...rivers[2]) },
  };
}
