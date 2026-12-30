"use client";

// The real roads round the site and the buildings on it, from /api/roads. Asked for once per patch
// of map and kept, so dragging a corner asks nothing.

import { useEffect, useState } from "react";
import type { BNGPolygon } from "@/engine/types";
import { areaRound, type Building, type RoadsResponse } from "@/lib/roads/types";

/** A design isn't held up longer than this. Roads that come later join in when they do. */
const WAIT_MS = 2500;

export interface Roads {
  /** Kerb to kerb, or null when we can't see them. */
  shapes: BNGPolygon[][] | null;
  /** What stands there. Null when we can't see, undefined until we've looked. */
  buildings: Building[] | null | undefined;
  /** Still worth waiting for before designing anything. */
  isWaiting: boolean;
}

const overlap = (a: string, b: string) => {
  const [[w, s, e, n], [w2, s2, e2, n2]] = [a, b].map((t) => t.split(",").map(Number));
  return w < e2 && w2 < e && s < n2 && s2 < n;
};

const kept = new Map<string, RoadsResponse>();

export function useRoads(boundary: BNGPolygon, enabled: boolean): Roads {
  const area = boundary.length >= 3 ? areaRound(boundary) : null;
  const [got, setGot] = useState<{ area: string; answer: RoadsResponse } | null>(null);
  const [gaveUpOn, setGaveUpOn] = useState<string | null>(null);

  useEffect(() => {
    if (!area || !enabled) return;
    const stop = new AbortController();
    const known = kept.get(area);
    const timer = setTimeout(() => setGaveUpOn(area), WAIT_MS);
    (known ? Promise.resolve(known) : fetch(`/api/roads?area=${area}`, { signal: stop.signal }).then((res) => res.json() as Promise<RoadsResponse>))
      .catch((): RoadsResponse => ({ status: "unavailable", reason: "upstream-failed" }))
      .then((answer) => {
        if (stop.signal.aborted) return;
        if (answer.status === "ok") kept.set(area, answer);
        setGot({ area, answer });
      });
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [area, enabled]);

  // The last answer stands while a bigger patch of the same place is on its way.
  const answer = area && got && overlap(area, got.area) ? got.answer : undefined;
  const buildings = answer && (answer.status === "ok" ? answer.buildings : null);
  return { shapes: answer?.status === "ok" ? answer.roads : null, buildings, isWaiting: area !== null && answer === undefined && gaveUpOn !== area };
}
