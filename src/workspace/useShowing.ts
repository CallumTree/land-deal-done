"use client";

// Asking the drawing a question: where does this figure come from, how close
// is that rule, can a bin lorry get round. One at a time, and any change to
// the design puts it away.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LayoutResult } from "@/engine/types";
import { useLorry } from "@/lib/lorry/ask";
import { lorryResult, type LorryResult } from "@/lib/lorry/result";
import type { Answer } from "@/map/answerLayer";
import { showLorry } from "@/map/lorryShow";
import { proofOf, showProof, type Shown } from "@/map/proof";
import type { Site } from "./useSite";

export type Ask = Shown | "lorry";

export interface Showing {
  on: Ask | null;
  /** Asking for what's already up puts it away. */
  ask: (what: Ask) => void;
  stop: () => void;
  /** Send the lorry round once more. */
  again: (() => void) | null;
  say: string | null;
  isWorking: boolean;
  answer: Answer | null;
  /** How the bin lorry got on with this layout, once it has been. */
  lorry: LorryResult | null;
}

export function useShowing(s: Site, dark: boolean, able: boolean, onAsk: () => void): Showing {
  const { layout, metrics, levels, entrance, show } = s;
  const site = s.site.boundary;
  const [asked, setAsked] = useState<{ what: Ask; layout: LayoutResult; time: number } | null>(null);
  /** The round that has been watched to the end. */
  const [home, setHome] = useState<number | null>(null);
  const now = asked && asked.layout === layout && able && !s.isDragging && !s.isRough ? asked : null;
  const on = now?.what ?? null;

  const { holdStill } = s;
  useEffect(() => holdStill(on !== null), [holdStill, on]);

  // Kept after it's put away, so its result stays in the list of rules.
  const [sent, setSent] = useState<LayoutResult | null>(null);
  const { rounds, failed } = useLorry(sent === layout ? layout : null);
  const lorry = useMemo(() => (rounds ? lorryResult(rounds) : null), [rounds]);

  const proof = useMemo(() => (on && on !== "lorry" && layout && metrics ? proofOf(on, { layout, site, entrance, metrics, levels }) : null), [on, layout, site, entrance, metrics, levels]);
  const time = now?.time ?? 0;
  const answer = useMemo(() => {
    if (proof) return showProof(proof, site, dark);
    // `time` is what makes it go round again.
    return time && on === "lorry" && rounds && layout ? showLorry(rounds, layout, site, dark, () => setHome(time)) : null;
  }, [proof, site, dark, on, rounds, layout, time]);

  const isClose = proof?.closeUp !== undefined && proof?.closeUp !== null;
  const stop = useCallback(() => {
    setAsked(null);
    if (isClose) show({ fit: site });
  }, [isClose, show, site]);
  const start = (what: Ask) => {
    if (!layout || !metrics) return;
    onAsk();
    if (what === "lorry") setSent(layout);
    setAsked({ what, layout, time: performance.now() });
    show({ fit: (what !== "lorry" && proofOf(what, { layout, site, entrance, metrics, levels })?.closeUp) || site });
  };
  const isWorking = on === "lorry" && !rounds && !failed;
  return {
    on,
    ask: (what) => (what === on ? stop() : start(what)),
    stop,
    again: on === "lorry" && home === time && rounds?.some((r) => r.stops.length > 0) ? () => setAsked({ what: "lorry", layout: layout!, time: performance.now() }) : null,
    say: on === "lorry" && failed ? "The lorry didn’t start. Close this and try again" : isWorking ? "Working out every turn" : on === "lorry" ? (home === time || !answer ? (lorry?.say ?? null) : "The bin lorry is on its round") : (proof?.say ?? null),
    isWorking,
    answer,
    lorry,
  };
}
