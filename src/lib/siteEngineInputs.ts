// The one place a saved site becomes engine inputs. Used by the app and by
// scripts/share-link-test.ts, so the test checks what a recipient's browser
// really runs.

import type { Ground } from "@/engine/ground";
import type { BNGPoint, EngineInputs, Restriction, RoadPlan } from "@/engine/types";
import type { Homes } from "@/lib/find/land";
import type { SiteCouncil } from "@/lib/places";
import { pipeRestrictions } from "@/lib/pipes";
import { keepOffLand } from "@/lib/siteChecks/what";
import type { Hit } from "@/lib/siteChecks/types";
import { LATER_RATES, OTHER_RATES, type SiteState } from "@/lib/siteState";
import { ANYWHERE, DEFAULT_LOCAL_AUTHORITY } from "@/rules/jurisdictions";
import { priceAreaOf } from "@/rules/jurisdictions/priceAreas";
import type { MarketBand } from "@/rules/jurisdictions/types";
import { soldPricesIn, type SoldPrices } from "@/rules/soldPrices";
import { MISS_ELSEWHERE, MISS_PARK, MISS_PEMBROKESHIRE, priceHere, type Miss } from "@/rules/wherePrices";
import type { FloodZoneLayer } from "@/lib/siteLayers/types";
import { floodRestrictions } from "@/lib/siteLayers/floodPolicy";

type Roads = Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads" | "secondEntrance">;

/** The hand-placed roads as engine inputs; nothing at all when the engine chooses the road. */
export function handRoadInputs(state: Roads): Pick<EngineInputs, "roadEnd" | "roadBend" | "sideRoads" | "secondEntrance"> {
  if (!state.roadEnd) return {};
  return {
    roadEnd: state.roadEnd,
    ...(state.roadBend && { roadBend: state.roadBend }),
    ...(state.sideRoads.length > 0 && { sideRoads: state.sideRoads }),
    ...(state.secondEntrance && { secondEntrance: state.secondEntrance }),
  };
}

/**
 * What a share link carries: the roads on the sender's screen, whether
 * dragged or designed. The search has a time limit, so a slower device
 * left to design the site again could show a different number of homes.
 */
export function roadsToShare(road: Roads, plan: RoadPlan | undefined): Roads {
  if (road.roadEnd || !plan) return { roadEnd: road.roadEnd, roadBend: road.roadBend, sideRoads: road.sideRoads, secondEntrance: road.secondEntrance };
  return { roadEnd: plan.roadEnd, roadBend: plan.roadBend ?? null, sideRoads: plan.sideRoads ?? [], secondEntrance: plan.secondEntrance ?? null };
}

/** The council whose own report we hold in full. */
export const PEMBROKESHIRE = DEFAULT_LOCAL_AUTHORITY;
/** Whose figures and rules a site goes by: where it is decides, every time. */
export const packAt = (place: SiteCouncil | null): string => (place?.council.toLowerCase() === PEMBROKESHIRE ? PEMBROKESHIRE : (place?.code ?? ANYWHERE));

/** Everything that shapes the layout. Prices are left out on purpose: see moneyInputs. */
export function siteEngineInputs(
  state: Pick<SiteState, "mixMode" | "sizeMix" | "bungalows" | "garages" | "faceRoad" | "restrictions" | "pipes" | "floodOverrides"> & Roads,
  floodZones: FloodZoneLayer[],
  /** Stretches of the red line with a real road against them. None when we can't see the roads: homes never face one we only suppose is there. */
  streets: [BNGPoint, BNGPoint][] = [],
  /** What the open maps say about the land: some of it can't be built on. */
  found: Hit[] = [],
  /** Real heights, where we have them. */
  ground: Ground | null = null,
  /** Whose mix of homes and rules to go by: see packAt. */
  localAuthority: string = PEMBROKESHIRE,
  /** How many homes to aim for, once it's known what the council wants: see aimOf. */
  aim: EngineInputs["aim"] = undefined
): Omit<EngineInputs, "quality"> & { restrictions: Restriction[] } {
  return {
    ...(state.mixMode === "picked" ? { sizeMix: state.sizeMix, bungalows: state.bungalows } : { scheme: state.mixMode === "council" && localAuthority === PEMBROKESHIRE ? "most" : "likely" }),
    ...(state.garages && { garages: true }),
    ...(state.faceRoad === false ? { faceExistingRoad: false } : state.faceRoad === null && { roadsOutside: streets }),
    localAuthority,
    ...(aim && { aim }),
    ...(ground && { ground }),
    restrictions: [...state.restrictions, ...pipeRestrictions(state.pipes), ...keepOffLand(found), ...floodRestrictions(floodZones, state.floodOverrides)],
    ...handRoadInputs(state),
  };
}

/** What a site aims for: the number that came with its roads, or else what the council set the land aside for. Where that's a range, the most it allows. */
export function aimOf(aim: SiteState["aim"], council: Homes): EngineInputs["aim"] {
  if (aim === "off") return undefined;
  if (aim) return aim;
  const homes = Array.isArray(council) ? council[1] : council;
  return homes ? { homes } : undefined;
}

/** Where nothing says which price area a site is in. */
const USUAL_AREA: MarketBand = 2;

export interface LocalPrices {
  /** Whose costs and shares go with these prices. */
  localAuthority: string;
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
  const localAuthority = packAt(place);
  if (!place) return { localAuthority, band: USUAL_AREA, sold: null, here: 1, miss: MISS_ELSEWHERE };
  if (localAuthority === PEMBROKESHIRE) {
    const band = priceAreaOf(place);
    // The council's areas already say which part of the county this is, but they leave out the national park.
    if (band === null && place.nationalPark) return { localAuthority, band: USUAL_AREA, sold: null, here: priceHere(place.sector), miss: MISS_PARK };
    return { localAuthority, band: band ?? USUAL_AREA, sold: null, here: 1, miss: MISS_PEMBROKESHIRE };
  }
  return { localAuthority, band: USUAL_AREA, sold: place.code ? soldPricesIn(place.code) : null, here: priceHere(place.sector), miss: MISS_ELSEWHERE };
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
    localAuthority: here.localAuthority,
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
    otherRates: own([...OTHER_RATES, ...LATER_RATES]),
  };
}
