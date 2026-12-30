"use client";

// The hedges, trees and ponds round the site, from /api/nature. Nothing in
// the design waits for it, and it's asked for once per patch of map.

import { useEffect, useState } from "react";
import type { BNGPolygon } from "@/engine/types";
import type { NatureResponse } from "@/lib/nature/types";
import { areaRound } from "@/lib/roads/types";

const kept = new Map<string, NatureResponse>();

/** Undefined until there's an answer. The last one stands while a bigger patch is on its way. */
export function useNature(boundary: BNGPolygon, enabled: boolean): NatureResponse | undefined {
  const area = boundary.length >= 3 ? areaRound(boundary) : null;
  const [got, setGot] = useState<{ area: string; answer: NatureResponse } | null>(null);
  useEffect(() => {
    if (!area || !enabled) return;
    const stop = new AbortController();
    const known = kept.get(area);
    (known ? Promise.resolve(known) : fetch(`/api/nature?area=${area}`, { signal: stop.signal }).then((res) => res.json() as Promise<NatureResponse>))
      .catch((): NatureResponse => ({ status: "unavailable" }))
      .then((answer) => {
        if (stop.signal.aborted) return;
        if (answer.status === "ok") kept.set(area, answer);
        setGot({ area, answer });
      });
    return () => stop.abort();
  }, [area, enabled]);
  return area && got && samePlace(area, got.area) ? got.answer : undefined;
}

const samePlace = (a: string, b: string) => {
  const [[w, s, e, n], [w2, s2, e2, n2]] = [a, b].map((t) => t.split(",").map(Number));
  return w < e2 && w2 < e && s < n2 && s2 < n;
};
