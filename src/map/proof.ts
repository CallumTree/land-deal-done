// Where a figure comes from, shown on the drawing itself. Ask about a cost
// and what it pays for lights up, outwards from the entrance. Ask about a
// rule and a tape measure goes across the tightest spot on the site.
//
// Everything here is measured off the finished layout, by the same sums as
// the planning pack, so the two can't disagree.

import * as geo from "@/engine/geometry";
import type { Levels } from "@/engine/levels";
import { pathAt, pathLength, roadOutline } from "@/engine/roadPath";
import * as rules from "@/engine/rules";
import type { BNGPoint, BNGPolygon, LayoutResult, Metrics, PlacedPlot } from "@/engine/types";
import { furthestBack, metres, middle, nearestBacks, nearestToEdge, shortestGarden, type Gap } from "@/lib/measure";
import { gbpShort, plural } from "@/ui/format";
import { easeOut } from "@/ui/motion";
import { light, pathOf, shade, type Answer, type Sheet } from "./answerLayer";
import { frontOf, travelTo, upTo } from "./drawing/arrival";
import { frameOf, furnish } from "./drawing/homes";
import { spacesEach } from "./drawing/siteDrawing";
import { roadShapes } from "./drawing/land";
import { greenShapes } from "./greens";

export type CostShown = "sales" | "building" | "roads";
export type RuleShown = "backs" | "gardens" | "edge" | "road" | "parking" | "green" | "reach";
export type Shown = CostShown | RuleShown;

export interface Proof {
  /** One short line for under the map. */
  say: string;
  /** Shapes that stay lit, each when the sweep gets that many metres from the entrance. */
  lit: { ring: BNGPolygon; at: number }[];
  /** Roads that light up as the sweep runs along them, with their length counting up at the front. */
  runs: { line: BNGPoint[]; widthM: number; at: number }[];
  tags: { at: BNGPoint; text: string; from: number }[];
  /** A tape measure from one side to the other. */
  tapes: { a: BNGPoint; b: BNGPoint; m: number }[];
  lines: { a: BNGPoint; b: BNGPoint }[];
  furthest: number;
  /** Go in for a close look at this. Null = the whole site. */
  closeUp: BNGPolygon | null;
}

/** A rule with the number the layout really has. */
export interface Measured {
  id: RuleShown;
  title: string;
  figure: string;
}

/** The rules that come down to one number, and what it is here. */
export function measured(layout: LayoutResult, site: BNGPolygon): Measured[] {
  if (layout.plots.length === 0 || site.length < 3) return [];
  const backs = nearestBacks(layout);
  const green = layout.greensBng?.[0];
  const like = layout.roads[0];
  return [
    ...(backs ? [{ id: "backs" as const, title: "Between backs", figure: metres(backs.m) }] : []),
    { id: "gardens", title: "Shortest garden", figure: metres(shortestGarden(layout).m) },
    { id: "edge", title: "Home to boundary", figure: metres(nearestToEdge(layout, site).m) },
    { id: "reach", title: "Road to back wall", figure: metres(furthestBack(layout).m) },
    ...(like ? [{ id: "road" as const, title: "Road width", figure: metres(like.widthM) }] : []),
    { id: "parking", title: "Parking spaces", figure: layout.parkingSpacesBng.length.toLocaleString("en-GB") },
    ...(green ? [{ id: "green" as const, title: "Green", figure: `${(Math.round(geo.area(green) / 10) * 10).toLocaleString("en-GB")} m²` }] : []),
  ];
}

export interface ProofInputs {
  layout: LayoutResult;
  site: BNGPolygon;
  entrance: BNGPoint | null;
  metrics: Metrics;
  levels: Levels | null;
}

export function proofOf(what: Shown, { layout, site, entrance, metrics, levels }: ProofInputs): Proof | null {
  if (layout.plots.length === 0) return null;
  const { to, starts, furthest } = travelTo(layout, entrance);
  const none: Proof = { say: "", lit: [], runs: [], tags: [], tapes: [], lines: [], furthest, closeUp: null };
  const homes = layout.plots.map((p) => ({ p, at: to(frontOf(p)) }));
  const whole = homes.flatMap(({ p, at }) => [p.footprintBng, ...(p.garageBng ? [p.garageBng] : [])].map((ring) => ({ ring, at })));
  const plotOf = (id: string) => layout.plots.find((p) => p.id === id)!;
  /** Two homes and the gap between them, close up and lit at once. */
  const spot = (say: string, ids: string[], tapes: Gap[]): Proof => {
    const c = middle(tapes.flatMap((t) => [t.a, t.b]));
    const r = Math.max(22, tapes[0].m * 1.4);
    return { ...none, say, lit: ids.map((id) => ({ ring: plotOf(id).plotBng, at: 0 })), tapes, closeUp: [[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]] };
  };
  const roads = layout.roads.map((r, i) => ({ line: r.centerlineBng, widthM: r.widthM, at: starts[i] ?? 0 })).filter((r) => r.line.length > 1);

  switch (what) {
    case "sales": {
      const each = homes.map(({ p, at }) => ({ at: middle(p.footprintBng), price: metrics.priceEach[p.houseType], from: at }));
      const prices = each.flatMap((e) => (e.price ? [e.price] : [])).sort((a, b) => a - b);
      if (prices.length === 0) return null;
      const [low, high] = [gbpShort(prices[0]), gbpShort(prices[prices.length - 1])];
      return { ...none, say: `${low === high ? low : `${low} to ${high}`} a home${metrics.assumptions.affordablePercent > 0 ? ". Affordable ones go for less" : ""}`, lit: whole, tags: each.flatMap((e) => (e.price ? [{ at: e.at, text: gbpShort(e.price), from: e.from }] : [])) };
    }
    case "building": {
      const build = metrics.costLines.find((l) => l.id === "build");
      if (!build) return null;
      return { ...none, say: `${Math.round(build.quantity).toLocaleString("en-GB")} m² of homes at £${Math.round(build.rate).toLocaleString("en-GB")} a m²`, lit: whole, tags: homes.map(({ p, at }) => ({ at: middle(p.footprintBng), text: `${Math.round(p.giaM2)} m²`, from: at })) };
    }
    case "roads": {
      const long = roads.reduce((s, r) => s + pathLength(r.line), 0);
      const walls = levels?.walls ?? [];
      const rest = `${long > 0 ? "plus " : ""}drives, gardens and drains${levels && levels.wallM2 >= 1 ? `, and ${Math.round(levels.wallM2)} m² of retaining wall` : ""}`;
      return {
        ...none,
        say: long > 0 ? `${Math.round(long)} m of new road, ${rest}` : `${rest[0].toUpperCase()}${rest.slice(1)}`,
        runs: roads,
        lit: [...roadShapes(layout).joins.map((ring) => ({ ring, at: to(middle(ring)) })), ...homes.map(({ p, at }) => ({ ring: drivesOf(p), at }))],
        lines: walls.map(({ a, b }) => ({ a, b })),
      };
    }
    case "backs": {
      const gap = nearestBacks(layout);
      return gap && spot(`The closest two backs are ${metres(gap.m)} apart. Councils usually ask for ${rules.BACK_TO_BACK_M} m`, gap.homes, [gap]);
    }
    case "gardens": {
      const gap = shortestGarden(layout);
      return spot(`The shortest garden is ${metres(gap.m)}. Councils usually ask for ${rules.MIN_GARDEN_DEPTH_M} m`, [gap.home], [gap]);
    }
    case "edge": {
      const gap = nearestToEdge(layout, site);
      return spot(`The closest home is ${metres(gap.m)} inside the red line, room to build and look after the wall`, [gap.home], [gap]);
    }
    case "reach": {
      const gap = furthestBack(layout);
      return spot(`${metres(gap.m)} at most for a fire hose. The limit is ${rules.MAX_FIRE_ACCESS_DISTANCE_M} m`, [gap.home], [gap]);
    }
    case "road": {
      const long = roads.reduce((a, b) => (pathLength(b.line) > pathLength(a.line) ? b : a));
      const { point, dir } = pathAt(long.line, pathLength(long.line) * 0.42);
      const across = (m: number): BNGPoint => [point[0] - dir[1] * m, point[1] + dir[0] * m];
      const half = long.widthM / 2;
      const wide = half + rules.PAVEMENT_WIDTH_M;
      const tape = (a: number, b: number) => ({ a: across(a), b: across(b), m: Math.abs(b - a) });
      const s = spot(`Two-way road with a ${rules.PAVEMENT_WIDTH_M} m pavement each side`, [], [tape(-half, half), tape(-wide, -half), tape(half, wide)]);
      const { tarmac, pavement } = roadShapes(layout, site);
      return { ...s, lit: [...tarmac, ...pavement].map((ring) => ({ ring, at: 0 })) };
    }
    case "parking": {
      const n = layout.parkingSpacesBng.length;
      const each = spacesEach(layout);
      const bays = (p: PlacedPlot): BNGPolygon => {
        const { frame: f, drive } = furnish(p, each);
        return [f.at(drive.from, 0), f.at(drive.to, 0), f.at(drive.to, f.houseFrontM), f.at(drive.from, f.houseFrontM)];
      };
      const garages = layout.plots.filter((p) => p.garageBng).length;
      return { ...none, say: `${plural(n, "space")} for ${plural(homes.length, "home")}, each on its own plot${garages > 0 ? `. ${plural(garages, "garage")} on top` : ""}`, lit: homes.map(({ p, at }) => ({ ring: bays(p), at })) };
    }
    case "green": {
      const green = layout.greensBng?.[0];
      if (!green) return null;
      const m2 = geo.area(green);
      return { ...none, say: `One green, ${Math.max(1, Math.round((m2 / geo.area(site)) * 100))}% of the site. The council sets the real figure`, lit: greenShapes(layout).map((ring) => ({ ring, at: to(middle(ring)) })) };
    }
  }
}

/** The front of a plot, where the drive is. */
function drivesOf(p: PlacedPlot): BNGPolygon {
  const f = frameOf(p);
  return [f.at(0, 0), f.at(f.widthM, 0), f.at(f.widthM, f.houseFrontM), f.at(0, f.houseFrontM)];
}

// ---------------------------------------------------------------- painting

const SHADE_MS = 220;
const SWEEP_MS = 720;
const OPEN_MS = 160;
/** How soft the front of the sweep is, as a share of the whole way. */
const SOFT = 0.08;
/** The tape goes across once the map has nearly settled on it. */
const TAPE_FROM = 380;
const TAPE_MS = 480;
export const PROOF_MS = Math.max(SWEEP_MS + OPEN_MS, TAPE_FROM + TAPE_MS);
const SHADE = { dark: 0.74, light: 0.78 };
const part = (t: number, from: number, ms: number) => Math.min(1, Math.max(0, (t - from) / ms));

export interface Ink {
  ink: string;
  halo: string;
}
export const inkOn = (dark: boolean): Ink => (dark ? { ink: "#ffffff", halo: "#000000" } : { ink: "#13212a", halo: "#ffffff" });

/** Words that stay the same size however far out the map is, and never sit on top of each other. */
export function writer({ ctx, font }: Sheet, { ink, halo }: Ink) {
  const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const at = ctx.getTransform();
  return (x: number, y: number, text: string, px: number, { how = 1, must = false, weight = 650 } = {}) => {
    if (how <= 0) return;
    const p = at.transformPoint({ x, y });
    const size = px * Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, p.x, p.y);
    ctx.font = `${weight} ${size}px ${font}`;
    const w = ctx.measureText(text).width / 2 + size * 0.3;
    const h = size * 0.62;
    const mine = { x0: p.x - w, y0: p.y - h, x1: p.x + w, y1: p.y + h };
    if (must || !taken.some((t) => mine.x0 < t.x1 && mine.x1 > t.x0 && mine.y0 < t.y1 && mine.y1 > t.y0)) {
      taken.push(mine);
      ctx.globalAlpha = how;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = halo;
      ctx.lineWidth = size * 0.34;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = ink;
      ctx.fillText(text, 0, 0);
    }
    ctx.restore();
  };
}

export function showProof(proof: Proof, site: BNGPolygon, dark: boolean): Answer {
  const origin = site[0];
  const ink = inkOn(dark);
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const lit = proof.lit.map((l) => ({ path: pathOf([geo.ensureCCW(l.ring)], origin), at: l.at }));
  const flat = ([x, y]: BNGPoint): [number, number] => [x - origin[0], origin[1] - y];
  return {
    origin,
    ms: PROOF_MS,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      const front = easeOut(part(t, 60, SWEEP_MS)) * (proof.furthest * (1 + SOFT) + 1);
      const when = (at: number) => Math.min(1, Math.max(0, (front - at) / Math.max(1, proof.furthest * SOFT)));
      shade(sheet, sitePath, dark, SHADE[dark ? "dark" : "light"] * part(t, 0, SHADE_MS));
      for (const l of lit) light(sheet, l.path, proof.closeUp ? part(t, 60, OPEN_MS) : when(l.at));
      const write = writer(sheet, ink);
      const laid = proof.runs.map((r) => ({ r, m: Math.min(pathLength(r.line), front - r.at) })).filter((x) => x.m > 0.5);
      for (const { r, m } of laid) {
        const ring = roadOutline(upTo(r.line, m), r.widthM);
        if (ring) light(sheet, pathOf([geo.ensureCCW(ring)], origin));
      }
      for (const { r, m } of laid) {
        const tip = pathAt(r.line, Math.max(0, m - r.widthM)).point;
        write(...flat(tip), `${Math.round(m)} m`, 12);
      }
      ctx.strokeStyle = ink.ink;
      if (proof.lines.length > 0) {
        ctx.globalAlpha = part(t, SWEEP_MS * 0.6, 200);
        ctx.lineWidth = 2.5 * mPerPx;
        ctx.beginPath();
        for (const { a, b } of proof.lines) {
          ctx.moveTo(...flat(a));
          ctx.lineTo(...flat(b));
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      for (const tag of proof.tags) write(...flat(tag.at), tag.text, 11, { how: when(tag.from) });
      const k = easeOut(part(t, TAPE_FROM, TAPE_MS));
      if (k > 0) for (const { a, b, m } of proof.tapes) tape(sheet, flat(a), flat(b), m, k, ink, write);
    },
  };
}

/** A dimension line pulled out from `a` to `b`, the number counting as it goes. */
function tape({ ctx, mPerPx }: Sheet, a: [number, number], b: [number, number], m: number, k: number, { ink, halo }: Ink, write: ReturnType<typeof writer>) {
  const end: [number, number] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
  const tick = 6 * mPerPx;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...end);
  for (const p of [a, end]) {
    ctx.moveTo(p[0] - nx * tick, p[1] - ny * tick);
    ctx.lineTo(p[0] + nx * tick, p[1] + ny * tick);
  }
  for (const [colour, px] of [[halo, 5], [ink, 2]] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = px * mPerPx;
    ctx.stroke();
  }
  // Beside the line, so it's never on top of what's being measured. A short one gets its number further out.
  const out = (long / mPerPx < 60 ? 20 : 14) * mPerPx;
  const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // Up and to the right reads best.
  const way = nx * 1 - ny * 1.2 >= 0 ? 1 : -1;
  const side = Math.abs(nx) > Math.abs(ny) ? 1.7 : 1;
  write(mid[0] + nx * way * out * side, mid[1] + ny * way * out * side, metres(m * k), 14, { must: true, weight: 700 });
}
