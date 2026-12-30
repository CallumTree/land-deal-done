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
import { read, Refused, ringOf, saying, shapesOf } from "@/lib/osNgd";
import { readArea, type RoadsResponse } from "@/lib/roads/types";

export const maxDuration = 20;

/** What cars drive on. Tracks, paths and pavements aren't a way in or a frontage. */
const DRIVEN = "description IN ('Road','Lay-by','Shared Use Carriageway','Traffic Calming')";
/** Garden sheds aren't news. */
const BIGGER_THAN_A_SHED = "geometry_area_m2 >= 15";
/** The bands the map gives for anything up to the First World War, which is when bats start to like a roof. */
const OLD = ["Pre-1837", "Pre-1919", "1837-1869", "1870-1918"];

function answer(body: RoadsResponse, seconds: number) {
  return Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
}

export async function GET(request: NextRequest) {
  const area = readArea(request.nextUrl.searchParams.get("area"));
  if (!area) return answer({ status: "unavailable", reason: "bad-input" }, 86400);
  const key = process.env.NEXT_PUBLIC_OS_API_KEY;
  if (!key) return answer({ status: "unavailable", reason: "no-key" }, 60);
  const [roads, buildings] = await Promise.allSettled([read("trn-fts-roadtrackorpath-3", DRIVEN, area, key), read("bld-fts-building-4", BIGGER_THAN_A_SHED, area, key)]);
  if (buildings.status === "rejected") console.error("buildings: OS answered", saying(buildings.reason));
  if (roads.status === "rejected") {
    console.error("roads: OS answered", saying(roads.reason));
    return answer({ status: "unavailable", reason: roads.reason instanceof Refused ? "refused" : "upstream-failed" }, 60);
  }
  // Half a list would read as "that's all there is".
  const standing = buildings.status === "fulfilled" && buildings.value.all ? buildings.value.features : null;
  return answer(
    {
      status: "ok",
      roads: roads.value.features.flatMap(shapesOf).map((rings) => rings.map(ringOf)),
      buildings:
        standing &&
        standing.flatMap((f) => {
          const use = String(f.properties?.buildinguse ?? "");
          return shapesOf(f).map((rings) => ({ outline: ringOf(rings[0]), home: /residential/i.test(use), old: OLD.includes(String(f.properties?.buildingage_period)), farm: /agriculture/i.test(use) }));
        }),
    },
    standing ? 604800 : 600
  );
}
