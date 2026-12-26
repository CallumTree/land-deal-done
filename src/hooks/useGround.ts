"use client";

// The real ground under and round the site, from /api/ground. Asked for once
// per patch of land and kept, so moving a corner about asks nothing.

import { useEffect, useState } from "react";
import type { Ground } from "@/engine/ground";
import type { BNGPolygon } from "@/engine/types";
import { groundBox, unpackGround, type GroundResponse, type PackedGround } from "@/lib/ground/types";
import type { Nation } from "@/lib/siteChecks/types";

export type GroundState = { status: "waiting" } | { status: "ok"; ground: Ground; source: PackedGround["source"] } | Exclude<GroundResponse, { status: "ok" }>;

const WAIT: GroundState = { status: "waiting" };
const kept = new Map<string, GroundState>();
const covers = (outer: string, inner: string) => {
  const [a, b] = [outer, inner].map((t) => t.split(",").map(Number));
  return a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
};
const touches = (one: string, two: string) => {
  const [a, b] = [one, two].map((t) => t.split(",").map(Number));
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
};

/** A design isn't held up longer than this. The ground joins in when it comes. */
const WAIT_MS = 4000;

/** `isLocating`: which nation this is hasn't been answered yet, so it's too early to say there's no ground. */
export function useGround(boundary: BNGPolygon, nation: Nation | null, enabled: boolean, isLocating: boolean): { answer: GroundState; isWaiting: boolean } {
  const [gaveUp, setGaveUp] = useState(false);
  const box = boundary.length >= 3 && nation ? groundBox(boundary) : null;
  const [got, setGot] = useState<{ box: string; answer: GroundState } | null>(null);
  const enough = box !== null && got !== null && got.answer.status === "ok" && covers(got.box, box);
  useEffect(() => {
    if (!box || !enabled || enough) return;
    const stop = new AbortController();
    const known = kept.get(box);
    (known
      ? Promise.resolve(known)
      : fetch(`/api/ground?box=${box}&n=${nation}`, { signal: stop.signal })
          .then((res) => res.json() as Promise<GroundResponse>)
          .then((a): GroundState => (a.status === "ok" ? { status: "ok", ground: unpackGround(a, box), source: a.source } : a))
    )
      .catch((): GroundState => ({ status: "unavailable", reason: "upstream-failed" }))
      .then((answer) => {
        if (stop.signal.aborted) return;
        if (answer.status === "ok") kept.set(box, answer);
        setGot({ box, answer });
      });
    return () => stop.abort();
  }, [box, nation, enabled, enough]);
  const answer = box && got && touches(got.box, box) ? got.answer : WAIT;
  const isDue = answer === WAIT && (isLocating || (box !== null && nation !== "S"));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGaveUp(false);
    if (!isDue) return;
    const t = setTimeout(() => setGaveUp(true), WAIT_MS);
    return () => clearTimeout(t);
  }, [isDue]);
  // What we have stands while a bigger patch of the same place is on its way.
  return { answer, isWaiting: isDue && !gaveUp };
}
