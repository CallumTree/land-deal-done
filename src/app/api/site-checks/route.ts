// GET /api/site-checks?b=e,n;e,n;...&n=W|E|S
//
// Which open maps a site falls on (lib/siteChecks). Runs on the server
// because none of the map services lets a web page ask it directly.
// The answer is kept at the edge for a week, less if a map didn't answer.

import type { NextRequest } from "next/server";
import { area, isSimplePolygon } from "@/engine/geometry";
import { lookAt } from "@/lib/siteChecks/server/look";
import type { Nation, SiteChecksResponse } from "@/lib/siteChecks/types";
import { decodeBoundary } from "@/lib/siteLayers/types";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const site = decodeBoundary(request.nextUrl.searchParams.get("b"));
  const nation = request.nextUrl.searchParams.get("n");
  const say = (body: SiteChecksResponse, seconds: number) => Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
  if (!site || !isSimplePolygon(site) || area(site) < 1 || !["W", "E", "S"].includes(nation ?? "")) return say({ status: "unavailable" }, 86400);
  const found = await lookAt(site, nation as Nation);
  return say(found, found.failed.length > 0 ? 300 : 604800);
}
