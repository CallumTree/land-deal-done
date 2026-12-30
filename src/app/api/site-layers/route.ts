// GET /api/site-layers?b=e,n;e,n;...&n=W|E  (BNG metres, 0.1m — see encodeBoundary)
//
// Flood zones on a drawn site, in Wales or England. Runs server-side
// because Wales's map doesn't let a web page ask it directly, and England's
// sends a whole river at a time. Ground heights are /api/ground's job.
//
// Caching is HTTP-only, no tables: the response is a pure function of the
// boundary string and a slowly-changing public dataset, so it's a GET with
// a public Cache-Control and Vercel's CDN does the rest.
//
// Never throws a raw error at the client: every failure becomes
// { status: "unavailable" } with HTTP 200, and the UI says so calmly.

import type { NextRequest } from "next/server";
import { floodInWales, WALES_FLOOD_NAME } from "@/lib/siteLayers/server/flood";
import { ENGLAND_FLOOD_NAME, floodInEngland } from "@/lib/siteLayers/server/floodEngland";
import { decodeBoundary, type SiteLayersResponse, type SiteLayersUnavailableReason } from "@/lib/siteLayers/types";
import { area, isSimplePolygon } from "@/engine/geometry";

export const maxDuration = 30;

// A week at the CDN, a day in the browser, and serve stale for a week
// while revalidating — both datasets update a few times a year.
const CACHE_OK = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800";
// A bad question stays bad.
const CACHE_STABLE_UNAVAILABLE = "public, max-age=86400, s-maxage=604800";
// An upstream blip shouldn't be pinned for a week — retry soon.
const CACHE_FAILED = "public, max-age=0, s-maxage=60";

function unavailable(reason: SiteLayersUnavailableReason, cacheControl: string) {
  const body: SiteLayersResponse = { status: "unavailable", reason };
  return Response.json(body, { headers: { "Cache-Control": cacheControl } });
}

function formatDate(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export async function GET(request: NextRequest) {
  const boundary = decodeBoundary(request.nextUrl.searchParams.get("b"));
  const nation = request.nextUrl.searchParams.get("n");
  if (!boundary || (nation !== "W" && nation !== "E") || !isSimplePolygon(boundary) || area(boundary) < 1) return unavailable("bad-input", CACHE_STABLE_UNAVAILABLE);

  try {
    const flood = await (nation === "E" ? floodInEngland : floodInWales)(boundary);

    const body: SiteLayersResponse = {
      status: "ok",
      flood: { anyPct: flood.anyPct, zones: flood.zones },
      sources: {
        flood: { name: nation === "E" ? ENGLAND_FLOOD_NAME : WALES_FLOOD_NAME, date: formatDate(flood.sourceDate) },
      },
    };
    return Response.json(body, { headers: { "Cache-Control": CACHE_OK } });
  } catch (err) {
    console.error("site-layers failed", err);
    return unavailable("upstream-failed", CACHE_FAILED);
  }
}
