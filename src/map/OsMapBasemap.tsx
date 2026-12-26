"use client";

// The Ordnance Survey base map: OS Maps API raster tiles from the OS Data
// Hub. The view is in National Grid metres, the same plane as the engine, so
// drawings never need reprojecting. The tiles themselves are the Web Mercator
// ones, which OpenLayers reprojects: that avoids relying on a National Grid
// tile layout we haven't been able to check against OS's own document.

import { useEffect, useRef, useState } from "react";
import { MAP_DARK_FILTER } from "./mapFilter";
import { buildOsTileUrlTemplate, ensureBngProjectionRegistered, OS_TILE_SOURCE_EPSG } from "./osTiles";

const TILE_CLASS = "os-tiles";

type OlMap = import("ol/Map").default;

/** Dark mode is a filter on the tile canvas alone: no refetch, and the drawing on top is untouched. */
function applyFilter(container: HTMLElement | null, dark: boolean) {
  const canvas = container?.querySelector<HTMLElement>(`.${TILE_CLASS} canvas, canvas.${TILE_CLASS}`);
  if (canvas) canvas.style.filter = dark ? MAP_DARK_FILTER : "";
}

interface Props {
  /** Where the map opens. Read once: after that the user owns the view. */
  centerBng: [number, number];
  /** Metres per pixel. */
  resolution: number;
  dark: boolean;
  /** Called with the map once it exists, and with null just before it goes. */
  onMapChange: (map: OlMap | null) => void;
}

export function OsMapBasemap({ centerBng, resolution, dark, onMapChange }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<"no-key" | "tiles" | null>(null);
  // OpenLayers makes the tile canvas on its own first paint, after the map is
  // created, so the filter is put on after every paint rather than once.
  const darkRef = useRef(dark);
  useEffect(() => {
    darkRef.current = dark;
    applyFilter(containerRef.current, dark);
  }, [dark]);

  useEffect(() => {
    let gone = false;
    let map: OlMap | undefined;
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
        const source = new XYZ({ url, projection: OS_TILE_SOURCE_EPSG, crossOrigin: "anonymous" });
        source.on("tileloadend", () => !gone && setProblem(null));
        source.on("tileloaderror", () => !gone && setProblem("tiles"));
        layers.push(new TileLayer({ source, className: TILE_CLASS }));
      }
      map = new Map({
        target: containerRef.current,
        controls: [],
        layers,
        view: new View({ projection: "EPSG:27700", center: centerBng, resolution, minResolution: 0.05, maxResolution: 1200 }),
      });
      map.on("rendercomplete", () => applyFilter(containerRef.current, darkRef.current));
      onMapChange(map);
    })();
    return () => {
      gone = true;
      onMapChange(null);
      map?.setTarget(undefined);
    };
    // Once per mount: the view belongs to the user from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div ref={containerRef} className="absolute inset-0" />
      {problem && (
        <p role="status" className="pointer-events-none absolute top-3 right-52 left-3 z-10 rounded-md md:top-10 md:right-auto md:left-1/2 md:-translate-x-1/2 bg-warn-soft px-3 py-2 text-warn shadow-lift">
          {problem === "no-key" ? "The background map isn’t set up here. You can still draw." : "Some of the map didn’t load. Check your connection."}
        </p>
      )}
    </>
  );
}
