// GET /api/ground?box=west,south,east,north&n=W|E
//
// Real ground heights for a patch of land (lib/ground). The ground hardly
// ever changes, so an answer is kept at the edge for a month.

import type { NextRequest } from "next/server";
import { groundIn } from "@/lib/ground/server";
import type { GroundResponse } from "@/lib/ground/types";
import type { Nation } from "@/lib/siteChecks/types";

export const maxDuration = 45;

export async function GET(request: NextRequest) {
  const box = (request.nextUrl.searchParams.get("box") ?? "").split(",").map(Number);
  const nation = request.nextUrl.searchParams.get("n");
  const say = (body: GroundResponse, seconds: number) => Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
  const [w, s, e, n] = box;
  if (box.length !== 4 || !box.every((v) => Number.isInteger(v) && v >= 0 && v <= 1300000) || e <= w || n <= s || !["W", "E", "S"].includes(nation ?? "")) return say({ status: "unavailable", reason: "bad-input" }, 86400);
  try {
    return say(await groundIn(nation as Nation, box), 2592000);
  } catch (err) {
    console.error("ground heights failed", err instanceof Error ? err.message : err);
    return say({ status: "unavailable", reason: "upstream-failed" }, 60);
  }
}
