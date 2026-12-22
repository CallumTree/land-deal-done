"use client";

import { useEffect, useState } from "react";

const MAX_WIDTH_PX = 96;
const STEPS_M = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];

/**
 * Map scale. The view is in National Grid metres, so metres per pixel is
 * exactly the view resolution. (OpenLayers' own ScaleLine re-measures on a
 * round Earth, which is up to 0.3% out.)
 */
export function ScaleBar({ map }: { map: import("ol/Map").default | null }) {
  const [mPerPx, setMPerPx] = useState<number | null>(null);
  useEffect(() => {
    if (!map) return;
    const view = map.getView();
    const read = () => setMPerPx(view.getResolution() ?? null);
    read();
    view.on("change:resolution", read);
    return () => view.un("change:resolution", read);
  }, [map]);

  if (!mPerPx) return null;
  const lengthM = STEPS_M.filter((m) => m / mPerPx <= MAX_WIDTH_PX).pop() ?? STEPS_M[0];
  return (
    <div
      data-testid="scale-bar"
      aria-label={`Map scale: bar is ${lengthM} metres`}
      className="pointer-events-none absolute left-5 top-[152px] md:top-20 z-[6] rounded bg-sheet/85 px-1.5 pb-1 pt-0.5 text-[11px] leading-tight text-grid-text"
    >
      {lengthM >= 1000 ? `${lengthM / 1000} km` : `${lengthM} m`}
      <div className="h-1.5 border-x-2 border-b-2 border-grid-text" style={{ width: lengthM / mPerPx, boxSizing: "border-box" }} />
    </div>
  );
}
