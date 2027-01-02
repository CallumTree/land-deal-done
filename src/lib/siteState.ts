// A site as saved in the browser and carried in a share link.
//
// - Auto-save: one slot in localStorage, restored silently on load.
// - Share link: the same state packed into the URL hash, so it never
//   reaches a server log. A link always wins over the auto-save.
//
// Packed as a plain number array. Coordinates are National Grid metres to
// 0.1m, stored as whole numbers and each as the difference from the point
// before, which keeps links short.

import type { BNGPoint, BNGPolygon, OtherRates, Restriction, RestrictionBars, SideRoad } from "@/engine/types";
import { SECOND_ENTRANCE } from "@/engine/roadPath";
import { MAX_SIDE_ROADS } from "@/lib/handRoads";
import { PIPE_KINDS, type Pipe } from "@/lib/pipes";
import { SIZE_TIERS, type SizeTier } from "@/engine/sizeTiers";
import type { MarketBand } from "@/rules/jurisdictions/types";
import { FLOOD_ZONE_IDS, type FloodOverrides } from "@/lib/siteLayers/floodPolicy";

/** "nearby": what has been built locally. "council": the council's evidence. "picked": sizeMix and bungalows. */
export type MixMode = "nearby" | "council" | "picked";

export interface SiteState {
  boundary: BNGPolygon;
  entrance: BNGPoint | null;
  mixMode: MixMode;
  /** Weights, used when mixMode is "picked". */
  sizeMix: Partial<Record<SizeTier, number>>;
  /** Bungalow weight beside sizeMix. */
  bungalows: number;
  garages: boolean;
  /** Homes may face the road outside: null = wherever a real one runs along the red line, true = the user says one runs along the whole side the entrance is on, false = never. Added in v9, null in v11. */
  faceRoad: boolean | null;
  /** The user's own money assumptions; null = ours. */
  money: Money;
  /** Drawn keep-clear zones. Always hard and "choice", so only the shape and what it bars are packed. */
  restrictions: Restriction[];
  /** Sewers and mains drawn across the site. Added in v12. */
  pipes: Pipe[];
  /**
   * Site Layers "No homes here" switches the user has CHANGED from their
   * default (see floodPolicy.ts) — a zone absent here follows its
   * default. Stored as overrides, not the resolved on/off list, so the
   * link carries the sender's choices, not a snapshot of which zones
   * happened to be on their site at the time. Added in v5.
   */
  floodOverrides: FloodOverrides;
  /** Far end of a road the user dragged into place (EngineInputs.roadEnd); null = the engine chooses. Added in v6. */
  roadEnd: BNGPoint | null;
  /** Point the middle of that road bends through; null = straight. Added in v7. */
  roadBend: BNGPoint | null;
  /** Side roads the user added. Added in v7, and what they run into in v15. */
  sideRoads: SideRoad[];
  /** Where the road from a second way in starts, when one of those roads has one. Added in v15. */
  secondEntrance: BNGPoint | null;
  /**
   * How many homes to aim for. null = what the council set this land aside for, where its plan says. "off" = whatever
   * is worth most, or whatever fits. A number comes with roads that were designed for it, with how many more would fit on
   * them (EngineInputs.aim). Added in v16: before that nothing aimed for a number, so every older link is "off".
   */
  aim: { homes: number; spare: number } | "off" | null;
}

/** null = our own figure. The other rates were added in v13, and the levy in v14. */
export interface Money extends Record<keyof OtherRates, number | null> {
  salesPerSqm: number | null;
  buildPerSqm: number | null;
  affordablePercent: number | null;
  profitPercent: number | null;
  /** £ for each metre of new road. Added in v9. */
  roadPerM: number | null;
  /** The council's price area, if the user chose one; null = the one the site is in. Could not be null before v10. */
  band: MarketBand | null;
  /** £ a home for anything the app can't price: credits, a pump, a survey. This and the ground rates were added in v12. */
  extraPerHome: number | null;
  /** £ for each m² of retaining wall you'd see. */
  wallPerSqm: number | null;
  /** £ to dig and place a m³ of earth on the site. */
  earthPerM3: number | null;
  /** £ to take a m³ of it away. */
  awayPerM3: number | null;
}
export const DEFAULT_MONEY: Money = {
  salesPerSqm: null,
  buildPerSqm: null,
  affordablePercent: null,
  profitPercent: null,
  roadPerM: null,
  band: null,
  extraPerHome: null,
  wallPerSqm: null,
  earthPerM3: null,
  awayPerM3: null,
  plotWorksPerHome: null,
  drainagePerHome: null,
  s106PerHome: null,
  designFeesPercent: null,
  contingencyPercent: null,
  marketingPercent: null,
  legalPerHome: null,
  financePercent: null,
  landFeesPercent: null,
  cilPerSqm: null,
};
/** The money figures added in v12, in the order they're packed. */
const V12_MONEY = ["extraPerHome", "wallPerSqm", "earthPerM3", "awayPerM3"] as const;
/** And in v13. Packed by position: append only. */
export const OTHER_RATES = ["plotWorksPerHome", "drainagePerHome", "s106PerHome", "designFeesPercent", "contingencyPercent", "marketingPercent", "legalPerHome", "financePercent", "landFeesPercent"] as const satisfies readonly (keyof OtherRates)[];
/** And in v14. */
export const LATER_RATES = ["cilPerSqm"] as const satisfies readonly (keyof OtherRates)[];

const LOCAL_STORAGE_KEY = "plotline.siteState.v1";
const COORD_SCALE = 10; // 0.1m precision

function round10(n: number): number {
  return Math.round(n * COORD_SCALE);
}

/**
 * Snaps a point to the 0.1m grid the share link stores. Applied to every
 * point the moment the user places or drags it (see workspace/useSite.ts), so the
 * sender's own in-memory site is EXACTLY what a recipient decodes — not
 * a value up to 5cm away, which could tip an engine threshold and give
 * the recipient a different home count.
 */
export function quantizePoint(p: BNGPoint): BNGPoint {
  return [round10(p[0]) / COORD_SCALE, round10(p[1]) / COORD_SCALE];
}

/** Packed by position: append only. */
const MIX_MODES: readonly MixMode[] = ["picked", "council", "nearby"];

/**
 * Packs SiteState into a flat number array:
 *   [hasEntrance, mixModeFlag, bungalowFlag, small, medium, large, xl,
 *    boundaryPointCount,
 *    originE, originN, dE1, dN1, dE2, dN2, ...,
 *    (if hasEntrance) entranceDE, entranceDN]
 * Boundary points are delta-encoded against the PREVIOUS boundary point
 * (first point is absolute). The entrance is delta-encoded against the
 * first boundary point — always present whenever an entrance is, and as
 * good a nearby reference as any other.
 */
function packSiteState(state: SiteState): number[] {
  const out: number[] = [
    state.entrance ? 1 : 0,
    MIX_MODES.indexOf(state.mixMode),
    0, // was a bungalow switch, up to v7
    ...SIZE_TIERS.map((t) => state.sizeMix[t] ?? 0),
    state.boundary.length,
  ];

  let prevE = 0;
  let prevN = 0;
  state.boundary.forEach(([e, n], i) => {
    const re = round10(e);
    const rn = round10(n);
    out.push(i === 0 ? re : re - prevE, i === 0 ? rn : rn - prevN);
    prevE = re;
    prevN = rn;
  });

  if (state.entrance && state.boundary.length > 0) {
    const [originE, originN] = state.boundary[0];
    out.push(round10(state.entrance[0]) - round10(originE), round10(state.entrance[1]) - round10(originN));
  }

  // v3: restriction zones, appended after everything above —
  // [zoneCount, (per zone) pointCount, barsFlag, originE, originN, dE1,
  // dN1, ...]. Each zone is delta-encoded against ITS OWN first point,
  // not the site boundary's, so a zone stays self-contained regardless
  // of where the boundary happens to sit. barsFlag (v4+, see
  // HASH_FORMAT_VERSION's own history note): 1 = "everything" ("Nothing
  // here"), 0 = "buildings" ("No homes here"). Only the polygon + bars
  // are persisted — see SiteState.restrictions' own doc comment for why
  // label/hardness/reason don't need a field here too.
  out.push(state.restrictions.length);
  for (const r of state.restrictions) {
    out.push(r.polygon.length, r.bars === "everything" ? 1 : 0);
    let pe = 0;
    let pn = 0;
    r.polygon.forEach(([e, n], i) => {
      const re = round10(e);
      const rn = round10(n);
      out.push(i === 0 ? re : re - pe, i === 0 ? rn : rn - pn);
      pe = re;
      pn = rn;
    });
  }

  // v5: flood-zone overrides, appended after the zones —
  // [overrideCount, (per override) zoneCode, noHomesFlag]. zoneCode is
  // the zone's index in FLOOD_ZONE_IDS (a fixed, append-only list).
  const overrides = FLOOD_ZONE_IDS.flatMap((id, code) => {
    const v = state.floodOverrides[id];
    return v === undefined ? [] : [[code, v ? 1 : 0]];
  });
  out.push(overrides.length);
  for (const [code, flag] of overrides) out.push(code, flag);

  // v6: hand-placed road, appended last — [hasRoad, (if so) endDE,
  // endDN], relative to the first boundary point like the entrance.
  if (state.roadEnd && state.entrance && state.boundary.length > 0) {
    const [originE, originN] = state.boundary[0];
    const offset = (p: BNGPoint) => [round10(p[0]) - round10(originE), round10(p[1]) - round10(originN)];
    out.push(1, ...offset(state.roadEnd));
    // v7: its bend, then side roads — [hasBend, (if so) dE, dN,
    // sideRoadCount, (per side road) from, at x 1000, endDE, endDN,
    // hasBend, (if so) dE, dN]. All relative to the first boundary point.
    const bend = (p: BNGPoint | null | undefined) => (p ? [1, ...offset(p)] : [0]);
    out.push(...bend(state.roadBend), state.sideRoads.length);
    for (const r of state.sideRoads) out.push(r.from, Math.round(r.at * 1000), ...offset(r.end), ...bend(r.bend));
  } else {
    out.push(0);
  }

  // v8: bungalow weight, garages, then the money assumptions, each as
  // [given, value], and the price band.
  const { salesPerSqm, buildPerSqm, affordablePercent, profitPercent, band } = state.money;
  out.push(state.bungalows, state.garages ? 1 : 0);
  for (const v of [salesPerSqm, buildPerSqm, affordablePercent, profitPercent]) out.push(...(v === null ? [0] : [1, v]));
  out.push(band ?? 0); // 0 since v10

  // v9: what a metre of new road costs, and whether homes may face the road outside.
  out.push(...(state.money.roadPerM === null ? [0] : [1, state.money.roadPerM]), state.faceRoad === null ? 2 : state.faceRoad ? 1 : 0);

  // v12: pipes, each as [kind, pointCount, then its points like a zone's],
  // and four more money figures, each as [given, value].
  out.push(state.pipes.length);
  for (const { kind, line } of state.pipes) {
    out.push(PIPE_KINDS.indexOf(kind), line.length);
    line.forEach((p, i) => out.push(...[0, 1].map((k) => round10(p[k]) - (i === 0 ? 0 : round10(line[i - 1][k])))));
  }
  // v13: the rest of the rates, packed the same way.
  // v14: the levy, after them.
  for (const k of [...V12_MONEY, ...OTHER_RATES, ...LATER_RATES]) out.push(...(state.money[k] === null ? [0] : [1, state.money[k]]));

  // v15: where the second way in is, as [given, dE, dN], and the side roads
  // that run into another, each as [which side road, the road it joins, how
  // far along that x 1000].
  const second = state.roadEnd && state.boundary.length > 0 ? state.secondEntrance : null;
  out.push(...(second ? [1, ...[0, 1].map((k) => round10(second[k]) - round10(state.boundary[0][k]))] : [0]));
  const joined = state.roadEnd ? state.sideRoads.flatMap((r, i) => (r.joins ? [[i, r.joins.road, Math.round(r.joins.at * 1000)]] : [])) : [];
  out.push(joined.length, ...joined.flat());

  // v16: how many homes it aims for, as [0 the council's, 1 no number, 2 this many], then for 2 the number and how many more would fit.
  out.push(...(state.aim === null ? [0] : state.aim === "off" ? [1] : [2, state.aim.homes, state.aim.spare]));

  return out;
}

/**
 * `formatVersion` gates how much of the trailing zones section (see
 * packSiteState above) is even attempted: < 3 skips it entirely
 * (including legacy unversioned links), regardless of what numbers
 * happen to be left over, so an old link's leftover bytes (there
 * normally are none) can never be misread as a zones section. < 4 reads
 * the zones but NOT each one's barsFlag (that sub-field didn't exist
 * yet) — those zones default to bars: "everything", exactly what they
 * always meant back when every drawn zone was unconditionally fully
 * blocking (see Restriction.bars' own doc comment: omitted = enforced
 * as "everything"). The localStorage path always passes the CURRENT
 * HASH_FORMAT_VERSION: it always WRITES the full current section going
 * forward, and an old save with nothing left to read decodes to zero
 * zones via the same `zoneCount === undefined` check below.
 */
function unpackSiteState(nums: number[], formatVersion: number): SiteState | null {
  if (nums.length < 8) return null;
  const [hasEntrance, mixModeFlag, bungalowFlag, small, medium, large, xl, pointCount, ...rest] = nums;
  if (pointCount < 0 || pointCount > 200) return null; // sanity bound — a real boundary never has this many points

  const boundary: BNGPolygon = [];
  let cursor = 0;
  let e = 0;
  let n = 0;
  for (let i = 0; i < pointCount; i++) {
    const de = rest[cursor++];
    const dn = rest[cursor++];
    if (de === undefined || dn === undefined) return null;
    e = i === 0 ? de : e + de;
    n = i === 0 ? dn : n + dn;
    boundary.push([e / COORD_SCALE, n / COORD_SCALE]);
  }

  let entrance: BNGPoint | null = null;
  if (hasEntrance) {
    const dE = rest[cursor++];
    const dN = rest[cursor++];
    if (dE === undefined || dN === undefined || boundary.length === 0) return null;
    entrance = [boundary[0][0] + dE / COORD_SCALE, boundary[0][1] + dN / COORD_SCALE];
  }

  const sizeMix: Partial<Record<SizeTier, number>> = { Small: small, Medium: medium, Large: large, XL: xl };

  const restrictions: Restriction[] = [];
  if (formatVersion >= 3) {
    const zoneCount = rest[cursor++];
    // undefined = nothing left to read, i.e. an old (pre-v3) payload
    // that still reached here somehow (today, only via the tolerant
    // localStorage path) — zero zones, not a decode failure.
    if (zoneCount !== undefined) {
      if (zoneCount < 0 || zoneCount > 50) return null; // sanity bound
      for (let z = 0; z < zoneCount; z++) {
        const ptCount = rest[cursor++];
        if (ptCount === undefined || ptCount < 3 || ptCount > 200) return null;
        // v4+ only: a barsFlag sits right after pointCount, before the
        // coordinate deltas. A v3 zone has no such field — its own
        // enforcement was always full ("everything"), so that's the
        // default here too, not the UI's current "buildings" default.
        let bars: RestrictionBars = "everything";
        if (formatVersion >= 4) {
          const barsFlag = rest[cursor++];
          if (barsFlag === undefined) return null;
          bars = barsFlag === 1 ? "everything" : "buildings";
        }
        const polygon: BNGPolygon = [];
        let ze = 0;
        let zn = 0;
        for (let i = 0; i < ptCount; i++) {
          const de = rest[cursor++];
          const dn = rest[cursor++];
          if (de === undefined || dn === undefined) return null;
          ze = i === 0 ? de : ze + de;
          zn = i === 0 ? dn : zn + dn;
          polygon.push([ze / COORD_SCALE, zn / COORD_SCALE]);
        }
        const label = bars === "buildings" ? "No homes here" : "Nothing here";
        restrictions.push({ polygon, label, hardness: "hard", reason: "choice", bars });
      }
    }
  }

  const floodOverrides: FloodOverrides = {};
  if (formatVersion >= 5) {
    const overrideCount = rest[cursor++];
    // undefined = nothing left to read: an older auto-save read on the
    // tolerant localStorage path — no overrides, not a decode failure.
    if (overrideCount !== undefined) {
      if (overrideCount < 0 || overrideCount > FLOOD_ZONE_IDS.length) return null;
      for (let i = 0; i < overrideCount; i++) {
        const code = rest[cursor++];
        const flag = rest[cursor++];
        const id = FLOOD_ZONE_IDS[code];
        if (id === undefined || (flag !== 0 && flag !== 1)) return null;
        floodOverrides[id] = flag === 1;
      }
    }
  }

  let roadEnd: BNGPoint | null = null;
  let roadBend: BNGPoint | null = null;
  const sideRoads: SideRoad[] = [];
  // Missing flag = an older auto-save on the tolerant localStorage path.
  if (formatVersion >= 6 && rest[cursor++] === 1) {
    const dE = rest[cursor++];
    const dN = rest[cursor++];
    if (dE === undefined || dN === undefined || !entrance) return null;
    const from = (e: number, n: number): BNGPoint => [(round10(boundary[0][0]) + e) / COORD_SCALE, (round10(boundary[0][1]) + n) / COORD_SCALE];
    roadEnd = from(dE, dN);

    if (formatVersion >= 7) {
      const next = () => rest[cursor++];
      /** A point, null for "no bend", or undefined if the numbers run out. */
      const readBend = (): BNGPoint | null | undefined => {
        const flag = next();
        if (flag === 0) return null;
        const [e, n] = [next(), next()];
        return flag !== 1 || e === undefined || n === undefined ? undefined : from(e, n);
      };
      // Nothing left = a v6-era auto-save: a straight road, no side roads.
      if (rest[cursor] !== undefined) {
        const bend = readBend();
        const count = next();
        if (bend === undefined || count === undefined || count < 0 || count > MAX_SIDE_ROADS) return null;
        roadBend = bend;
        for (let i = 0; i < count; i++) {
          const [parent, at, e, n] = [next(), next(), next(), next()];
          const sideBend = readBend();
          if (n === undefined || sideBend === undefined) return null;
          if (!Number.isInteger(parent) || parent < (formatVersion >= 15 ? SECOND_ENTRANCE : 0) || parent > i || at < 0 || at > 1000) return null;
          sideRoads.push({ from: parent, at: at / 1000, end: from(e, n), ...(sideBend && { bend: sideBend }) });
        }
      }
    }
  }

  const mixMode = MIX_MODES[mixModeFlag];
  if (!mixMode) return null;
  // Before v8 a switch turned a quarter of the 3-beds into bungalows.
  let bungalows = bungalowFlag ? medium / 4 : 0;
  if (bungalowFlag) sizeMix.Medium = medium * 0.75;
  let garages = false;
  let money = DEFAULT_MONEY;
  // An older link with its roads set keeps the homes it was sent with. Before
  // v9 none could face the road outside once there was a new one.
  let faceRoad: boolean | null = roadEnd === null ? null : false;
  // Nothing left = an older auto-save.
  if (formatVersion >= 8 && rest[cursor] !== undefined) {
    const next = () => rest[cursor++];
    bungalows = next();
    garages = next() === 1;
    const given = [0, 1, 2, 3].map(() => (next() === 1 ? next() : null));
    const band = next();
    if (!(formatVersion >= 10 ? [0, 1, 2, 3, 4] : [1, 2, 3, 4]).includes(band) || given.some((v) => v === undefined || (v !== null && v < 0))) return null;
    const [salesPerSqm, buildPerSqm, affordablePercent, profitPercent] = given;
    // Missing = an older link or auto-save: our own figure.
    const roadPerM = formatVersion >= 9 && next() === 1 ? next() : null;
    if (roadPerM === undefined || (roadPerM !== null && !(roadPerM >= 0))) return null;
    if (formatVersion >= 9 && rest[cursor] !== undefined) {
      const flag = next();
      // Before v11, 1 only said homes were allowed to, and a road was taken for granted.
      faceRoad = flag === 0 ? false : flag === 1 && formatVersion >= 11 ? true : null;
    }
    money = { ...DEFAULT_MONEY, salesPerSqm, buildPerSqm, affordablePercent, profitPercent, roadPerM, band: band === 0 ? null : (band as MarketBand) };
  }

  const pipes: Pipe[] = [];
  // Nothing left = an older auto-save.
  if (formatVersion >= 12 && rest[cursor] !== undefined) {
    const next = () => rest[cursor++];
    const count = next();
    if (!(count >= 0 && count <= 30)) return null;
    for (let i = 0; i < count; i++) {
      const [kind, points] = [PIPE_KINDS[next()], next()];
      if (!kind || !(points >= 2 && points <= 100)) return null;
      let [e, n] = [0, 0];
      const line = Array.from({ length: points }, (): BNGPoint => [(e += next()) / COORD_SCALE, (n += next()) / COORD_SCALE]);
      if (!Number.isFinite(n)) return null;
      pipes.push({ kind, line });
    }
    // Nothing left = an older auto-save: our own figure.
    for (const k of [...V12_MONEY, ...(formatVersion >= 13 ? OTHER_RATES : []), ...(formatVersion >= 14 ? LATER_RATES : [])]) {
      const value = next() === 1 ? next() : null;
      if (value === undefined || (value !== null && value < 0)) return null;
      money = { ...money, [k]: value };
    }
  }

  let secondEntrance: BNGPoint | null = null;
  // Nothing left = an older auto-save.
  if (formatVersion >= 15 && rest[cursor] !== undefined) {
    const next = () => rest[cursor++];
    if (next() === 1) {
      secondEntrance = [(round10(boundary[0][0]) + next()) / COORD_SCALE, (round10(boundary[0][1]) + next()) / COORD_SCALE];
      if (!Number.isFinite(secondEntrance[0] + secondEntrance[1])) return null;
    }
    const count = next();
    if (!(count >= 0 && count <= sideRoads.length)) return null;
    for (let k = 0; k < count; k++) {
      const [i, road, at] = [next(), next(), next()];
      if (!sideRoads[i] || !Number.isInteger(road) || road < 0 || road > sideRoads.length || road === i + 1 || !(at >= 0 && at <= 1000)) return null;
      sideRoads[i] = { ...sideRoads[i], joins: { road, at: at / 1000 } };
    }
  }
  if (!secondEntrance && sideRoads.some((r) => r.from === SECOND_ENTRANCE)) return null;

  let aim: SiteState["aim"] = "off";
  // Nothing left = an older auto-save.
  if (formatVersion >= 16 && rest[cursor] !== undefined) {
    const kind = rest[cursor++];
    if (kind === 0) aim = null;
    else if (kind === 2) {
      aim = { homes: rest[cursor++], spare: rest[cursor++] };
      if (!(aim.homes >= 1) || !(aim.spare >= 0)) return null;
    } else if (kind !== 1) return null;
  }

  return {
    boundary,
    entrance,
    mixMode,
    sizeMix,
    bungalows,
    garages,
    faceRoad,
    money,
    restrictions,
    pipes,
    floodOverrides,
    roadEnd,
    roadBend,
    sideRoads,
    secondEntrance,
    aim,
  };
}

function base64UrlEncode(s: string): string {
  const b64 = typeof window === "undefined" ? Buffer.from(s, "utf8").toString("base64") : btoa(s);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(s: string): string {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(s.length + ((4 - (s.length % 4)) % 4), "=");
  return typeof window === "undefined" ? Buffer.from(padded, "base64").toString("utf8") : atob(padded);
}

// Share-link format version marker. Old links (encoded before this marker
// existed) are a plain number array starting with hasEntrance (always 0 or
// 1) — VERSION_SENTINEL (-1) can never appear there, so prepending
// [VERSION_SENTINEL, HASH_FORMAT_VERSION] to every NEW encoding gives new
// links a tag old links don't have, without touching old links' own
// layout or breaking their decode path at all. Bump HASH_FORMAT_VERSION
// whenever a future change actually alters the payload layout below it.
// History: 1 = no marker at all (pre-marker links). 2 = marker added, no
// payload change. 3 = restriction zones appended to the payload's tail
// (see packSiteState/unpackSiteState) — versions 1 and 2 never read that
// tail, so a zone-less link at either version still decodes correctly
// with zero zones. 4 = each zone gets its own barsFlag (Restriction.bars
// — "No homes here" vs "Nothing here"), inserted right after that
// zone's point count — a version-3 link has no such field, so its zones
// decode with bars: "everything", matching what they always enforced
// back when every drawn zone was unconditionally fully blocking.
// 5 = Site Layers flood-zone "No homes here" overrides appended after
// the zones (see packSiteState) — a v1-4 link decodes with no overrides,
// i.e. every flood zone on its default.
// 6 = a hand-placed road's far end appended last — a v1-5 link decodes
// with none, i.e. the engine chooses the road, as it always did.
// 8 = bungalow weight, garages and money assumptions appended last.
// 7 = that road's bend and any side roads appended last — a v6 link
// decodes to the same one straight road.
// 9 = what a metre of new road costs, and whether homes may face the road
// outside, appended last.
// 10 = the price area can be 0: the one the site is in. Before that it was
// always a number, so an older link keeps the area it was sent with.
// 11 = homes facing the road outside can be left to where real roads are.
// 12 = pipes, and what walls, earth and anything else cost, appended last.
// 13 = every other rate in the appraisal, appended last.
// 14 = the Community Infrastructure Levy, appended last.
// 15 = a second way in, and roads that join others at their far end, appended last.
// 16 = the number of homes it aims for, appended last. Every older link has none.
const VERSION_SENTINEL = -1;
export const HASH_FORMAT_VERSION = 16;

/** Encodes state into a URL hash fragment value (no leading "#"). Never throws — a malformed/empty state just encodes to a tiny, harmless string. */
export function encodeSiteStateToHash(state: SiteState): string {
  return base64UrlEncode(JSON.stringify([VERSION_SENTINEL, HASH_FORMAT_VERSION, ...packSiteState(state)]));
}

/**
 * Decodes a URL hash fragment value back into SiteState. Returns null on
 * ANYTHING malformed (bad base64, invalid JSON, wrong shape, corrupted
 * numbers) — callers fall back to localStorage or a blank site, exactly
 * as if no hash were present. Never throws.
 *
 * Backward-compatible with links encoded before HASH_FORMAT_VERSION
 * existed: those decode as version 1, payload = the whole array. A
 * version-tagged link's own payload is everything after the
 * [VERSION_SENTINEL, version] prefix. unpackSiteState itself gates how
 * much of the zones tail a given version actually has (see its own doc
 * comment) — a version 1 or 2 link always decodes to zero zones, and a
 * version 3 link's zones decode with bars: "everything".
 */
export function decodeHashToSiteState(hash: string): SiteState | null {
  if (!hash) return null;
  try {
    const parsed: unknown = JSON.parse(base64UrlDecode(hash));
    if (!Array.isArray(parsed) || !parsed.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    const isVersioned = parsed[0] === VERSION_SENTINEL;
    const version = isVersioned ? parsed[1] : 1;
    const payload = isVersioned ? parsed.slice(2) : parsed;
    return unpackSiteState(payload, version);
  } catch {
    return null;
  }
}

/** Reads the current page's location.hash (minus "#") and decodes it, or null if absent/invalid. SSR-safe: returns null server-side. */
export function readHashSiteState(): SiteState | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash.replace(/^#/, "");
  return decodeHashToSiteState(hash);
}

/** The one auto-save slot. SSR-safe: a no-op server-side, like every reader here. */
export function readStoredSiteState(): SiteState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? decodeStoredSiteState(raw) : null;
  } catch {
    return null;
  }
}

/** The auto-save slot's own format: the unversioned packed array, read at the CURRENT version (tolerant of an older, shorter save — see unpackSiteState). Pure, so it's testable outside a browser. */
export function encodeStoredSiteState(state: SiteState): string {
  return JSON.stringify(packSiteState(state));
}

export function decodeStoredSiteState(raw: string): SiteState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    return unpackSiteState(parsed, HASH_FORMAT_VERSION);
  } catch {
    return null;
  }
}

export function storeSiteState(state: SiteState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, encodeStoredSiteState(state));
  } catch {
    // Storage can throw (quota, private mode) — saving is a convenience, never worth crashing the app over.
  }
}

export function clearStoredSiteState(): void {
  try {
    window.localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {}
}

/** Builds the full, absolute shareable URL for the given state (origin + pathname + encoded hash). */
export function buildShareUrl(state: SiteState): string {
  const encoded = encodeSiteStateToHash(state);
  if (typeof window === "undefined") return `#${encoded}`;
  return `${window.location.origin}${window.location.pathname}#${encoded}`;
}
