// The one place a saved site becomes engine inputs. Used by the app and by
// scripts/share-link-test.ts, so the test checks what a recipient's browser
// really runs.

import type { Ground } from "@/engine/ground";
import type { BNGPoint, EngineInputs, Restriction, RoadPlan } from "@/engine/types";
import type { SiteCouncil } from "@/lib/places";
import { pipeRestrictions } from "@/lib/pipes";
import { keepOffLand } from "@/lib/siteChecks/what";
import type { Hit } from "@/lib/siteChecks/types";
import { OTHER_RATES, type SiteState } from "@/lib/siteState";
import { priceAreaOf } from "@/rules/jurisdictions/priceAreas";
import type { MarketBand } from "@/rules/jurisdictions/types";
import { soldPricesIn, type SoldPrices } from "@/rules/soldPrices";
import { MISS_ELSEWHERE, MISS_PARK, MISS_PEMBROKESHIRE, priceHere, type Miss } from "@/rules/wherePrices";
import type { FloodZoneLayer } from "@/lib/siteLayers/types";
import { floodRestrictions } from "@/lib/siteLayers/floodPolicy";

type Roads = Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads">;

/** The hand-placed roads as engine inputs; nothing at all when the engine chooses the road. */
export function handRoadInputs(state: Roads): Pick<EngineInputs, "roadEnd" | "roadBend" | "sideRoads"> {
  if (!state.roadEnd) return {};
  return {
    roadEnd: state.roadEnd,
    ...(state.roadBend && { roadBend: state.roadBend }),
    ...(state.sideRoads.length > 0 && { sideRoads: state.sideRoads }),
  };
}

/**
 * What a share link carries: the roads on the sender's screen, whether
 * dragged or designed. The search has a time limit, so a slower device
 * left to design the site again could show a different number of homes.
 */
export function roadsToShare(road: Roads, plan: RoadPlan | undefined): Roads {
  if (road.roadEnd || !plan) return { roadEnd: road.roadEnd, roadBend: road.roadBend, sideRoads: road.sideRoads };
  return { roadEnd: plan.roadEnd, roadBend: plan.roadBend ?? null, sideRoads: plan.sideRoads ?? [] };
}

/** We hold local rules, prices and house sizes for one council so far; every site uses them, and the app says so. */
export const COUNCIL_PACK = "pembrokeshire";

/** Everything that shapes the layout. Prices are left out on purpose: see moneyInputs. */
export function siteEngineInputs(
  state: Pick<SiteState, "mixMode" | "sizeMix" | "bungalows" | "garages" | "faceRoad" | "restrictions" | "pipes" | "floodOverrides"> & Roads,
  floodZones: FloodZoneLayer[],
  /** Stretches of the red line with a real road against them. None when we can't see the roads: homes never face one we only suppose is there. */
  streets: [BNGPoint, BNGPoint][] = [],
  /** What the open maps say about the land: some of it can't be built on. */
  found: Hit[] = [],
  /** Real heights, where we have them. */
  ground: Ground | null = null
): Omit<EngineInputs, "quality"> & { restrictions: Restriction[] } {
  return {
    ...(state.mixMode === "picked" ? { sizeMix: state.sizeMix, bungalows: state.bungalows } : { scheme: state.mixMode === "nearby" ? "likely" : "most" }),
    ...(state.garages && { garages: true }),
    ...(state.faceRoad === false ? { faceExistingRoad: false } : state.faceRoad === null && { roadsOutside: streets }),
    localAuthority: COUNCIL_PACK,
    ...(ground && { ground }),
    restrictions: [...state.restrictions, ...pipeRestrictions(state.pipes), ...keepOffLand(found), ...floodRestrictions(floodZones, state.floodOverrides)],
    ...handRoadInputs(state),
  };
}

/** Where nothing says which price area a site is in. */
const USUAL_AREA: MarketBand = 2;

export interface LocalPrices {
  /** The council's price area the site stands in. */
  band: MarketBand;
  /** What new homes sold for, in councils whose own evidence we don't hold. */
  sold: SoldPrices | null;
  /** How prices right here compare with those, as a multiplier. */
  here: number;
  /** How far out these prices have been on real estates. */
  miss: Miss;
}

/** What homes sell for around a site, from where it is. */
export function pricesAt(place: SiteCouncil | null): LocalPrices {
  if (!place) return { band: USUAL_AREA, sold: null, here: 1, miss: MISS_PEMBROKESHIRE };
  if (place.council.toLowerCase() === COUNCIL_PACK) {
    const band = priceAreaOf(place);
    // The council's areas already say which part of the county this is, but they leave out the national park.
    if (band === null && place.nationalPark) return { band: USUAL_AREA, sold: null, here: priceHere(place.sector), miss: MISS_PARK };
    return { band: band ?? USUAL_AREA, sold: null, here: 1, miss: MISS_PEMBROKESHIRE };
  }
  return { band: USUAL_AREA, sold: place.code ? soldPricesIn(place.code) : null, here: priceHere(place.sector), miss: MISS_ELSEWHERE };
}

/** The money side alone, for engine/appraisal.ts reprice(). */
export function moneyInputs(
  { money }: Pick<SiteState, "money">,
  here: LocalPrices,
  /** £ a home the land itself calls for, unless the user has put in a figure of their own. */
  allowance = 0
): EngineInputs {
  /** The ones the user has put in. */
  const own = (keys: readonly (keyof typeof money)[]) => Object.fromEntries(keys.flatMap((k) => (money[k] === null ? [] : [[k, money[k]]])));
  return {
    localAuthority: COUNCIL_PACK,
    marketBand: money.band ?? here.band,
    soldPerSqm: here.sold?.perM2,
    priceHere: here.here,
    gdvPerSqm: money.salesPerSqm ?? undefined,
    buildCostPerSqm: money.buildPerSqm ?? undefined,
    affordablePercent: money.affordablePercent ?? undefined,
    profitPercent: money.profitPercent ?? undefined,
    roadCostPerM: money.roadPerM ?? undefined,
    extraPerHome: money.extraPerHome ?? allowance,
    groundRates: own(["wallPerSqm", "earthPerM3", "awayPerM3"]),
    otherRates: own(OTHER_RATES),
  };
}
