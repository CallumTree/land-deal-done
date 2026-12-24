// GET /api/roads?area=w,s,e,n  (whole hundreds of National Grid metres)
//
// Where the roads round a site really are, kerb to kerb, from Ordnance
// Survey's National Geographic Database. Homes may only face a road that
// runs along the red line, and the way in should meet one.
//
// Runs on the server so an answer is kept at the edge for a week: OS counts
// every request, and the same field asks the same question each time. Never
// passes on what OS said, which can quote the key.

import type { NextRequest } from "next/server";
import type { BNGPolygon } from "@/engine/types";
import { readArea, type RoadsResponse } from "@/lib/roads/types";

export const maxDuration = 20;

const ITEMS = "https://api.os.uk/features/ngd/ofa/v1/collections/trn-fts-roadtrackorpath-3/items";
const BNG = "http://www.opengis.net/def/crs/EPSG/0/27700";
/** What cars drive on. Tracks, paths and pavements aren't a way in or a frontage. */
const DRIVEN = "description IN ('Road','Lay-by','Shared Use Carriageway','Traffic Calming')";
const PAGE = 100;
const MOST_PAGES = 6;

interface Feature {
  geometry: { type: string; coordinates: number[][][] | number[][][][] } | null;
}

function answer(body: RoadsResponse, seconds: number) {
  return Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
}

export async function GET(request: NextRequest) {
  const area = readArea(request.nextUrl.searchParams.get("area"));
  if (!area) return answer({ status: "unavailable", reason: "bad-input" }, 86400);
  const key = process.env.NEXT_PUBLIC_OS_API_KEY;
  if (!key) return answer({ status: "unavailable", reason: "no-key" }, 60);
  const roads: BNGPolygon[][] = [];
  try {
    for (let page = 0; page < MOST_PAGES; page++) {
      const url = new URL(ITEMS);
      for (const [k, v] of Object.entries({ bbox: area.join(), "bbox-crs": BNG, crs: BNG, filter: DRIVEN, limit: String(PAGE), offset: String(page * PAGE) })) url.searchParams.set(k, v);
      const res = await fetch(url, { headers: { key }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) {
        console.error("roads: OS answered", res.status);
        return answer({ status: "unavailable", reason: res.status === 401 || res.status === 403 ? "refused" : "upstream-failed" }, 60);
      }
      const { features } = (await res.json()) as { features: Feature[] };
      for (const { geometry } of features) {
        if (!geometry) continue;
        const shapes = (geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates]) as number[][][][];
        // Closed rings with heights: the last point repeats the first, and only east and north matter.
        for (const rings of shapes) roads.push(rings.map((ring) => ring.slice(0, -1).map(([e, n]) => [Math.round(e * 100) / 100, Math.round(n * 100) / 100])));
      }
      if (features.length < PAGE) break;
    }
    return answer({ status: "ok", roads }, 604800);
  } catch (err) {
    console.error("roads failed", err instanceof Error ? err.name : "");
    return answer({ status: "unavailable", reason: "upstream-failed" }, 60);
  }
}
