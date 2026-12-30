// GET /api/map/{z}/{y}/{x}
//
// One square of Ordnance Survey's map, as shapes for us to draw in our own
// way. It goes through here because the key is one we pay for, and in the page
// anybody could take it. Never passes on what OS said, which can quote it.

import { isSquare } from "@/lib/baseMap/grid";
import { saying } from "@/lib/osNgd";

const SQUARES = "https://api.os.uk/maps/vector/ngd/ota/v1/collections/ngd-base/tiles/27700";
const DAY = 86400;

export async function GET(_: Request, { params }: { params: Promise<{ z: string; y: string; x: string }> }) {
  const at = await params;
  const [z, y, x] = [at.z, at.y, at.x].map(Number);
  if (!isSquare(z, y, x)) return new Response(null, { status: 404 });
  const key = process.env.NEXT_PUBLIC_OS_API_KEY;
  // Refused, so the page goes back to OS's own pictures and doesn't keep asking.
  if (!key) return new Response(null, { status: 403 });
  try {
    const res = await fetch(`${SQUARES}/${z}/${y}/${x}`, { headers: { key }, signal: AbortSignal.timeout(8000) });
    if (res.status === 401 || res.status === 403) {
      console.error("map: OS refused", res.status);
      return new Response(null, { status: 403 });
    }
    // Open sea has no square.
    if (res.status === 404 || res.status === 204) return new Response(null, { status: 204, headers: { "Cache-Control": `private, max-age=${DAY}` } });
    if (!res.ok) throw new Error(`${res.status}`);
    return new Response(res.body, { headers: { "Content-Type": "application/vnd.mapbox-vector-tile", "Cache-Control": `private, max-age=${DAY}` } });
  } catch (why) {
    console.error("map: OS answered", saying(why));
    return new Response(null, { status: 502 });
  }
}
