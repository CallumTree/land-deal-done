// The one place a site's saved/shared state becomes engine inputs. Used
// by the live page AND by scripts/share-link-test.ts, so the test checks
// the exact inputs a recipient's browser would build — not a copy that
// could drift from the page.

import type { EngineInputs, Restriction, RoadPlan } from "@/engine/types";
import type { MarketBand } from "@/rules/jurisdictions/types";
import type { SiteState } from "@/components/plot-line/siteState";
import type { FloodZoneLayer } from "@/lib/siteLayers/types";
import { floodRestrictions } from "@/lib/siteLayers/floodPolicy";

/** See page.tsx's comment where the plot-spacing control was hidden — fixed at the one sourced tier. */
export const FIXED_SIDE_GAP_TIER = "tighter" as const;

/** The hand-placed roads as engine inputs; nothing at all when the engine chooses the road. */
export function handRoadInputs(state: Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads">): Pick<EngineInputs, "roadEnd" | "roadBend" | "sideRoads"> {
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
export function roadsToShare(road: Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads">, plan: RoadPlan | undefined): Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads"> {
  if (road.roadEnd || !plan) return { roadEnd: road.roadEnd, roadBend: road.roadBend, sideRoads: road.sideRoads };
  return { roadEnd: plan.roadEnd, roadBend: plan.roadBend ?? null, sideRoads: plan.sideRoads ?? [] };
}

export function siteEngineInputs(
  state: Pick<SiteState, "mixMode" | "sizeMix" | "includeBungalows" | "restrictions" | "floodOverrides" | "roadEnd" | "roadBend" | "sideRoads">,
  floodZones: FloodZoneLayer[],
  marketBand: MarketBand
): Omit<EngineInputs, "quality"> & { restrictions: Restriction[] } {
  return {
    // Auto mode omits sizeMix entirely (see useMixState's engineMixFields).
    sizeMix: state.mixMode === "auto" ? undefined : state.sizeMix,
    includeBungalows: state.includeBungalows,
    localAuthority: "pembrokeshire",
    marketBand,
    sideGapTier: FIXED_SIDE_GAP_TIER,
    restrictions: [...state.restrictions, ...floodRestrictions(floodZones, state.floodOverrides)],
    ...handRoadInputs(state),
  };
}
