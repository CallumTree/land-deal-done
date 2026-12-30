"use client";

// The Ordnance Survey base map: OS Maps API raster tiles from the OS Data
// Hub. The view is in National Grid metres, the same plane as the engine, so
// drawings never need reprojecting. The tiles themselves are the Web Mercator
// ones, which OpenLayers reprojects: that avoids relying on a National Grid
// tile layout we haven't been able to check against OS's own document.

import { useEffect, useRef, useState } from "react";
import { lastLook } from "./lastLook";
import { MAP_DARK_FILTER } from "./mapFilter";
import { buildOsTileUrlTemplate, ensureBngProjectionRegistered, OS_TILE_SOURCE_EPSG } from "./osTiles";

const TILE_CLASS = "os-tiles";
/** The furthest out Ordnance Survey's tiles go. Beyond it these are shrunk, because asking for more is an error. */
const SMALLEST_SCALE = 7;
/** Ordnance Survey's own colour for the sea, carried on past the edge of its map when the country is in view, metres per pixel. */
const SEA = "#d7e0e5";
const SEA_BEYOND = 150;
/** All the National Grid covers: there are no tiles outside it. */
const BRITAIN = [0, 0, 700_000, 1_300_000];
/** One late piece of the map isn't a problem. Nothing arriving for this long after one fails is. */
const QUIET_MS = 3000;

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
  const [problem, setProblem] = useState<"no-key" | "tiles" | null>(null);

  useEffect(() => {
    let gone = false;
    let map: OlMap | undefined;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const [{ default: Map }, { default: View }, { default: TileLayer }, { default: XYZ }] = await Promise.all([
        import("ol/Map"),
        import("ol/View"),
        import("ol/layer/Tile"),
        import("ol/source/XYZ"),
      ]);
      await ensureBngProjectionRegistered();
      if (gone || !containerRef.current) return;
      const url = buildOsTileUrlTemplate();
      // Without a key the drawing tools still work, on a blank sheet.
      if (!url) setProblem("no-key");
      const layers = [];
      if (url) {
        const source = new XYZ({ url, projection: OS_TILE_SOURCE_EPSG, crossOrigin: "anonymous", minZoom: SMALLEST_SCALE });
        source.on("tileloadend", () => {
          clearTimeout(quiet);
          if (!gone) setProblem(null);
        });
        source.on("tileloaderror", () => {
          clearTimeout(quiet);
          quiet = setTimeout(() => !gone && setProblem("tiles"), QUIET_MS);
        });
        layers.push(new TileLayer({ source, className: TILE_CLASS, extent: BRITAIN, background: (mPerPx) => (mPerPx > SEA_BEYOND ? SEA : "rgba(0,0,0,0)") }));
      }
      map = new Map({
        target: containerRef.current,
        controls: [],
        layers,
        view: new View({ projection: "EPSG:27700", center: [400_000, 330_000], resolution: 900, minResolution: 0.05, maxResolution: 2600 }),
      });
      const before = lastLook();
      if (before) map.getView().animate({ ...before, duration: 0 });
      else map.getView().fit(opening, { padding: openingPadding });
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

  return (
    <>
      {/* Dark mode is a filter on the tiles alone (globals.css), there from the first one: no refetch, no white flash, and the drawing on top is untouched. */}
      <div ref={containerRef} className="absolute inset-0" style={{ "--tiles": dark ? MAP_DARK_FILTER : "none" } as React.CSSProperties} />
      {problem && (
        <p role="status" className="pointer-events-none absolute top-3 right-52 left-3 z-10 rounded-md md:top-10 md:right-auto md:left-1/2 md:-translate-x-1/2 bg-warn-soft px-3 py-2 text-warn shadow-lift">
          {problem === "no-key" ? "The background map isn’t set up here. You can still draw." : "Some of the map didn’t load. Check your connection."}
        </p>
      )}
    </>
  );
}
