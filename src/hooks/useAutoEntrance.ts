"use client";

// Picks where the road comes in until the user says otherwise. Worked out
// once for a piece of land, then it stays put: it moves with its own edge
// when that is dragged, and never jumps because the mix or a price changed.

import { useEffect, useMemo, useRef, useState } from "react";
import { followEntrance } from "@/engine/followRoads";
import type { BNGPoint, BNGPolygon, EngineInputs } from "@/engine/types";
import { sameLand } from "@/lib/land";
import { EngineLane } from "./engineLane";

export function useAutoEntrance(boundary: BNGPolygon, inputs: EngineInputs, { enabled, isDragging }: { enabled: boolean; isDragging: boolean }): { entrance: BNGPoint | null; isSuggesting: boolean } {
  const [picked, setPicked] = useState<{ entrance: BNGPoint; boundary: BNGPolygon } | null>(null);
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

  const known = picked !== null && sameLand(picked.boundary, boundary);
  // Read when the search starts. A change to the mix alone must not start one.
  const latest = useRef(inputs);
  useEffect(() => {
    latest.current = inputs;
  });
  useEffect(() => {
    if (!enabled || known || isDragging) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsSuggesting(true);
    let left = false;
    lane.current?.run({ kind: "entrance", boundary, inputs: latest.current }).then(
      ({ entrance }) => {
        if (left) return;
        setPicked({ entrance, boundary });
        setIsSuggesting(false);
      },
      () => !left && setIsSuggesting(false)
    );
    return () => {
      left = true;
      lane.current?.stop();
    };
  }, [enabled, known, isDragging, boundary]);

  const entrance = useMemo(() => (enabled && known ? followEntrance(picked.entrance, picked.boundary, boundary) : null), [enabled, known, picked, boundary]);
  return { entrance, isSuggesting: enabled && isSuggesting && !known };
}
