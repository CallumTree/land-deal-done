// Finding land: the layer of what there is to choose from, what has been
// tapped, and the edge of any other registered land when that's tapped.

import { useCallback, useEffect, useRef, useState } from "react";
import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { aboutLand, asSite, homesSaid, landIn, maybePartOf, titlesAt, whosePlan, type Brownfield, type Listed, type SetAside, type WhosePlan } from "@/lib/find/land";
import { councilAt } from "@/lib/places";
import { createFindLayer, type FindLayer } from "@/map/findLayer";
import { keepLook } from "@/map/lastLook";
import { mapPalette } from "@/map/palette";
import type { Site } from "./useSite";

type OlMap = import("ol/Map").default;

/** Further out than this, metres per pixel, a tap on open land goes closer rather than looking anything up. */
const TOO_FAR_OUT = 8;
/** A title much bigger than this is a farm or an estate, so it's a guide to draw on and not a site. */
const MOST_HA = 20;
/** What a register says and what a title holds only roughly agree. Beyond this they're different land. */
const FAR_BIGGER = 2.5;
/** The furthest a council's own site reaches from a pin on it: its biggest is 39 ha. */
const PIN_REACH_M = 1000;

export interface Picked {
  at: BNGPoint;
  set?: SetAside;
  brown?: Brownfield;
  listed?: Listed;
  /** For land nobody has listed: whose plan would say, and a pin close enough that this might be part of it. */
  whose?: WhosePlan | null;
  partOf?: Listed | null;
  /** Its edge, and any holes in it. Null when nobody has one. */
  rings: BNGPolygon[] | null;
  /** Asking the Land Registry's map. "none" is an answer. "failed" isn't. */
  edge: "known" | "looking" | "none" | "failed";
}

export function useFind(s: Site, map: OlMap | null, theme: "light" | "dark") {
  const { finding: on, takeLand, show } = s;
  const [picked, setPicked] = useState<Picked | null>(null);
  const [layer, setLayer] = useState<FindLayer | null>(null);
  const asking = useRef<AbortController | null>(null);

  const letGo = useCallback(() => {
    asking.current?.abort();
    setPicked(null);
  }, []);
  /** The edge that goes on being shown while part of it is drawn round. */
  const guide = s.draw.kind === "boundary" ? (picked?.rings ?? null) : null;

  useEffect(() => {
    if (!map || (!on && !guide)) return;
    let gone = false;
    let made: FindLayer | null = null;
    createFindLayer(8).then((l) => {
      if (gone) return;
      made = l;
      map.addLayer(l.layer);
      setLayer(l);
    });
    return () => {
      gone = true;
      if (made) map.removeLayer(made.layer);
      setLayer(null);
    };
    // The one layer lasts from finding through to drawing on what was found.
  }, [map, on, guide]);

  useEffect(() => {
    layer?.show(picked?.rings ?? null, mapPalette(theme), theme === "dark");
  }, [layer, picked, theme]);

  // Fetch what comes into view, and remember where people were looking.
  useEffect(() => {
    if (!map || !layer) return;
    const view = map.getView();
    const look = () => {
      const [center, resolution] = [view.getCenter(), view.getResolution()];
      if (!center || !resolution) return;
      layer.look(view.calculateExtent(map.getSize()), resolution);
      if (on) keepLook({ center: [center[0], center[1]], resolution });
    };
    look();
    map.on("moveend", look);
    return () => map.un("moveend", look);
  }, [map, layer, on]);

  const pick = useCallback(
    async (found: Pick<Picked, "at" | "set" | "brown" | "listed">) => {
      asking.current?.abort();
      if (found.set) {
        setPicked({ ...found, rings: found.set.rings, edge: "known" });
        show({ fit: found.set.rings[0] });
        return;
      }
      const stop = (asking.current = new AbortController());
      const pin = found.brown?.at ?? found.listed?.at;
      const spot = pin ?? found.at;
      setPicked({ ...found, rings: null, edge: "looking" });
      const inTime = (ms: number) => AbortSignal.any([stop.signal, AbortSignal.timeout(ms)]);
      const [answer, about] = await Promise.all([
        titlesAt(spot, inTime(20000)).catch(() => ({ status: "unavailable" }) as const),
        pin ? {} : whatPlansSay(spot, inTime(5000)),
      ]);
      if (stop.signal.aborted) return;
      if (answer.status !== "ok") return setPicked({ ...found, ...about, rings: null, edge: "failed" });
      const rings = answer.titles[0] ?? null;
      setPicked({ ...found, ...about, rings, edge: rings ? "known" : "none" });
      if (rings) show({ fit: rings[0] });
      else if (pin) show({ center: spot, resolution: 1 });
    },
    [show]
  );

  useEffect(() => {
    if (!map || !layer || !on) return;
    const pickAt = ([e, n]: number[]) => {
      const resolution = map.getView().getResolution() ?? 1;
      const at: BNGPoint = [e, n];
      const hit = layer.tapped(at, resolution);
      if (hit.set || hit.brown || hit.listed || resolution <= TOO_FAR_OUT) pick(hit);
      else map.getView().animate({ center: at, resolution: Math.max(3, resolution / 5), duration: 450 });
    };
    const tap = (evt: import("ol/MapBrowserEvent").default) => void pickAt(evt.coordinate);
    // The same with the keyboard, for whatever is in the middle of the map.
    const target = map.getTargetElement();
    const press = (evt: KeyboardEvent) => {
      const middle = map.getView().getCenter();
      if (evt.target !== target || evt.repeat || (evt.key !== "Enter" && evt.key !== " ") || !middle) return;
      evt.preventDefault();
      pickAt(middle);
    };
    map.on("singleclick", tap);
    target?.addEventListener("keydown", press);
    return () => {
      map.un("singleclick", tap);
      target?.removeEventListener("keydown", press);
    };
  }, [map, layer, on, pick]);

  if (!on || !picked) return { picked: null, letGo, guide };

  /** The card and whatever was pressed on it go, so the keys go back to the map. */
  const closeCard = () => {
    letGo();
    map?.getTargetElement()?.focus({ preventScroll: true });
  };
  const { set, brown, listed, rings } = picked;
  const ha = rings ? (geo.area(rings[0]) - rings.slice(1).reduce((sum, r) => sum + geo.area(r), 0)) / 10_000 : null;
  const farm = ha !== null && ha > MOST_HA;
  // One outline in six hundred touches itself somewhere, and a site can't.
  const muddled = rings !== null && !farm && asSite(rings[0]) === null;
  const said = listed ?? brown;
  const notIt = said !== undefined && ha !== null && ha > said.hectares * FAR_BIGGER;
  const name = set?.name || said?.name;
  return {
    guide,
    letGo: closeCard,
    picked: {
      ...picked,
      ha,
      plan: set?.plan ?? listed?.plan,
      name: name || (set ? "Land set aside" : ha !== null ? "Registered land" : "This land"),
      /** Take all of it. Not offered where it plainly isn't one site. */
      take: rings && !farm && !notIt && !muddled ? () => (takeLand(rings, name || ""), closeCard()) : null,
      /** Draw on it instead, with its edge there to follow. */
      draw: s.draw.startBoundary,
      says: [...saysOf({ ...picked, ha, farm, notIt }), ...(muddled ? ["Its outline crosses itself, so draw round it."] : [])],
    },
  };
}
export type Find = ReturnType<typeof useFind>;

const size = (ha: number) => `${ha < 10 ? ha.toFixed(2) : Math.round(ha)} ha`;

/** Whose plan covers a spot, and whether it could be part of a site we only have a pin for. Neither is worth holding up its edge. */
async function whatPlansSay([e, n]: BNGPoint, signal: AbortSignal): Promise<Pick<Picked, "whose" | "partOf">> {
  const [council, about, land] = await Promise.all([
    councilAt([e, n], signal).catch(() => null),
    aboutLand().catch(() => null),
    landIn([e - PIN_REACH_M, n - PIN_REACH_M, e + PIN_REACH_M, n + PIN_REACH_M]).catch(() => null),
  ]);
  return { whose: council && about && whosePlan(about.plans, council), partOf: land && maybePartOf(land, [e, n]) };
}

/** What a council's plan says about land nobody has listed. */
function unlisted({ whose, partOf }: Pick<Picked, "whose" | "partOf">): string {
  if (partOf) return `It could be part of ${partOf.name}, set aside for ${homesSaid(partOf.homes)}.`;
  if (!whose) return "Not set aside for homes on any map we hold.";
  return whose.plan ? `Not set aside for homes in the council’s ${whose.plan.draft ? "draft plan" : "plan"}.` : `We don’t have the plan for ${whose.who}, so check it.`;
}

/** What's known about it, a line at a time. */
function saysOf({ set, brown, listed, whose, partOf, ha, edge, farm, notIt }: Picked & { ha: number | null; farm: boolean; notIt: boolean }): string[] {
  if (set) {
    const homes = homesSaid(set.homes);
    const what = set.plan.unknown ? "set aside by the borough. Its map doesn’t say what for" : `set aside for ${homes ? `about ${homes}` : "homes"}${set.mixed ? " and other uses" : ""}${homes && set.pieces > 1 ? ` in ${set.pieces} pieces` : ""}`;
    return [`${size(ha!)}, ${what}.`, ...(farm ? ["Too big for one design, so draw the part you want."] : [])];
  }
  const out: string[] = [];
  if (listed) {
    out.push(`${size(listed.hectares)} set aside for about ${homesSaid(listed.homes)}.${listed.isPublic ? " Publicly owned." : ""}`);
    if (listed.note) out.push(listed.note);
  }
  if (brown) {
    const homes = homesSaid(brown.homes);
    out.push(`${size(brown.hectares)} on the council’s brownfield register${homes ? `, for ${homes}` : ""}.`);
    if (brown.year) out.push(`${brown.asked ? "Permission asked for" : "No permission"} when listed in ${brown.year}.`);
  }
  if (edge === "failed") out.push("The Land Registry’s map didn’t answer. Try again, or draw round it.");
  else if (edge === "none") out.push(brown || listed ? "We can’t find its edge, so draw round it." : "Not registered, so there’s no edge to show. Draw round it.");
  else if (ha !== null) {
    if (notIt) out.push(`The registered land there is ${size(ha)}, so draw the part you want.`);
    else if (farm) out.push(`${size(ha)} in one title. Draw the part you want.`);
    else if (listed && ha > listed.hectares * 1.25) out.push(`The registered land there is ${size(ha)}, so not all of it is set aside.`);
    else if (listed && ha < listed.hectares * 0.8) out.push(`The registered land there is ${size(ha)}, so this is only some of it.`);
    else if (!brown && !listed) out.push(`${size(ha)} in one title. ${unlisted({ whose, partOf })}`);
  }
  return out;
}
