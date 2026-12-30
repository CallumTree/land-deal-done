// Our own copies of open maps, cut into 10 km squares: England's planning
// maps (scripts/england-maps.py) and the Land Registry's outlines in Wales
// (scripts/wales-titles.py). Looked up from files that go out with the app,
// so it doesn't matter whether anybody else's service is awake.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import type { Feature } from "@/lib/siteChecks/server/wfs";

export type Copy = "england" | "wales";

const SQUARE_M = 10_000;
const unzip = promisify(gunzip);

/** Pieces, each an outline and then any holes in it. A piece with one corner is a point. */
export type Shape = BNGPoint[][][];
interface Entry {
  name: string;
  shape: Shape;
  /** West, south, east, north. */
  box: [number, number, number, number];
}
type Square = Map<string, Entry[]>;

/** The last few squares looked at: people try several sites in one place. */
const kept = new Map<string, Promise<Square>>();
const KEEP = 6;

function square(copy: Copy, x: number, y: number): Promise<Square> {
  const key = `${copy}/${x}-${y}`;
  const found = kept.get(key) ?? read(key, x * SQUARE_M, y * SQUARE_M);
  kept.delete(key);
  kept.set(key, found);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  found.catch(() => kept.delete(key));
  return found;
}

/** No file means it's outside what was copied, and that's never the same as nothing there: this throws. */
async function read(key: string, e0: number, n0: number): Promise<Square> {
  const file = await readFile(path.join(process.cwd(), "data", `${key}.json.gz`));
  const packed = JSON.parse((await unzip(file)).toString()) as Record<string, [string, number[][][]][]>;
  return new Map(
    Object.entries(packed).map(([set, entries]) => [
      set,
      entries.map(([name, pieces]) => {
        const box: Entry["box"] = [Infinity, Infinity, -Infinity, -Infinity];
        const shape = pieces.map((rings) => rings.map((steps) => unpacked(steps, e0, n0, box)));
        return { name, shape, box };
      }),
    ])
  );
}

/** Each corner is written as how far it is from the last, in tenths of a metre. */
function unpacked(steps: number[], e0: number, n0: number, box: Entry["box"]): BNGPoint[] {
  const out: BNGPoint[] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i];
    y += steps[i + 1];
    const p: BNGPoint = [e0 + x / 10, n0 + y / 10];
    out.push(p);
    box[0] = Math.min(box[0], p[0]);
    box[1] = Math.min(box[1], p[1]);
    box[2] = Math.max(box[2], p[0]);
    box[3] = Math.max(box[3], p[1]);
  }
  return out;
}

const boxOf = (ring: BNGPoint[]): Entry["box"] => {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const apart = (a: Entry["box"], b: Entry["box"], m: number) => a[0] > b[2] + m || a[2] < b[0] - m || a[1] > b[3] + m || a[3] < b[1] - m;

/** How far a shape is from the site, m, looking no further than `most`. 0 = on it. */
export function howFar(shape: Shape, site: BNGPolygon, most: number): number {
  const around = boxOf(site);
  let best = Infinity;
  for (const [outer, ...holes] of shape) {
    if (outer.some((p) => geo.pointInPolygon(p, site))) return 0;
    if (outer.length > 2 && geo.pointInPolygon(site[0], outer) && !holes.some((h) => geo.pointInPolygon(site[0], h))) return 0;
    for (const ring of [outer, ...holes]) {
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
        if (apart(boxOf([a, b]), around, Math.min(best, most))) continue;
        for (let k = 0; k < site.length; k++) {
          const [c, d] = [site[k], site[(k + 1) % site.length]];
          if (ring.length > 1 && geo.segmentsIntersect(a, b, c, d)) return 0;
          best = Math.min(best, geo.distancePointToSegment(a, c, d), geo.distancePointToSegment(c, a, b));
        }
      }
    }
  }
  return best <= most ? best : Infinity;
}

/** The whole shape of everything a spot is in. */
export async function shapesAt(copy: Copy, set: string, p: BNGPoint): Promise<Shape[]> {
  const sq = await square(copy, Math.floor(p[0] / SQUARE_M), Math.floor(p[1] / SQUARE_M));
  return (sq.get(set) ?? []).filter(({ box, shape }) => !apart(box, [p[0], p[1], p[0], p[1]], 0) && shape.some(([outer, ...holes]) => geo.pointInPolygon(p, outer) && !holes.some((h) => geo.pointInPolygon(p, h)))).map((e) => e.shape);
}

/** What's on the site, and what's within so many metres of it, nearest first. */
export async function nearInCopy(copy: Copy, sets: string[], site: BNGPolygon, metres: number): Promise<{ on: Feature[]; around: Feature[] }> {
  const box = boxOf(site);
  const at = (v: number) => Math.floor(v / SQUARE_M);
  const squares: Promise<Square>[] = [];
  for (let x = at(box[0] - metres); x <= at(box[2] + metres); x++) for (let y = at(box[1] - metres); y <= at(box[3] + metres); y++) squares.push(square(copy, x, y));
  const found: { feature: Feature; m: number }[] = [];
  for (const sq of await Promise.all(squares)) {
    for (const set of sets) {
      for (const { name, shape, box: b } of sq.get(set) ?? []) {
        if (apart(b, box, metres)) continue;
        const m = howFar(shape, site, metres);
        if (m > metres) continue;
        const closed = shape.map((rings) => rings.map((r) => [...r, r[0]]));
        const point = shape[0][0].length === 1;
        found.push({ m, feature: { properties: { name }, geometry: point ? { type: "Point", coordinates: shape[0][0][0] } : { type: "MultiPolygon", coordinates: closed } } });
      }
    }
  }
  found.sort((a, b) => a.m - b.m);
  return { on: found.filter((f) => f.m === 0).map((f) => f.feature), around: found.map((f) => f.feature) };
}
