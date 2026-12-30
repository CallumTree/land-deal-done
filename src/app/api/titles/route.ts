// GET /api/titles?p=e,n
//
// The outline of the registered land a spot is in, smallest first. Wales
// from our own copy (lib/ourCopy), England from Planning Data. Kept at the
// edge for a week.

import type { NextRequest } from "next/server";
import * as geo from "@/engine/geometry";
import type { BNGPoint } from "@/engine/types";
import type { TitlesResponse } from "@/lib/find/land";
import { fromGrid } from "@/lib/grid";
import { shapesAt } from "@/lib/ourCopy/server";
import { shapeOf, type Shape } from "@/lib/siteChecks/titles";

export const maxDuration = 30;

async function inEngland(p: BNGPoint): Promise<Shape[]> {
  const url = new URL("https://www.planning.data.gov.uk/entity.json");
  url.searchParams.set("dataset", "title-boundary");
  url.searchParams.set("field", "geometry");
  url.searchParams.set("geometry", `POINT(${fromGrid(p).map((d) => d.toFixed(7)).join(" ")})`);
  url.searchParams.set("geometry_relation", "intersects");
  url.searchParams.set("limit", "10");
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`planning data ${res.status}`);
  return ((await res.json()) as { entities: { geometry?: string }[] }).entities.flatMap((e) => (e.geometry ? [shapeOf(e.geometry)] : []));
}

export async function GET(request: NextRequest) {
  const p = (request.nextUrl.searchParams.get("p") ?? "").split(",").map(Number) as BNGPoint;
  const say = (body: TitlesResponse, seconds: number) => Response.json(body, { headers: { "Cache-Control": `public, max-age=${Math.min(seconds, 86400)}, s-maxage=${seconds}` } });
  if (p.length !== 2 || !p.every(Number.isFinite) || p[0] < 0 || p[0] > 700000 || p[1] < 0 || p[1] > 1300000) return say({ status: "unavailable" }, 86400);
  try {
    // No file means it's nowhere near Wales.
    let found = await shapesAt("wales", "title", p).catch(() => [] as Shape[]);
    if (found.length === 0) found = await inEngland(p);
    // Only the piece that was tapped: a title can be several fields apart.
    const pieces = found.flatMap((shape) => shape.filter(([outer]) => geo.pointInPolygon(p, outer)));
    pieces.sort((a, b) => geo.area(a[0]) - geo.area(b[0]));
    return say({ status: "ok", titles: pieces.slice(0, 5).map((rings) => rings.map((r) => geo.stripClosingDuplicate(r).map(([e, n]) => [Math.round(e * 10) / 10, Math.round(n * 10) / 10] as BNGPoint))) }, 604800);
  } catch (err) {
    console.error("titles failed", err instanceof Error ? err.message : err);
    return say({ status: "unavailable" }, 60);
  }
}
