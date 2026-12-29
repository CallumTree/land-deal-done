"use client";

// Asking the drawing a question: where does this figure come from, how close
// is that rule, what's on this land, can a bin lorry get round. One at a
// time, and any change to the design puts it away.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LayoutResult } from "@/engine/types";
import { useLorry } from "@/lib/lorry/ask";
import { lorryResult, type LorryResult } from "@/lib/lorry/result";
import type { Answer } from "@/map/answerLayer";
import { isLand, landProof, type LandShown } from "@/map/landShow";
import { showLorry } from "@/map/lorryShow";
import { proofOf, showProof, type Shown } from "@/map/proof";
import type { Site } from "./useSite";

export type Ask = Shown | LandShown | "lorry";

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
  const { layout, metrics, levels, entrance, show, land } = s;
  const site = s.site.boundary;
  const [asked, setAsked] = useState<{ what: Ask; layout: LayoutResult | null; from: Site["site"]; time: number } | null>(null);
  /** The round that has been watched to the end. */
  const [home, setHome] = useState<number | null>(null);
  const now = asked && asked.layout === layout && able && !s.isDragging && !s.isRough ? asked : null;
  const on = now?.what ?? null;

  const { holdStill } = s;
  useEffect(() => holdStill(on !== null), [holdStill, on]);

  // Kept after it's put away, so its result stays on the list.
  const [sent, setSent] = useState<LayoutResult | null>(null);
  // A better design can land in the same moment as the tap, before anything holds it back. What was asked for goes with
  // it: only something the user changes puts it away.
  if (asked && asked.layout !== layout && asked.from === s.site) {
    setAsked({ ...asked, layout });
    if (asked.what === "lorry") setSent(layout);
  }
  const { rounds, failed } = useLorry(sent === layout ? layout : null);
  const lorry = useMemo(() => (rounds ? lorryResult(rounds) : null), [rounds]);

  /** What it says and how it's drawn, for everything but the lorry. */
  const workOut = useCallback(
    (what: Ask) => {
      if (what === "lorry") return null;
      if (isLand(what)) return landProof(what, land);
      const proof = layout && metrics ? proofOf(what, { layout, site, entrance, metrics, levels }) : null;
      return proof && { say: proof.say, closeUp: proof.closeUp, answer: (dark: boolean) => showProof(proof, site, dark) };
    },
    [land, layout, metrics, site, entrance, levels]
  );
  const proof = useMemo(() => (on ? workOut(on) : null), [on, workOut]);
  const time = now?.time ?? 0;
  const answer = useMemo(() => {
    if (proof) return proof.answer(dark);
    // `time` is what makes it go round again.
    return time && on === "lorry" && rounds && layout ? showLorry(rounds, layout, site, dark, () => setHome(time)) : null;
  }, [proof, site, dark, on, rounds, layout, time]);

  const isClose = (proof?.closeUp ?? null) !== null;
  const stop = useCallback(() => {
    setAsked(null);
    if (isClose) show({ fit: site });
  }, [isClose, show, site]);
  const start = (what: Ask) => {
    onAsk();
    if (what === "lorry") setSent(layout);
    setAsked({ what, layout, from: s.site, time: performance.now() });
    show({ fit: workOut(what)?.closeUp ?? site });
  };
  const isWorking = on === "lorry" && !rounds && !failed;
  const isHome = home === time || !answer;
  return {
    on,
    ask: (what) => (what === on ? stop() : start(what)),
    stop,
    again: on === "lorry" && home === time && rounds?.some((r) => r.poses.length > 0) ? () => setAsked({ what: "lorry", layout, from: s.site, time: performance.now() }) : null,
    say: on !== "lorry" ? (proof?.say ?? null) : failed ? "The lorry didn’t start. Close this and try again" : isWorking ? "Working out every turn" : isHome ? (lorry?.say ?? null) : "The bin lorry is on its round",
    isWorking,
    answer,
    lorry,
  };
}
