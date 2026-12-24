// The one place a saved site becomes engine inputs. Used by the app and by
// scripts/share-link-test.ts, so the test checks what a recipient's browser
// really runs.

import type { EngineInputs, Restriction, RoadPlan } from "@/engine/types";
import type { SiteState } from "@/lib/siteState";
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
  state: Pick<SiteState, "mixMode" | "sizeMix" | "bungalows" | "garages" | "faceRoad" | "restrictions" | "floodOverrides"> & Roads,
  floodZones: FloodZoneLayer[]
): Omit<EngineInputs, "quality"> & { restrictions: Restriction[] } {
  return {
    ...(state.mixMode === "picked" ? { sizeMix: state.sizeMix, bungalows: state.bungalows } : { scheme: state.mixMode === "nearby" ? "likely" : "most" }),
    ...(state.garages && { garages: true }),
    ...(!state.faceRoad && { faceExistingRoad: false }),
    localAuthority: COUNCIL_PACK,
    restrictions: [...state.restrictions, ...floodRestrictions(floodZones, state.floodOverrides)],
    ...handRoadInputs(state),
  };
}

/** The money side alone, for engine/appraisal.ts reprice(). */
export function moneyInputs({ money }: Pick<SiteState, "money">): EngineInputs {
  return {
    localAuthority: COUNCIL_PACK,
    marketBand: money.band,
    gdvPerSqm: money.salesPerSqm ?? undefined,
    buildCostPerSqm: money.buildPerSqm ?? undefined,
    affordablePercent: money.affordablePercent ?? undefined,
    profitPercent: money.profitPercent ?? undefined,
    roadCostPerM: money.roadPerM ?? undefined,
  };
}
