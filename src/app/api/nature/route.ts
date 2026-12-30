// GET /api/nature?area=w,s,e,n  (whole hundreds of National Grid metres)
//
// The hedges, trees and ponds in and round a site, from Ordnance Survey's
// National Geographic Database: what decides whether a council's ecologist
// will ask about bats and newts. Kept at the edge for a week, like the roads.

import type { NextRequest } from "next/server";
import { PONDS_WITHIN_M, type NatureResponse } from "@/lib/nature/types";
import { linesOf, points, read, ringOf, saying, shapesOf } from "@/lib/osNgd";
import { readArea } from "@/lib/roads/types";

export const maxDuration = 20;

const HEDGES = "description IN ('Hedge','Tree Canopy','Wooded Strip')";
const TREES = "oslandcovertiera = 'Trees' OR description IN ('Scrub','Orchard')";
/** Still water small enough to be a pond (up to 2 ha), and not a puddle or a reservoir. */
const PONDS = "description IN ('Still Water','Dew Pond','Moat','Static Water As Source Of Watercourse','Reeds In Water') AND geometry_area_m2 >= 10 AND geometry_area_m2 <= 20000";

function answer(body: NatureResponse, seconds: number) {
  return Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
}

export async function GET(request: NextRequest) {
  const area = readArea(request.nextUrl.searchParams.get("area"));
  if (!area) return answer({ status: "unavailable" }, 86400);
  const key = process.env.NEXT_PUBLIC_OS_API_KEY;
  if (!key) return answer({ status: "unavailable" }, 60);
  const [w, s, e, n] = area;
  const wide = [Math.max(0, w - PONDS_WITHIN_M), Math.max(0, s - PONDS_WITHIN_M), e + PONDS_WITHIN_M, n + PONDS_WITHIN_M];
  try {
    const [hedges, trees, ponds] = await Promise.all([read("str-fts-fieldboundary-1", HEDGES, area, key), read("lnd-fts-land-3", TREES, area, key), read("wtr-fts-water-3", PONDS, wide, key)]);
    return answer(
      {
        status: "ok",
        hedges: hedges.features.flatMap(linesOf).map(points),
        trees: trees.features.flatMap(shapesOf).map((rings) => ringOf(rings[0])),
        woods: trees.features.filter((f) => f.properties?.oslandcovertiera === "Trees").flatMap(shapesOf).map((rings) => rings.map(ringOf)),
        ponds: ponds.features.flatMap(shapesOf).map((rings) => ringOf(rings[0])),
      },
      604800
    );
  } catch (err) {
    console.error("nature: OS answered", saying(err));
    return answer({ status: "unavailable" }, 60);
  }
}
