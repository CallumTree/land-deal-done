// GET /api/roads?area=w,s,e,n  (whole hundreds of National Grid metres)
//
// Where the roads round a site really are, kerb to kerb, and what already
// stands on it, from Ordnance Survey's National Geographic Database. Homes
// may only face a road that runs along the red line, the way in should meet
// one, and nobody should be shown a layout over somebody's house unawares.
//
// Runs on the server so an answer is kept at the edge for a week: OS counts
// every request, and the same field asks the same question each time. Never
// passes on what OS said, which can quote the key.

import type { NextRequest } from "next/server";
import { readArea, type RoadsResponse } from "@/lib/roads/types";

export const maxDuration = 20;

const COLLECTIONS = "https://api.os.uk/features/ngd/ofa/v1/collections";
const BNG = "http://www.opengis.net/def/crs/EPSG/0/27700";
/** What cars drive on. Tracks, paths and pavements aren't a way in or a frontage. */
const DRIVEN = "description IN ('Road','Lay-by','Shared Use Carriageway','Traffic Calming')";
/** Garden sheds aren't news. */
const BIGGER_THAN_A_SHED = "geometry_area_m2 >= 15";
const PAGE = 100;
const MOST_PAGES = 6;

type Rings = number[][][];
interface Feature {
  geometry: { type: string; coordinates: Rings | Rings[] } | null;
  properties?: Record<string, unknown>;
}

function answer(body: RoadsResponse, seconds: number) {
  return Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
}

class Refused extends Error {}

/** Everything of one kind in an area, and whether that's really all of it. */
async function read(collection: string, filter: string, area: number[], key: string): Promise<{ features: Feature[]; all: boolean }> {
  const found: Feature[] = [];
  for (let page = 0; page < MOST_PAGES; page++) {
    const url = new URL(`${COLLECTIONS}/${collection}/items`);
    for (const [k, v] of Object.entries({ bbox: area.join(), "bbox-crs": BNG, crs: BNG, filter, limit: String(PAGE), offset: String(page * PAGE) })) url.searchParams.set(k, v);
    const res = await fetch(url, { headers: { key }, signal: AbortSignal.timeout(8000) });
    if (res.status === 401 || res.status === 403) throw new Refused(`${res.status}`);
    if (!res.ok) throw new Error(`${res.status}`);
    const { features } = (await res.json()) as { features: Feature[] };
    found.push(...features);
    if (features.length < PAGE) return { features: found, all: true };
  }
  return { features: found, all: false };
}

const shapesOf = ({ geometry }: Feature): Rings[] => (!geometry ? [] : geometry.type === "MultiPolygon" ? (geometry.coordinates as Rings[]) : [geometry.coordinates as Rings]);
/** Closed rings with heights: the last point repeats the first, and only east and north matter. */
const flat = (ring: number[][]) => ring.slice(0, -1).map(([e, n]): [number, number] => [Math.round(e * 100) / 100, Math.round(n * 100) / 100]);

export async function GET(request: NextRequest) {
  const area = readArea(request.nextUrl.searchParams.get("area"));
  if (!area) return answer({ status: "unavailable", reason: "bad-input" }, 86400);
  const key = process.env.NEXT_PUBLIC_OS_API_KEY;
  if (!key) return answer({ status: "unavailable", reason: "no-key" }, 60);
  const [roads, buildings] = await Promise.allSettled([read("trn-fts-roadtrackorpath-3", DRIVEN, area, key), read("bld-fts-building-4", BIGGER_THAN_A_SHED, area, key)]);
  if (buildings.status === "rejected") console.error("buildings: OS answered", buildings.reason instanceof Error ? buildings.reason.message.slice(0, 40) : "");
  if (roads.status === "rejected") {
    console.error("roads: OS answered", roads.reason instanceof Error ? roads.reason.message.slice(0, 40) : "");
    return answer({ status: "unavailable", reason: roads.reason instanceof Refused ? "refused" : "upstream-failed" }, 60);
  }
  // Half a list would read as "that's all there is".
  const standing = buildings.status === "fulfilled" && buildings.value.all ? buildings.value.features : null;
  return answer(
    {
      status: "ok",
      roads: roads.value.features.flatMap(shapesOf).map((rings) => rings.map(flat)),
      buildings: standing && standing.flatMap((f) => shapesOf(f).map((rings) => ({ outline: flat(rings[0]), home: /residential/i.test(String(f.properties?.buildinguse ?? "")) }))),
    },
    standing ? 604800 : 600
  );
}
