"use client";

import { useEffect, useState } from "react";
import type { LayoutResult } from "@/engine/types";
import type { Round } from "./drive";

/** Each layout is only ever driven once. */
const driven = new WeakMap<LayoutResult, Promise<Round[]>>();

export function lorryRounds(layout: LayoutResult): Promise<Round[]> {
  let rounds = driven.get(layout);
  if (!rounds) {
    rounds = new Promise<Round[]>((resolve, reject) => {
      const worker = new Worker(new URL("./worker.ts", import.meta.url));
      worker.onmessage = ({ data }: MessageEvent<Round[]>) => {
        resolve(data);
        worker.terminate();
      };
      worker.onerror = (e) => {
        reject(new Error(e.message || "The lorry didn’t start"));
        worker.terminate();
      };
      worker.postMessage(layout);
    });
    // Worth another go if it never started.
    rounds.catch(() => driven.delete(layout));
    driven.set(layout, rounds);
  }
  return rounds;
}

/** The lorry's rounds of a layout, asked for as soon as there is one. `failed` when it couldn't be worked out. */
export function useLorry(layout: LayoutResult | null): { rounds: Round[] | null; failed: boolean } {
  const [got, setGot] = useState<{ layout: LayoutResult; rounds: Round[] | null } | null>(null);
  useEffect(() => {
    if (!layout) return;
    let live = true;
    lorryRounds(layout).then(
      (rounds) => live && setGot({ layout, rounds }),
      () => live && setGot({ layout, rounds: null })
    );
    return () => {
      live = false;
    };
  }, [layout]);
  const mine = got && got.layout === layout ? got : null;
  return { rounds: mine?.rounds ?? null, failed: mine !== null && mine.rounds === null };
}
