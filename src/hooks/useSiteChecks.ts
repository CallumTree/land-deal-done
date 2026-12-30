"use client";

// What the open maps say about the land, from /api/site-checks. Asked once
// the edge has stopped moving, and the last answer stands meanwhile.

import { useEffect, useState } from "react";
import type { BNGPolygon } from "@/engine/types";
import type { Nation, SiteChecksResponse } from "@/lib/siteChecks/types";
import { sameLand } from "@/lib/land";
import { encodeBoundary } from "@/lib/siteLayers/types";

export type SiteChecksState = { status: "waiting" } | SiteChecksResponse;

const WAIT: SiteChecksState = { status: "waiting" };
const SETTLE_MS = 600;

export function useSiteChecks(boundary: BNGPolygon, nation: Nation | null, enabled: boolean): SiteChecksState {
  const question = boundary.length >= 3 && nation ? `b=${encodeURIComponent(encodeBoundary(boundary))}&n=${nation}` : null;
  const [got, setGot] = useState<{ question: string; boundary: BNGPolygon; answer: SiteChecksResponse } | null>(null);
  const settled = got?.question === question;
  useEffect(() => {
    if (!question || !enabled || settled) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/site-checks?${question}`, { signal: stop.signal })
        .then((res) => res.json() as Promise<SiteChecksResponse>)
        .catch((): SiteChecksResponse => ({ status: "unavailable" }))
        .then((answer) => !stop.signal.aborted && setGot({ question, boundary, answer }));
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
    // The question holds the boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question, enabled, settled]);
  return question && got && (settled || sameLand(got.boundary, boundary)) ? got.answer : WAIT;
}
