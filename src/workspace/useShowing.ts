"use client";

// Asking the drawing a question: where does this figure come from, or how
// close is that rule. One at a time, and any change to the design puts it away.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LayoutResult } from "@/engine/types";
import type { Answer } from "@/map/answerLayer";
import { proofOf, showProof, type Shown } from "@/map/proof";
import type { Site } from "./useSite";

export interface Showing {
  on: Shown | null;
  /** Asking for what's already up puts it away. */
  ask: (what: Shown) => void;
  stop: () => void;
  say: string | null;
  answer: Answer | null;
}

export function useShowing(s: Site, dark: boolean, able: boolean, onAsk: () => void): Showing {
  const { layout, metrics, levels, entrance, show } = s;
  const site = s.site.boundary;
  const [asked, setAsked] = useState<{ what: Shown; layout: LayoutResult } | null>(null);
  const on = asked && asked.layout === layout && able && !s.isDragging && !s.isRough ? asked.what : null;

  const { holdStill } = s;
  useEffect(() => holdStill(on !== null), [holdStill, on]);

  const proof = useMemo(() => (on && layout && metrics ? proofOf(on, { layout, site, entrance, metrics, levels }) : null), [on, layout, site, entrance, metrics, levels]);
  const answer = useMemo(() => (proof ? showProof(proof, site, dark) : null), [proof, site, dark]);

  const isClose = proof?.closeUp !== undefined && proof?.closeUp !== null;
  const stop = useCallback(() => {
    setAsked(null);
    if (isClose) show({ fit: site });
  }, [isClose, show, site]);
  const start = (what: Shown) => {
    if (!layout || !metrics) return;
    onAsk();
    setAsked({ what, layout });
    show({ fit: proofOf(what, { layout, site, entrance, metrics, levels })?.closeUp ?? site });
  };
  return { on, ask: (what) => (what === on ? stop() : start(what)), stop, say: proof?.say ?? null, answer };
}
