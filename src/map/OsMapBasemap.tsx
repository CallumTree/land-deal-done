"use client";

// The map everything is drawn on: Ordnance Survey's, in our own look
// (baseMap/). The view is in National Grid metres, the same plane as the
// engine, so nothing ever needs reprojecting.

import { useEffect, useRef, useState } from "react";
import { ensureBngProjectionRegistered } from "@/lib/grid/bng";
import { baseMap, type BaseMap } from "./baseMap/layers";
import { lastLook } from "./lastLook";

/** One late piece of the map isn't a problem. Nothing arriving for this long after one fails is. */
const QUIET_MS = 3000;
/** Past two dots to a pixel nobody can see the difference, and a phone has twice as many to paint. */
const SHARP_ENOUGH = 2;

type OlMap = import("ol/Map").default;

interface Props {
  /** What the map opens on, west, south, east and north, unless they've been here before. Read once: after that the user owns the view. */
  opening: [number, number, number, number];
  /** Room for whatever is over the map when it opens. */
  openingPadding: [number, number, number, number];
  dark: boolean;
  /** What the keys do on it just now, for somebody using them. */
  keys: string;
  /** Called with the map once it exists, and with null just before it goes. */
  onMapChange: (map: OlMap | null) => void;
}

export function OsMapBasemap({ opening, openingPadding, dark, keys, onMapChange }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [base, setBase] = useState<BaseMap | null>(null);
  const [problem, setProblem] = useState<"refused" | "failed" | null>(null);

  useEffect(() => {
    let gone = false;
    let map: OlMap | undefined;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const [{ default: Map }, { default: View }] = await Promise.all([import("ol/Map"), import("ol/View"), ensureBngProjectionRegistered()]);
      const made = await baseMap({
        dark,
        detail: true,
        onLoad: () => {
          clearTimeout(quiet);
          if (!gone) setProblem(null);
        },
        // With no map the drawing tools still work, on a blank sheet.
        onFail: (why) => {
          clearTimeout(quiet);
          quiet = setTimeout(() => !gone && setProblem(why), why === "refused" ? 0 : QUIET_MS);
        },
      });
      if (gone || !containerRef.current) return;
      map = new Map({
        target: containerRef.current,
        controls: [],
        layers: made.layers,
        pixelRatio: Math.min(window.devicePixelRatio, SHARP_ENOUGH),
        view: new View({ projection: "EPSG:27700", center: [400_000, 330_000], resolution: 900, minResolution: 0.05, maxResolution: 2600 }),
      });
      const before = lastLook();
      if (before) map.getView().animate({ ...before, duration: 0 });
      else map.getView().fit(opening, { padding: openingPadding });
      setBase(made);
      onMapChange(map);
    })();
    return () => {
      gone = true;
      clearTimeout(quiet);
      onMapChange(null);
      map?.setTarget(undefined);
    };
    // Once per mount: the view belongs to the user from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => base?.setDark(dark), [base, dark]);

  return (
    <>
      {/* Being able to hold focus is what makes the map listen for arrows, + and −. */}
      <div ref={containerRef} tabIndex={0} role="application" aria-label="Map" aria-describedby="map-keys" className="peer absolute inset-0 -outline-offset-2" />
      <span id="map-keys" className="hidden">
        {`${keys ? `${keys}. ` : ""}Arrows move the map, with Shift a little at a time. Plus and minus zoom.`}
      </span>
      {/* The middle of the map is where the keys act, so it's marked while they're in use. */}
      {keys && (
        <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 z-[7] hidden peer-focus-visible:block">
          <svg viewBox="0 0 32 32" fill="none" className="absolute -top-4 -left-4 size-8 text-blue">
            <path d="M16 1v10M16 21v10M1 16h10M21 16h10" stroke="var(--sheet)" strokeWidth={5} strokeLinecap="round" />
            <path d="M16 1v10M16 21v10M1 16h10M21 16h10" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          </svg>
          <span className="absolute top-6 left-0 -translate-x-1/2 rounded-md bg-sheet px-2 py-1 font-medium whitespace-nowrap shadow-lift">{keys}</span>
        </div>
      )}
      {problem && (
        <p role="status" className="pointer-events-none absolute top-15 right-16 left-3 z-10 w-fit rounded-md bg-warn-soft min-[80rem]:top-10 min-[80rem]:right-auto min-[80rem]:left-1/2 min-[80rem]:-translate-x-1/2 px-3 py-2 text-warn shadow-lift">
          {problem === "refused" ? "The background map isn’t set up here. You can still draw." : "Some of the map didn’t load. Check your connection."}
        </p>
      )}
    </>
  );
}
