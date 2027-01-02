// Land to choose from before there's a site: what councils have set aside
// for homes, what's on England's brownfield registers, and the edge of any
// other registered land. The first two are files that go out with the app
// (public/land, from scripts/land-to-find.py), read a 20 km square at a time.
//
// Where a council lists its sites but hasn't released their outlines, each is
// a spot we found ourselves from what its papers say (Listed). The outline is
// the council's, so we don't have one and never pretend to.

import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";

/** How many homes somebody else expects: one figure, or from and to. */
export type Homes = number | [number, number] | null;

export interface Plan {
  council: string;
  plan: string;
  year: number;
  url: string;
  /** Not adopted yet. */
  draft?: boolean;
  /** The map doesn't say what the land is set aside for. */
  unknown?: boolean;
  /** The councils it's for, by official code. "E09" is every one in London. A national park's has none: it goes by name. */
  codes?: string[];
  /** Only some of what's set aside: Greater Manchester's has the biggest sites and nothing else. */
  part?: boolean;
}

/** Land set aside in a council's plan. */
export interface SetAside {
  id: number;
  plan: Plan;
  name: string;
  homes: Homes;
  /** For homes and something else too. */
  mixed: boolean;
  /** How many separate pieces it's in. The homes are for all of them together. */
  pieces: number;
  /** The outline, then any holes in it. */
  rings: BNGPolygon[];
  /** Homes already stand all over it (scripts/land-seen.py), so it isn't offered. */
  built: boolean;
}

/** What's drawn inside land set aside, close to: the buildings that are there, or the homes that could be. */
export type Inside = { kind: "built"; buildings: BNGPolygon[] } | { kind: "village"; roads: BNGPoint[][]; homes: BNGPolygon[] };

/** Land set aside in a council's plan, where all we have is a spot on it. */
export interface Listed {
  at: BNGPoint;
  plan: Plan;
  name: string;
  hectares: number;
  homes: number;
  /** How far along it is, in a sentence. */
  note: string;
  /** The council or another public body owns it. */
  isPublic: boolean;
}

/** A site on a brownfield register. A spot, because the registers don't give outlines. */
export interface Brownfield {
  at: BNGPoint;
  name: string;
  hectares: number;
  homes: Homes;
  /** When it went on the register. */
  year: string;
  council: string;
  /** Somebody had already asked for permission. */
  asked: boolean;
}

export type TitlesResponse = { status: "ok"; titles: BNGPolygon[][] } | { status: "unavailable" };

const SQUARE_M = 20_000;

interface About {
  copied: string;
  squares: string[];
  plans: Plan[];
}
interface Packed {
  set: { i: number; p: number; n: string; h?: Homes | [null, number]; m?: 1; k?: number; b?: 1; r: number[][] }[];
  brown: [number, number, string, number, Homes, string, string, 0 | 1][];
  spot?: [number, number, string, number, number, number, string, 0 | 1][];
}
export interface Square {
  set: SetAside[];
  brown: Brownfield[];
  listed: Listed[];
}

const get = async <T>(name: string): Promise<T> => {
  const res = await fetch(`/land/${name}.json`);
  if (!res.ok) throw new Error(`land ${name} ${res.status}`);
  return res.json() as Promise<T>;
};

/** Asked for once. A failure is forgotten, so it's tried again next time. */
function once<T>(ask: () => Promise<T>): () => Promise<T> {
  let asked: Promise<T> | null = null;
  return () => (asked ??= ask().catch((err) => {
    asked = null;
    throw err;
  }));
}

export const aboutLand = once(() => get<About>("about"));

/** Every one of them as a dot, for when the whole country is in view: eastings and northings in turn, in hundreds of metres. */
export const everyDot = once(() => get<{ set: number[]; brown: number[]; spot: number[] }>("all"));

const squares = new Map<string, () => Promise<Square>>();

function square(key: string): Promise<Square> {
  let ask = squares.get(key);
  if (!ask) {
    const [e0, n0] = key.split("-").map((v) => Number(v) * SQUARE_M);
    ask = once(async () => {
      const [{ plans }, packed] = await Promise.all([aboutLand(), get<Packed>(key)]);
      return {
        set: packed.set.map((s) => ({ id: s.i, plan: plans[s.p], name: s.n, homes: known(s.h), mixed: s.m === 1, pieces: s.k ?? 1, rings: s.r.map((steps) => unpacked(steps, e0, n0)), built: s.b === 1 })),
        brown: packed.brown.map(([x, y, name, hectares, homes, year, council, asked]) => ({ at: [x, y] as BNGPoint, name, hectares, homes, year, council, asked: asked === 1 })),
        listed: (packed.spot ?? []).map(([x, y, name, hectares, homes, plan, note, isPublic]) => ({ at: [x, y] as BNGPoint, plan: plans[plan], name, hectares, homes, note, isPublic: isPublic === 1 })),
      };
    });
    squares.set(key, ask);
  }
  return ask();
}

/** Some plans only give the most. */
const known = (h: Homes | [number | null, number] | undefined): Homes => (Array.isArray(h) ? (h[0] === null ? h[1] : (h as [number, number])) : (h ?? null));

/** Each corner is written as how far it is from the last, in tenths of a metre. */
function unpacked(steps: number[], e0: number, n0: number): BNGPolygon {
  const out: BNGPolygon = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < steps.length; i += 2) out.push([e0 + (x += steps[i]) / 10, n0 + (y += steps[i + 1]) / 10]);
  return out;
}

/** Everything in a box: west, south, east, north. */
export async function landIn([w, s, e, n]: number[]): Promise<Square> {
  const { squares: there } = await aboutLand();
  const keys: string[] = [];
  const at = (v: number) => Math.floor(v / SQUARE_M);
  for (let x = at(w); x <= at(e); x++) for (let y = at(s); y <= at(n); y++) if (there.includes(`${x}-${y}`)) keys.push(`${x}-${y}`);
  const found = await Promise.all(keys.map(square));
  // Land across a line between squares is in both.
  const set = new Map(found.flatMap((f) => f.set).map((a) => [a.id, a]));
  return { set: [...set.values()], brown: found.flatMap((f) => f.brown), listed: found.flatMap((f) => f.listed) };
}

const insides = new Map<string, () => Promise<[number, Inside][]>>();

/**
 * What to draw inside each piece in a box, by its id. The villages are our engine's own work for the council's number of
 * homes, done beforehand (scripts/ghosts.mts). Files of their own, because they're only wanted close to.
 */
export async function insideOf([w, s, e, n]: number[]): Promise<Map<number, Inside>> {
  const { squares: there } = await aboutLand();
  const at = (v: number) => Math.floor(v / SQUARE_M);
  const asked: Promise<[number, Inside][]>[] = [];
  for (let x = at(w); x <= at(e); x++) for (let y = at(s); y <= at(n); y++) {
    const key = `${x}-${y}`;
    if (!there.includes(key)) continue;
    let ask = insides.get(key);
    if (!ask) insides.set(key, (ask = once(async () => {
      // Where a map doesn't say what the land's for, there's nothing to draw.
      if (!(await square(key)).set.some((a) => !a.plan.unknown)) return [];
      const res = await fetch(`/ghosts/${key}.json`);
      if (!res.ok) throw new Error(`ghosts ${key} ${res.status}`);
      const packed = (await res.json()) as Record<string, { b: number[][] } | { r: number[][]; h: number[] }>;
      return Object.entries(packed).map(([id, p]): [number, Inside] => {
        const points = (steps: number[]) => unpacked(steps, x * SQUARE_M, y * SQUARE_M);
        if ("b" in p) return [Number(id), { kind: "built", buildings: p.b.map(points) }];
        const corners = points(p.h);
        const homes = Array.from({ length: corners.length / 3 }, (_, i): BNGPolygon => {
          const [a, b, c] = corners.slice(i * 3, i * 3 + 3);
          return [a, b, c, [a[0] + c[0] - b[0], a[1] + c[1] - b[1]]];
        });
        return [Number(id), { kind: "village", roads: p.r.map(points), homes }];
      });
    })));
    asked.push(ask());
  }
  return new Map((await Promise.all(asked)).flat());
}

export async function titlesAt(p: BNGPoint, signal: AbortSignal): Promise<TitlesResponse> {
  const res = await fetch(`/api/titles?p=${p.map((v) => Math.round(v)).join()}`, { signal });
  if (!res.ok) throw new Error(`titles ${res.status}`);
  return res.json() as Promise<TitlesResponse>;
}

const holds = ([outer, ...holes]: BNGPolygon[], p: BNGPoint) => geo.pointInPolygon(p, outer) && !holes.some((h) => geo.pointInPolygon(p, h));

/** The smallest set-aside land a spot is in: a big one can have others inside it. */
export const setAsideAt = (land: Square, p: BNGPoint): SetAside | null =>
  land.set.filter((a) => holds(a.rings, p)).sort((a, b) => geo.area(a.rings[0]) - geo.area(b.rings[0]))[0] ?? null;

/** What a council's plan says about a site: whose plan, and how many homes where the site is all of what was set aside. */
export interface Planned {
  plan: Plan;
  homes: Homes;
}

/** Sizes this close are the same land: 15% either way. */
const isAllOf = (siteM2: number, m2: number) => siteM2 / m2 > 0.85 && siteM2 / m2 < 1.15;

export function plannedOn(land: Square, site: BNGPolygon): Planned | null {
  const m2 = geo.area(site);
  const under = setAsideUnder(land, site);
  // The council's number of homes is for all of its land, so it only counts where this is about all of it.
  if (under) return { plan: under.plan, homes: under.pieces === 1 && isAllOf(m2, geo.area(under.rings[0])) ? under.homes : null };
  const spot = land.listed.find((l) => geo.pointInPolygon(l.at, site));
  // On a whole farm with one small site in it, it says nothing about the rest.
  if (!spot || m2 > spot.hectares * 15_000) return null;
  return { plan: spot.plan, homes: isAllOf(m2, spot.hectares * 10_000) ? spot.homes : null };
}

/** A listed site this spot could be part of: nobody has its outline, but it's within reach of the pin. */
export const maybePartOf = (land: Square, p: BNGPoint): Listed | null =>
  land.listed
    .map((l) => ({ l, d: geo.length(geo.sub(p, l.at)) }))
    .filter(({ l, d }) => d < Math.sqrt(l.hectares * 10_000))
    .sort((a, b) => a.d - b.d)[0]?.l ?? null;

/** Whose plan says what a spot is for, and that plan if we have all of it. */
export interface WhosePlan {
  who: string;
  plan: Plan | null;
}
export function whosePlan(plans: Plan[], { council, code, nationalPark }: { council: string; code: string | null; nationalPark: string | null }): WhosePlan {
  // A national park makes its own plan, whichever council the land is in.
  if (nationalPark) return { who: nationalPark, plan: plans.find((p) => p.council.startsWith(nationalPark.replace(/ National Park.*/, ""))) ?? null };
  return { who: council, plan: plans.find((p) => !p.part && p.codes?.some((c) => code?.startsWith(c))) ?? null };
}

/** The land set aside that a site is on, if it takes up most of the site. */
export function setAsideUnder(land: Square, site: BNGPolygon): SetAside | null {
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const spots: BNGPoint[] = [];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 15; j++) {
    const p: BNGPoint = [w + ((i + 0.5) * (e - w)) / 15, s + ((j + 0.5) * (n - s)) / 15];
    if (geo.pointInPolygon(p, site)) spots.push(p);
  }
  const best = land.set.map((a) => ({ a, share: spots.filter((p) => holds(a.rings, p)).length / Math.max(1, spots.length) })).sort((x, y) => y.share - x.share || geo.area(x.a.rings[0]) - geo.area(y.a.rings[0]))[0];
  return best && best.share > 0.5 ? best.a : null;
}

/** More corners than this slow the design down and say nothing more about the land. */
const MOST_CORNERS = 90;

/** An outline the design can work with: the same shape with no more corners than it needs. */
export function asSite(outline: BNGPolygon): BNGPolygon | null {
  for (const slack of [0.3, 0.6, 1, 1.5, 2.5, 4, 6]) {
    const thin = thinned(geo.stripClosingDuplicate(outline), slack);
    if (thin.length >= 3 && (thin.length <= MOST_CORNERS || slack === 6) && geo.isSimplePolygon(thin)) return thin.map(([e, n]) => [Math.round(e * 10) / 10, Math.round(n * 10) / 10] as BNGPoint);
  }
  return null;
}

/** Douglas and Peucker's way: a corner goes if the line without it passes within `slack` metres. */
function thinned(ring: BNGPolygon, slack: number): BNGPolygon {
  // Cut the ring at two far corners, so both halves have fixed ends.
  const far = ring.reduce((best, p, i) => (geo.length(geo.sub(p, ring[0])) > geo.length(geo.sub(ring[best], ring[0])) ? i : best), 0);
  const line = (pts: BNGPolygon): BNGPolygon => {
    if (pts.length < 3) return pts;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    let [at, most] = [0, 0];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = geo.distancePointToSegment(pts[i], a, b);
      if (d > most) [at, most] = [i, d];
    }
    return most <= slack ? [a, b] : [...line(pts.slice(0, at + 1)).slice(0, -1), ...line(pts.slice(at))];
  };
  return [...line(ring.slice(0, far + 1)).slice(0, -1), ...line([...ring.slice(far), ring[0]]).slice(0, -1)];
}

/** "68", "45 to 55". */
export const inFigures = (h: NonNullable<Homes>) => (Array.isArray(h) ? h : [h]).map((v) => v.toLocaleString("en-GB")).join(" to ");
/** "68 homes", "45 to 55 homes". */
export const homesSaid = (h: Homes) => (h === null ? null : `${inFigures(h)} homes`);
/** The council's word for it. A plan that hasn't been adopted hasn't allocated anything yet. */
export const allocated = (plan: Plan) => (plan.draft ? "Draft plan" : "Allocated");
