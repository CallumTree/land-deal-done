// Asking Ordnance Survey's National Geographic Database what's in an area.
// Server only: it needs the key, and never passes on what OS said about it.

const COLLECTIONS = "https://api.os.uk/features/ngd/ofa/v1/collections";
const BNG = "http://www.opengis.net/def/crs/EPSG/0/27700";
const PAGE = 100;
const MOST_PAGES = 6;

type Rings = number[][][];
export interface Feature {
  geometry: { type: string; coordinates: unknown } | null;
  properties?: Record<string, unknown>;
}

export class Refused extends Error {}

/** Everything of one kind in an area, and whether that's really all of it. */
export async function read(collection: string, filter: string, area: number[], key: string): Promise<{ features: Feature[]; all: boolean }> {
  const found: Feature[] = [];
  for (let page = 0; page < MOST_PAGES; page++) {
    const url = new URL(`${COLLECTIONS}/${collection}/items`);
    for (const [k, v] of Object.entries({ bbox: area.join(), "bbox-crs": BNG, crs: BNG, filter, limit: String(PAGE), offset: String(page * PAGE) })) url.searchParams.set(k, v);
    const ask = () => fetch(url, { headers: { key }, signal: AbortSignal.timeout(8000) });
    // The first look at a city centre can run out of time. The next one is quick.
    const res = await ask().catch(ask);
    if (res.status === 401 || res.status === 403) throw new Refused(`${res.status}`);
    if (!res.ok) throw new Error(`${res.status}`);
    const { features } = (await res.json()) as { features: Feature[] };
    found.push(...features);
    if (features.length < PAGE) return { features: found, all: true };
  }
  return { features: found, all: false };
}

export const shapesOf = ({ geometry: g }: Feature): Rings[] => (g?.type === "MultiPolygon" ? (g.coordinates as Rings[]) : g?.type === "Polygon" ? [g.coordinates as Rings] : []);
export const linesOf = ({ geometry: g }: Feature): number[][][] => (g?.type === "MultiLineString" ? (g.coordinates as number[][][]) : g?.type === "LineString" ? [g.coordinates as number[][]] : []);

/** Only east and north matter, to the nearest centimetre. */
export const points = (line: number[][]) => line.map(([e, n]): [number, number] => [Math.round(e * 100) / 100, Math.round(n * 100) / 100]);
/** A closed ring's last point repeats its first. */
export const ringOf = (ring: number[][]) => points(ring.slice(0, -1));
/** For the log: what went wrong, and nothing that could hold the key. */
export const saying = (why: unknown) => (why instanceof Error ? why.message.slice(0, 40) : "");
