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
  /** Called with the map once it exists, and with null just before it goes. */
  onMapChange: (map: OlMap | null) => void;
}

export function OsMapBasemap({ opening, openingPadding, dark, onMapChange }: Props) {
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
      <div ref={containerRef} className="absolute inset-0" />
      {problem && (
        <p role="status" className="pointer-events-none absolute top-3 right-52 left-3 z-10 rounded-md md:top-10 md:right-auto md:left-1/2 md:-translate-x-1/2 bg-warn-soft px-3 py-2 text-warn shadow-lift">
          {problem === "refused" ? "The background map isn’t set up here. You can still draw." : "Some of the map didn’t load. Check your connection."}
        </p>
      )}
    </>
  );
}
