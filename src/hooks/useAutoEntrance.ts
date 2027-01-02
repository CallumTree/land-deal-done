"use client";

// Picks where the road comes in until the user says otherwise. Worked out
// once for a piece of land, then it stays put: it moves with its own edge
// when that is dragged, and never jumps because the mix or a price changed.
// The one exception is a guess made before the real roads had arrived. It's
// looked at again when they do, and stays on screen until there's a better one.

import { useEffect, useMemo, useRef, useState } from "react";
import { followEntrance } from "@/engine/followRoads";
import type { BNGPoint, BNGPolygon, EngineInputs } from "@/engine/types";
import { sameLand } from "@/lib/land";
import type { RoadsBeside } from "@/lib/roads/besideRoad";
import { EngineLane } from "./engineLane";

/** `roads`: where real ones meet the land or come close, or null while nobody knows. */
export function useAutoEntrance(boundary: BNGPolygon, inputs: EngineInputs, roads: Pick<RoadsBeside, "waysIn" | "nearly"> | null, { enabled, isDragging }: { enabled: boolean; isDragging: boolean }): { entrance: BNGPoint | null; isSuggesting: boolean } {
  const [picked, setPicked] = useState<{ entrance: BNGPoint; boundary: BNGPolygon; blind: boolean } | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const lane = useRef<EngineLane | null>(null);
  useEffect(() => {
    const l = (lane.current = new EngineLane());
    l.warm();
    return () => {
      l.close();
      lane.current = null;
    };
  }, []);

  const stands = picked !== null && sameLand(picked.boundary, boundary);
  const seesRoads = roads !== null;
  const known = stands && !(picked.blind && seesRoads);
  // Read when the search starts. A change to the mix alone must not start one.
  const latest = useRef({ inputs, places: roads?.waysIn, nearly: roads?.nearly });
  useEffect(() => {
    latest.current = { inputs, places: roads?.waysIn, nearly: roads?.nearly };
  });
  useEffect(() => {
    if (!enabled || known || isDragging) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsSuggesting(true);
    let left = false;
    const pick = (entrance: BNGPoint) => {
      if (left) return;
      setPicked({ entrance, boundary, blind: !seesRoads });
      setIsSuggesting(false);
    };
    lane.current?.run({ kind: "entrance", boundary, ...latest.current }).then(
      ({ entrance }) => pick(entrance),
      // Couldn't look for the best place: start where a road is, or from the longest side, and the user can drag it.
      () => pick(latest.current.places?.[0] ?? middleOfLongestSide(boundary))
    );
    return () => {
      left = true;
      lane.current?.stop();
    };
  }, [enabled, known, isDragging, boundary, seesRoads]);

  const entrance = useMemo(() => (enabled && stands ? followEntrance(picked.entrance, picked.boundary, boundary) : null), [enabled, stands, picked, boundary]);
  return { entrance, isSuggesting: enabled && isSuggesting && !known };
}

function middleOfLongestSide(boundary: BNGPolygon): BNGPoint {
  const sides = boundary.map((a, i) => ({ a, b: boundary[(i + 1) % boundary.length] }));
  const { a, b } = sides.reduce((best, side) => (Math.hypot(side.b[0] - side.a[0], side.b[1] - side.a[1]) > Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]) ? side : best));
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
