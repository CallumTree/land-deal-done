// What was found on the land, shown on the land. Each kind moves the way the
// thing itself does: water comes up from the lowest ground, bats follow the
// hedges, ripples go out from a pond, and the view opens out from the way in.
//
// It shows where things are, not what will happen: the water fills the shape
// on the flood map, and nobody has counted any bats.

import { heightAt, type Ground } from "@/engine/ground";
import * as geo from "@/engine/geometry";
import { pathAt, pathLength } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import type { Wildlife } from "@/lib/nature/look";
import { EYE_BACK_M, LOOK_M, VIEW_NEEDED, type EntranceView } from "@/lib/roads/entranceView";
import { middle } from "@/lib/measure";
import { plural } from "@/ui/format";
import { easeInOut, easeOut } from "@/ui/motion";
import { pathOf, shade, type Answer, type Sheet } from "./answerLayer";
import { upTo } from "./drawing/arrival";
import { DARK_MAP, LIGHT_MAP } from "./palette";
import { inkOn, writer } from "./proof";

export type LandShown = "view" | "trees" | "bats" | "newts" | "flooding" | "buildings";
export const isLand = (what: string): what is LandShown => ["view", "trees", "bats", "newts", "flooding", "buildings"].includes(what);

export interface Land {
  site: BNGPolygon;
  view: EntranceView | null;
  wildlife: Wildlife | null;
  /** Each zone on the site: its outlines, each with any holes. */
  flood: { zone: 2 | 3; polygons: BNGPolygon[][] }[];
  /** Of the site, in any flood zone. */
  floodPct: number;
  ground: Ground | null;
  /** The buildings standing on it, and how many are homes. */
  standing: { outlines: BNGPolygon[]; homes: number };
}

export interface LandProof {
  say: string;
  /** What to fit on screen. Null = the site. */
  closeUp: BNGPolygon | null;
  answer: (dark: boolean) => Answer;
}

const SHADE_MS = 240;
/** The map has nearly settled by now. */
const FROM = 320;
const part = (t: number, from: number, ms: number) => Math.min(1, Math.max(0, (t - from) / ms));
const boxOf = (points: BNGPoint[], by: number): BNGPolygon => {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs) - by, Math.min(...ys) - by, Math.max(...xs) + by, Math.max(...ys) + by];
  return [[w, s], [e, s], [e, n], [w, n]];
};

export function landProof(what: LandShown, land: Land): LandProof | null {
  const { site, view, wildlife: w, flood, floodPct, ground, standing } = land;
  switch (what) {
    case "view":
      return view && { say: viewSaid(view), closeUp: boxOf([view.eye, view.left, view.right], 10), answer: (dark) => showView(view, site, dark) };
    case "trees":
      if (!w || w.woods.length === 0) return null;
      return { say: `Trees over ${w.woodPct > 95 ? "nearly all" : `about ${Math.round(w.woodPct)}%`} of the site`, closeUp: null, answer: (dark) => showWoods(w.woods, site, dark) };
    case "bats":
      if (!w || (w.hedges.length === 0 && w.trees.length === 0 && w.roosts.length === 0)) return null;
      return {
        say: `${w.hedges.length + w.trees.length > 0 ? "The hedges and trees bats would follow" : ""}${w.roosts.length > 0 ? `${w.hedges.length + w.trees.length > 0 ? ", and the" : "The"} ${w.roosts.length === 1 ? "old building" : "old buildings"} they could roost in` : ""}`,
        closeUp: null,
        answer: (dark) => showBats(w, site, dark),
      };
    case "newts": {
      const near = w?.ponds[0];
      if (!w || !near) return null;
      return {
        say: near.m < 1 ? (w.ponds.length === 1 ? "The pond on the site" : `${plural(w.ponds.length, "pond")}, the nearest on the site`) : `${plural(w.ponds.length, "pond")}, the nearest ${Math.max(1, Math.round(near.m))} m away`,
        closeUp: near.m < 1 ? null : boxOf([...site, ...near.outline], 12),
        answer: (dark) => showPonds(w, site, dark),
      };
    }
    case "flooding":
      if (flood.length === 0) return null;
      return { say: `${floodPct < 1 ? "Under 1" : Math.round(floodPct)}% of the site is in a flood zone${ground ? ". The lowest ground goes under first" : ""}`, closeUp: null, answer: (dark) => showFlood(flood, ground, site, dark) };
    case "buildings": {
      const n = standing.outlines.length;
      if (n === 0) return null;
      return { say: `${plural(n, "building")} already here${standing.homes > 0 ? `, ${standing.homes === n ? "" : `${standing.homes} of them `}${standing.homes === 1 ? (n === 1 ? "and it’s a home" : "a home") : standing.homes === n ? "all homes" : "homes"}` : ""}`, closeUp: null, answer: (dark) => showBuildings(standing.outlines, site, dark) };
    }
  }
}

const waterOn = (dark: boolean) => (dark ? DARK_MAP : LIGHT_MAP).flood;
const flatFrom = (o: BNGPoint) => ([x, y]: BNGPoint): [number, number] => [x - o[0], o[1] - y];

// ---------------------------------------------------------------- the view

const farOff = (m: number) => (m >= LOOK_M ? `${LOOK_M} m or more` : `${Math.round(m)} m`);
export const viewSaid = ({ leftM, rightM, suitsMph }: EntranceView) =>
  `${farOff(leftM) === farOff(rightM) ? `${farOff(leftM)} each way` : `${farOff(leftM)} to the left, ${farOff(rightM)} to the right`}. ${suitsMph === null ? `Even a ${VIEW_NEEDED[0].mph} mph road needs ${VIEW_NEEDED[0].m} m` : `Enough for traffic at ${suitsMph} mph, if no hedge or wall is in the way`}`;

function showView(v: EntranceView, site: BNGPolygon, dark: boolean): Answer {
  const origin = v.eye;
  const flat = flatFrom(origin);
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const { ink } = inkOn(dark);
  const ways = [
    { to: v.left, m: v.leftM },
    { to: v.right, m: v.rightM },
  ];
  // Straight out is between the two ways you look.
  const out = geo.normalize(ways.reduce<BNGPoint>((s, { to }) => geo.add(s, geo.normalize(geo.sub(to, v.eye))), [0, 0]));
  return {
    origin,
    ms: FROM + 1100,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      shade(sheet, sitePath, dark, 0.5 * part(t, 0, SHADE_MS));
      const k = easeOut(part(t, FROM, 1000));
      drawCar(sheet, out, dark, part(t, 60, 200));
      if (k <= 0) return;
      const ahead = flat(geo.add(v.eye, geo.scale(out, EYE_BACK_M)));
      const ends = ways.map(({ to }) => flat(geo.add(v.eye, geo.scale(geo.sub(to, v.eye), k))));
      // The ground that has to be clear to see over, opening out both ways from straight ahead.
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = ink;
      ctx.beginPath();
      for (const end of ends) {
        ctx.moveTo(0, 0);
        ctx.lineTo(...end);
        ctx.lineTo(...ahead);
        ctx.lineTo(0, 0);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2 * mPerPx;
      ctx.beginPath();
      for (const end of ends) {
        ctx.moveTo(0, 0);
        ctx.lineTo(...end);
      }
      ctx.stroke();
      const write = writer(sheet, inkOn(dark));
      ways.forEach(({ m }, i) => write(ends[i][0] * 0.62, ends[i][1] * 0.62 - 14 * mPerPx, k < 1 ? `${Math.round(m * k)} m` : farOff(m), 13, { must: true }));
    },
  };
}

/** A car waiting to pull out, its driver where the view is measured from. */
function drawCar({ ctx, mPerPx }: Sheet, out: BNGPoint, dark: boolean, how: number) {
  ctx.save();
  ctx.rotate(-Math.atan2(out[1], out[0]));
  ctx.globalAlpha = how;
  ctx.fillStyle = "#eef1f1";
  ctx.strokeStyle = dark ? "#000" : "#20292e";
  ctx.lineWidth = Math.max(0.08, mPerPx);
  ctx.beginPath();
  ctx.roundRect(-2.6, -0.9, 4.4, 1.8, 0.45);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1d262b";
  ctx.beginPath();
  ctx.roundRect(-0.35, -0.72, 0.8, 1.44, 0.2);
  ctx.roundRect(-2, -0.7, 0.55, 1.4, 0.15);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- bats

const HEDGE_MS = 700;
const FLY_MS = 3600;
const GONE_MS = 500;
/** Metres a second on the screen. */
const BAT_SPEED = 26;
const MOST_BATS = 7;

function showBats({ hedges, trees, roosts }: Wildlife, site: BNGPolygon, dark: boolean): Answer {
  const origin = site[0];
  const flat = flatFrom(origin);
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const { ink } = inkOn(dark);
  const treePath = pathOf(trees, origin);
  const roostPath = pathOf(roosts, origin);
  // They fly along the longest hedges, then round the trees. Out of a roof and away, where that's all there is.
  const away = (r: BNGPolygon): BNGPoint[] => {
    const from = middle(r);
    return Array.from({ length: 24 }, (_, i) => geo.add(from, [Math.cos(i / 4) * i * 1.3, Math.sin(i / 4) * i * 1.3]));
  };
  const lines = [...hedges.map((h) => h).sort((a, b) => pathLength(b) - pathLength(a)), ...trees.map((r) => [...r, r[0]]).sort((a, b) => pathLength(b) - pathLength(a)), ...roosts.map(away)].filter((l) => l.length > 1 && pathLength(l) > 8);
  const bats = Array.from({ length: Math.min(MOST_BATS, Math.max(5, lines.length)) }, (_, i) => {
    const line = lines[i % Math.max(1, lines.length)];
    return { line, long: line ? pathLength(line) : 0, start: (i * 0.37) % 1, way: i % 2 === 0 ? 1 : -1, beat: 0.021 + 0.002 * (i % 4), sway: 0.0021 + 0.0004 * (i % 3), at: i };
  }).filter((b) => b.line);
  const end = HEDGE_MS + FLY_MS;
  return {
    origin,
    ms: end,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      shade(sheet, sitePath, dark, 0.62 * part(t, 0, SHADE_MS));
      const k = easeOut(part(t, 80, HEDGE_MS));
      ctx.globalAlpha = 0.2 * k;
      ctx.fillStyle = ink;
      ctx.fill(treePath);
      ctx.globalAlpha = 0.42 * k;
      ctx.fill(roostPath);
      ctx.globalAlpha = 0.55 * k;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2 * mPerPx;
      ctx.stroke(treePath);
      ctx.stroke(roostPath);
      // Each hedge draws along its length, with a soft edge like the leaves have.
      const grown = new Path2D();
      for (const h of hedges) {
        const some = k < 1 ? upTo(h, Math.max(0.1, pathLength(h) * k)) : h;
        some.forEach((p, i) => (i === 0 ? grown.moveTo(...flat(p)) : grown.lineTo(...flat(p))));
      }
      for (const [px, how] of [[11, 0.16], [6, 0.26], [2.2, 1]] as const) {
        ctx.globalAlpha = how;
        ctx.lineWidth = px * mPerPx;
        ctx.stroke(grown);
      }
      const flown = t - HEDGE_MS * 0.6;
      const there = part(t, HEDGE_MS * 0.6, 260) * (1 - part(t, end - GONE_MS, GONE_MS));
      if (there > 0)
        for (const b of bats) {
          // Up and down the line, turning at each end.
          const run = (b.start * b.long + (flown / 1000) * BAT_SPEED) % (2 * b.long);
          const m = run > b.long ? 2 * b.long - run : run;
          const { point, dir } = pathAt(b.line, b.way > 0 ? m : b.long - m);
          const heading = (run > b.long ? -1 : 1) * b.way;
          const off = 3.4 * Math.sin(flown * b.sway + b.at * 1.7) + 1.2 * Math.sin(flown * b.sway * 2.7 + b.at);
          const p = flat([point[0] - dir[1] * off, point[1] + dir[0] * off]);
          drawBat(sheet, p, Math.atan2(-dir[1] * heading, dir[0] * heading) + 0.3 * Math.cos(flown * b.sway + b.at * 1.7), flown * b.beat + b.at, there, dark);
        }
      ctx.globalAlpha = 1;
    },
  };
}

/** Seen from below, wings beating. The same size on screen however far out the map is. */
function drawBat({ ctx, mPerPx }: Sheet, [x, y]: [number, number], turn: number, beat: number, how: number, dark: boolean) {
  const { ink, halo } = inkOn(dark);
  const open = 0.68 + 0.32 * Math.sin(beat * 6);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn + Math.PI / 2);
  ctx.scale(19 * mPerPx, 19 * mPerPx);
  const wing = (side: number) => {
    const w = side * open;
    ctx.moveTo(0, -0.16);
    // Out along the arm to the wrist and the tip, then back in three scallops.
    ctx.quadraticCurveTo(w * 0.22, -0.2, w * 0.42, -0.44);
    ctx.quadraticCurveTo(w * 0.8, -0.4, w, 0.12);
    ctx.quadraticCurveTo(w * 0.84, -0.06, w * 0.7, 0.16);
    ctx.quadraticCurveTo(w * 0.56, -0.02, w * 0.4, 0.2);
    ctx.quadraticCurveTo(w * 0.26, 0.04, 0, 0.26);
  };
  ctx.beginPath();
  wing(1);
  wing(-1);
  // The body, and two ears.
  ctx.moveTo(-0.1, -0.2);
  ctx.lineTo(-0.1, -0.44);
  ctx.lineTo(-0.03, -0.32);
  ctx.lineTo(0.03, -0.32);
  ctx.lineTo(0.1, -0.44);
  ctx.lineTo(0.1, -0.2);
  ctx.quadraticCurveTo(0.13, 0.16, 0, 0.4);
  ctx.quadraticCurveTo(-0.13, 0.16, -0.1, -0.2);
  ctx.globalAlpha = how;
  ctx.strokeStyle = halo;
  ctx.lineWidth = 0.12;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- ponds

const RIPPLE_MS = 1500;
const RIPPLES = [0, 420, 840, 1500, 1920];

function showPonds({ ponds }: Wildlife, site: BNGPolygon, dark: boolean): Answer {
  const origin = site[0];
  const flat = flatFrom(origin);
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const water = waterOn(dark);
  const path = pathOf(ponds.map((p) => p.outline), origin);
  const across = ponds.map((p) => Math.sqrt(geo.area(p.outline) / Math.PI));
  const [near] = ponds;
  return {
    origin,
    ms: FROM + RIPPLES[RIPPLES.length - 1] + RIPPLE_MS,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      shade(sheet, sitePath, dark, 0.45 * part(t, 0, SHADE_MS));
      const how = part(t, 60, 260);
      ctx.fillStyle = ctx.strokeStyle = water;
      ctx.globalAlpha = 0.7 * how;
      ctx.fill(path);
      ctx.globalAlpha = how;
      ctx.lineWidth = 1.8 * mPerPx;
      ctx.stroke(path);
      ctx.lineWidth = 1.5 * mPerPx;
      ponds.forEach((p, i) => {
        const at = flat(middle(p.outline));
        for (const from of RIPPLES) {
          const k = part(t, FROM + from + i * 90, RIPPLE_MS);
          if (k <= 0 || k >= 1) continue;
          ctx.globalAlpha = 0.75 * (1 - k) ** 1.4;
          ctx.beginPath();
          ctx.arc(...at, across[i] + easeOut(k) * Math.max(14, 34 * mPerPx), 0, Math.PI * 2);
          ctx.stroke();
        }
      });
      ctx.globalAlpha = 1;
      const k = easeInOut(part(t, FROM + 200, 900));
      if (k > 0 && near.m >= 1) {
        const [a, b] = [flat(near.to), flat(near.from)];
        const end: [number, number] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        ctx.strokeStyle = inkOn(dark).ink;
        ctx.setLineDash([6 * mPerPx, 5 * mPerPx]);
        ctx.lineWidth = 2 * mPerPx;
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...end);
        ctx.stroke();
        ctx.setLineDash([]);
        writer(sheet, inkOn(dark))((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 14 * mPerPx, `${Math.max(1, Math.round(near.m * k))} m`, 13, { must: true });
      }
    },
  };
}

// ---------------------------------------------------------------- flooding

const RISE_MS = 2200;

function showFlood(zones: Land["flood"], ground: Ground | null, site: BNGPolygon, dark: boolean): Answer {
  const origin = site[0];
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const water = waterOn(dark);
  const shapes = zones.map((z) => ({ path: pathOf(z.polygons.flat(), origin), how: z.zone === 3 ? 1 : 0.55 }));
  // Squares of it, lowest first. The real edge is cut out of them as it's painted.
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const step = Math.max(1.5, Math.sqrt(geo.area(site)) / 80);
  const floods = zones.flatMap((z) => z.polygons.flatMap(([outer]) => (outer ? [outer] : [])));
  const squares: { p: BNGPoint; z: number }[] = [];
  for (let x = x0; x < Math.max(...xs); x += step)
    for (let y = y0; y < Math.max(...ys); y += step) {
      const p: BNGPoint = [x + step / 2, y + step / 2];
      const touches = [p, [x, y], [x + step, y], [x + step, y + step], [x, y + step]] as BNGPoint[];
      if (floods.some((r) => touches.some((q) => geo.pointInPolygon(q, r)))) squares.push({ p, z: ground ? heightAt(ground, p) : y });
    }
  squares.sort((a, b) => a.z - b.z);
  const wet = new Path2D();
  let done = 0;
  return {
    origin,
    ms: FROM + RISE_MS + 200,
    paint: (sheet, t) => {
      const { ctx } = sheet;
      shade(sheet, sitePath, dark, 0.5 * part(t, 0, SHADE_MS));
      const upto = Math.round(easeInOut(part(t, FROM, RISE_MS)) * squares.length);
      const square = (into: Path2D, { p }: { p: BNGPoint }) => into.rect(p[0] - step / 2 - origin[0] - 0.02, origin[1] - p[1] - step / 2 - 0.02, step + 0.04, step + 0.04);
      for (; done < upto; done++) square(wet, squares[done]);
      // The edge of the water, brighter than what's behind it.
      const edge = new Path2D();
      if (upto < squares.length) for (let i = Math.max(0, upto - Math.ceil(squares.length * 0.035)); i < upto; i++) square(edge, squares[i]);
      ctx.save();
      ctx.clip(sitePath);
      ctx.fillStyle = water;
      for (const { path, how } of shapes) {
        ctx.save();
        ctx.clip(path, "evenodd");
        ctx.globalAlpha = 0.72 * how;
        ctx.fill(wet);
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#fff";
        ctx.fill(edge);
        ctx.restore();
      }
      ctx.restore();
    },
  };
}

// ---------------------------------------------------------------- buildings

/** Trees fill in from the middle of the land outwards, and the homes under them go dark. */
function showWoods(woods: BNGPolygon[][], site: BNGPolygon, dark: boolean): Answer {
  const origin = site[0];
  const flat = flatFrom(origin);
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const { ink } = inkOn(dark);
  const paths = woods.map((rings) => pathOf(rings, origin));
  const [x, y] = flat(middle(site));
  const far = Math.max(...site.map((p) => geo.length(geo.sub(p, middle(site)))));
  return {
    origin,
    ms: 1000,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      shade(sheet, sitePath, dark, 0.62 * part(t, 0, SHADE_MS));
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.1, far * 1.05 * easeOut(part(t, 120, 860))), 0, 2 * Math.PI);
      ctx.clip();
      ctx.clip(sitePath);
      ctx.fillStyle = ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5 * mPerPx;
      for (const path of paths) {
        ctx.globalAlpha = 0.34;
        ctx.fill(path, "evenodd");
        ctx.globalAlpha = 0.8;
        ctx.stroke(path);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    },
  };
}

function showBuildings(outlines: BNGPolygon[], site: BNGPolygon, dark: boolean): Answer {
  const origin = site[0];
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const { ink } = inkOn(dark);
  const from = middle(site);
  const each = outlines
    .map((r) => ({ path: pathOf([r], origin), far: geo.length(geo.sub(middle(r), from)) }))
    .sort((a, b) => a.far - b.far);
  const gap = Math.min(110, 900 / each.length);
  return {
    origin,
    ms: 200 + gap * each.length + 260,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      shade(sheet, sitePath, dark, 0.55 * part(t, 0, SHADE_MS));
      ctx.fillStyle = ctx.strokeStyle = ink;
      ctx.lineWidth = 2 * mPerPx;
      each.forEach(({ path }, i) => {
        const k = part(t, 200 + i * gap, 260);
        ctx.globalAlpha = 0.38 * k + 0.4 * k * (1 - k);
        ctx.fill(path);
        ctx.globalAlpha = k;
        ctx.stroke(path);
      });
      ctx.globalAlpha = 1;
    },
  };
}
