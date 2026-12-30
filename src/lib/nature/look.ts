// What the hedges, trees, ponds and old buildings on and round a site mean:
// whether a council's ecologist will want to know about bats and newts.
// It says what's likely to be asked. Only somebody on the land can say
// what lives there.

import * as geo from "@/engine/geometry";
import { pathLength } from "@/engine/roadPath";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { areaRound, type Building } from "@/lib/roads/types";
import { isStandingOn } from "@/lib/siteChecks/what";
import type { Finding } from "@/lib/siteChecks/what";
import type { CheckId, Nation } from "@/lib/siteChecks/types";
import { PONDS_WITHIN_M, type Nature } from "./types";

/** "On, or next to" the site. The outline is drawn by hand, and a hedge has two sides. */
const BESIDE_M = 10;
/**
 * With this much of the land round it under buildings, a site is in the
 * middle of a town. Newts have to get here over grass, scrub or hedges, so
 * only a pond this close counts there (Birmingham's own distance for small
 * schemes), and only with something green round the site. The share is our
 * choice: central Birmingham is 29 to 35% built on, the middle of
 * Haverfordwest 22% and of Milford Haven 6% (300 m squares, 29 Dec 2026).
 */
const TOWN = 0.2;
const TOWN_POND_M = 100;
/** Less than this is a garden shrub. */
const LEAST_HEDGE_M = 15;
const STEP_M = 2;
/**
 * Trees over less of the site than this are its hedges, caught by a red line
 * drawn roughly. Over more than a quarter, they're the main thing about the
 * land. Both are our judgement.
 */
const SOME_TREES_PCT = 5;
const TREES_STOP_PCT = 25;
/** Points across the site to measure that by: right to about 1%. */
const LOOKS = 60;

export interface Pond {
  outline: BNGPolygon;
  /** How far from the site, and between which two points. 0 = on it. */
  m: number;
  from: BNGPoint;
  to: BNGPoint;
}
export interface Wildlife {
  /** The parts on or beside the site. */
  hedges: BNGPoint[][];
  hedgeM: number;
  trees: BNGPolygon[];
  /** Woods on the site, each with its clearings, and how much of the site they cover. */
  woods: BNGPolygon[][];
  woodPct: number;
  /** Nearest first. */
  ponds: Pond[];
  /** On the site, and the kind bats roost in: up before 1919, or a farm building. */
  roosts: BNGPolygon[];
}

const closestOn = (p: BNGPoint, a: BNGPoint, b: BNGPoint): BNGPoint => {
  const ab = geo.sub(b, a);
  const t = Math.min(1, Math.max(0, geo.dot(geo.sub(p, a), ab) / (geo.dot(ab, ab) || 1)));
  return geo.add(a, geo.scale(ab, t));
};
const sidesOf = (ring: BNGPolygon) => ring.map((a, i): [BNGPoint, BNGPoint] => [a, ring[(i + 1) % ring.length]]);
const edgeM = (p: BNGPoint, ring: BNGPolygon) => Math.min(...sidesOf(ring).map(([a, b]) => geo.distancePointToSegment(p, a, b)));
const isBeside = (p: BNGPoint, site: BNGPolygon) => geo.pointInPolygon(p, site) || edgeM(p, site) <= BESIDE_M;

/** The nearest points of two outlines, neither inside the other. */
function gapBetween(site: BNGPolygon, other: BNGPolygon): { m: number; from: BNGPoint; to: BNGPoint } {
  let best = { m: Infinity, from: site[0], to: other[0] };
  const tryFrom = (points: BNGPolygon, ring: BNGPolygon, flip: boolean) => {
    for (const p of points)
      for (const [a, b] of sidesOf(ring)) {
        const q = closestOn(p, a, b);
        const m = geo.length(geo.sub(p, q));
        if (m < best.m) best = flip ? { m, from: q, to: p } : { m, from: p, to: q };
      }
  };
  tryFrom(site, other, false);
  tryFrom(other, site, true);
  return best;
}

/** The stretches of a line that run on or beside the site. */
function besidePartsOf(line: BNGPoint[], site: BNGPolygon): BNGPoint[][] {
  const parts: BNGPoint[][] = [];
  let part: BNGPoint[] = [];
  const end = () => {
    if (part.length > 1) parts.push(part);
    part = [];
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const steps = Math.max(1, Math.ceil(geo.length(geo.sub(b, a)) / STEP_M));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const p = geo.add(a, geo.scale(geo.sub(b, a), k / steps));
      if (isBeside(p, site)) part.push(p);
      else end();
    }
  }
  end();
  return parts;
}

/** How much of a site is under trees, 0 to 100. */
export function treesOver(site: BNGPolygon, woods: BNGPolygon[][]): number {
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const step = Math.max(e - w, n - s) / LOOKS;
  let on = 0;
  let under = 0;
  for (let x = w + step / 2; x < e; x += step)
    for (let y = s + step / 2; y < n; y += step) {
      const p: BNGPoint = [x, y];
      if (!geo.pointInPolygon(p, site)) continue;
      on++;
      if (woods.some(([outline, ...clearings]) => geo.pointInPolygon(p, outline) && !clearings.some((c) => geo.pointInPolygon(p, c)))) under++;
    }
  return on === 0 ? 0 : (100 * under) / on;
}

/** How much of the land round a site is under buildings, out to as far as we have them. */
export function builtShare(site: BNGPolygon, buildings: Building[]): number {
  const [w, s, e, n] = areaRound(site).split(",").map(Number);
  const inBox = (p: BNGPoint) => p[0] > w && p[0] < e && p[1] > s && p[1] < n;
  const round = buildings.filter((b) => !isStandingOn(b, site) && b.outline.every(inBox));
  return round.reduce((sum, b) => sum + geo.area(b.outline), 0) / Math.max(1, (e - w) * (n - s) - geo.area(site));
}

export function wildlifeOn(site: BNGPolygon, nature: Nature, buildings: Building[]): Wildlife {
  const hedges = nature.hedges.flatMap((l) => besidePartsOf(l, site));
  const touches = (ring: BNGPolygon) => ring.length > 2 && (geo.pointInPolygon(site[0], ring) || geo.pointInPolygon(ring[0], site) || gapBetween(site, ring).m <= BESIDE_M);
  const isGreen = nature.hedges.length + nature.trees.length > 0;
  const within = builtShare(site, buildings) <= TOWN ? PONDS_WITHIN_M : isGreen ? TOWN_POND_M : 0;
  const ponds = nature.ponds
    .filter((r) => r.length > 2)
    .map((outline): Pond => (outline.some((p) => geo.pointInPolygon(p, site)) || geo.pointInPolygon(site[0], outline) ? { outline, m: 0, from: outline[0], to: outline[0] } : { outline, ...gapBetween(site, outline) }))
    .filter((p) => p.m <= within)
    .sort((a, b) => a.m - b.m);
  return {
    hedges,
    hedgeM: hedges.reduce((sum, l) => sum + pathLength(l), 0),
    trees: nature.trees.filter(touches),
    woods: nature.woods.filter(([outline]) => touches(outline)),
    woodPct: treesOver(site, nature.woods),
    ponds,
    roosts: buildings.filter((b) => (b.old || b.farm) && isStandingOn(b, site)).map((b) => b.outline),
  };
}

const ADVICE = { name: "Natural England’s advice to councils, read against Ordnance Survey’s map", url: "https://www.gov.uk/guidance/protected-species-how-to-review-planning-applications" };
/** Wales: Planning Policy Wales 12 (February 2024), 6.4.42. England: National Planning Policy Framework, August 2026, N2. Read 30 Dec 2026. */
const OS_MAP = ", read against Ordnance Survey’s map";
const WOODS: Record<Nation, Finding["source"]> = {
  W: { name: `Planning Policy Wales, 6.4.42${OS_MAP}`, url: "https://www.gov.wales/planning-policy-wales" },
  E: { name: `National Planning Policy Framework, N2${OS_MAP}`, url: "https://www.gov.uk/guidance/national-planning-policy-framework-chapter-19-conserving-and-enhancing-the-natural-environment-n1-6" },
  S: { name: "Ordnance Survey’s map", url: "https://www.ordnancesurvey.co.uk" },
};
const tens = (m: number) => (Math.round(m / 10) * 10).toLocaleString("en-GB");
const listed = (parts: string[]) => (parts.length < 2 ? parts.join() : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** What it's likely to mean, in the same words as everything else found on the land. */
export function wildlifeFindings(w: Wildlife, nation: Nation): { found: Finding[]; clear: CheckId[] } {
  const found: Finding[] = [];
  const clear: CheckId[] = [];
  if (w.woodPct >= SOME_TREES_PCT)
    found.push({
      id: "trees",
      title: "Trees",
      couldStop: w.woodPct >= TREES_STOP_PCT,
      means: `There are trees over ${w.woodPct > 95 ? "nearly all" : `about ${Math.round(w.woodPct / 5) * 5}%`} of the site. The design doesn’t keep off them by itself yet, so the homes and the land value are what you’d get with them gone. ${
        nation === "W" ? "Wales only lets trees go for a clear public benefit, and wants at least three planted for every one lost." : "The council will want them kept wherever possible, and the wildlife made up for where they aren’t."
      }`,
      needs: "A tree survey: which have to stay, and how far to keep from their roots.",
      source: WOODS[nation],
    });
  else clear.push("trees");
  const hedge = w.hedgeM >= LEAST_HEDGE_M;
  const old = w.roosts.length;
  const seen = [
    ...(hedge ? [`about ${tens(w.hedgeM)} m of hedge`] : []),
    ...(w.trees.length > 0 ? ["trees"] : []),
    ...(old > 0 ? [old === 1 ? "an old or farm building" : `${old} old or farm buildings`] : []),
  ];
  // Any building has to be checked for bats before it comes down: that's said with the buildings.
  if (seen.length > 0) {
    const said = listed(seen);
    found.push({
      id: "bats",
      title: "Bats",
      couldStop: false,
      means: `${said[0].toUpperCase()}${said.slice(1)} on or beside the site. Bats feed along hedges and trees and roost in old roofs, so the council will want to know before it decides.`,
      needs: "An ecologist’s visit, which can be any time of year. If that finds signs, surveys at dusk from May to September: miss them and you wait for the next summer.",
      source: ADVICE,
    });
  } else clear.push("bats");
  const [nearest] = w.ponds;
  if (nearest) {
    found.push({
      id: "newts",
      title: "Newts",
      couldStop: false,
      means: `${w.ponds.length === 1 ? "There’s a pond" : `There are ${w.ponds.length} ponds`} within ${PONDS_WITHIN_M} m${nearest.m < 1 ? `, ${w.ponds.length === 1 ? "and it’s" : "one of them"} on the site` : `, the nearest about ${tens(Math.max(10, nearest.m))} m away`}. Great crested newts live on land near ponds, but not in every part of ${nation === "W" ? "Wales" : "the country"}.`,
      needs: "Ask the council’s ecologist if they’re known round here. If so, a survey in spring.",
      source: ADVICE,
    });
  } else clear.push("newts");
  return { found, clear };
}
