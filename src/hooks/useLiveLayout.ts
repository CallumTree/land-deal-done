"use client";

// Keeps the layout on screen in step with the land and the settings.
//
// - While something is being dragged, every frame keeps the design's own
//   roads and refills them, one frame at a time, always the newest. Frames
//   that can't be reached in time are skipped, never queued.
// - When it's let go, or a setting changes, the same roads are refilled at
//   once so there is always an answer on screen. Then the search looks for
//   something better, on several workers side by side: a short look first,
//   then a long one.
// - A design already found is remembered, so undo brings back exactly what
//   was there.

import { useCallback, useEffect, useRef, useState } from "react";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput } from "@/engine/types";
import { sameLand } from "@/lib/land";
import { EngineLane, searchLanes } from "./engineLane";

export interface UseLiveLayoutOptions {
  boundary: BNGPolygon;
  entrance: BNGPoint | null;
  /** Everything but how hard to look, which is decided here. */
  inputs: Omit<EngineInputs, "quality" | "effort" | "startFrom">;
  isDragging: boolean;
  /** Somebody is looking closely at the design on screen. A better one waits until they've finished. */
  isLooking: boolean;
}

export interface UseLiveLayoutResult {
  output: EngineOutput | null;
  /** The question `output` answers, as `questionKey` writes it. For a moment after a change, that's still the last one. */
  answers: string;
  /** Only a first idea, for the map to show while the search gets going. Its figures aren't worth reading yet. */
  isRough: boolean;
  /** Nothing on screen yet answers the question being asked. */
  isComputing: boolean;
  /** What's showing has been worked out properly, not just filled in while something moved. */
  isProper: boolean;
  /** A good design is showing, and a better one is being looked for. */
  isImproving: boolean;
  error: string | null;
  /** After an error: ask the same question again. */
  retry: () => void;
}

export const questionKey = (boundary: BNGPolygon, entrance: BNGPoint | null, inputs: UseLiveLayoutOptions["inputs"]): string => JSON.stringify([boundary, entrance, { ...inputs, ground: inputs.ground?.key }]);
const NOTHING = { output: null, answers: "", isRough: false, isComputing: false, isProper: false, isImproving: false, error: null };

interface Asked {
  key: string;
  boundary: BNGPolygon;
  entrance: BNGPoint;
  inputs: UseLiveLayoutOptions["inputs"];
}
interface Shown extends Asked {
  output: EngineOutput;
}

/** Enough to beat the first idea on any site we've tested. The next look takes as long as people are happy to leave it. */
const SHORT = { tries: 1e6, timeBudgetMs: 900 };
const LONG = { tries: 1e6, timeBudgetMs: 9000 };
const REMEMBER = 30;

class Designer {
  private live = new EngineLane();
  private search = Array.from({ length: searchLanes() }, () => new EngineLane());
  private next: Asked | null = null;
  /** The design to follow while dragging: the last one shown with nothing held. */
  private anchor: Shown | null = null;
  private shown: Shown | null = null;
  /** What is being worked on now. Answers to anything older are ignored. */
  private current = "";
  private atRest = false;
  private known = new Map<string, { output: EngineOutput; finished: boolean }>();

  constructor(private tell: (s: Partial<Omit<UseLiveLayoutResult, "retry">>) => void) {
    this.live.warm();
    for (const lane of this.search) lane.warm();
  }

  private looking = false;
  private whenDone: (() => void)[] = [];
  look(on: boolean) {
    this.looking = on;
    if (!on) for (const go of this.whenDone.splice(0)) go();
  }

  close() {
    this.live.close();
    for (const lane of this.search) lane.close();
    this.current = "";
  }

  nothing() {
    this.halt();
    this.current = "";
    this.shown = this.anchor = this.next = null;
    this.tell(NOTHING);
  }

  private halt() {
    for (const lane of this.search) lane.stop();
  }

  private show(asked: Asked, output: EngineOutput) {
    this.shown = { ...asked, output };
    this.tell({ output, answers: asked.key });
  }

  private from(s: Shown | null, to: Asked): EngineInputs["startFrom"] {
    return s?.output.plan && s.output.metrics.totalUnits > 0 && sameLand(s.boundary, to.boundary)
      ? { plan: s.output.plan, boundary: s.boundary, entrance: s.entrance, arrangement: s.output.arrangement }
      : undefined;
  }

  // --- While something is held ---

  drag(asked: Asked) {
    if (asked.key === this.current && !this.atRest) return;
    this.atRest = false;
    this.halt();
    this.current = asked.key;
    this.next = asked;
    this.tell({ isImproving: false, isComputing: false, isProper: false });
    // A full solve from before the drag is no use now. A preview frame is quick, and worth showing.
    if (this.live.isBusy && !this.previewing) this.live.stop();
    this.pump();
  }

  private previewing = false;
  private pump() {
    if (this.live.isBusy || !this.next) return;
    const asked = this.next;
    this.next = null;
    this.previewing = true;
    const { boundary, entrance, inputs } = asked;
    this.live.run({ kind: "layout", boundary, entrance, inputs: { ...inputs, quality: "draft", startFrom: this.from(this.anchor, asked) } }).then(
      (output) => {
        this.previewing = false;
        this.show(asked, output);
        this.tell({ isRough: false, error: null });
        this.pump();
      },
      () => {
        this.previewing = false;
        this.pump();
      }
    );
  }

  // --- At rest ---

  async settle(asked: Asked, again = false): Promise<void> {
    if (asked.key === this.current && this.atRest) return;
    this.atRest = true;
    this.halt();
    this.next = null;
    if (this.live.isBusy) this.live.stop();
    this.previewing = false;
    this.current = asked.key;
    const stale = () => this.current !== asked.key;
    this.tell({ isProper: false });
    const { boundary, entrance, inputs } = asked;
    const settleOn = (output: EngineOutput, finished: boolean) => {
      this.show(asked, output);
      this.anchor = this.shown;
      this.known.delete(asked.key);
      this.known.set(asked.key, { output, finished });
      if (this.known.size > REMEMBER) this.known.delete(this.known.keys().next().value!);
      this.tell({ isRough: false, isComputing: false, isProper: true, isImproving: !finished, error: null });
    };

    try {
      const before = this.known.get(asked.key);
      if (before) {
        settleOn(before.output, before.finished);
        if (before.finished) return;
      }
      // Roads the user has set: one exact answer, no search.
      if (inputs.roadEnd) {
        this.tell({ isComputing: this.shown?.key !== asked.key });
        const output = await this.live.run({ kind: "layout", boundary, entrance, inputs });
        if (!stale()) settleOn(output, true);
        return;
      }

      // Something to look at straight away.
      if (!before && this.shown?.key !== asked.key) {
        const startFrom = this.from(this.shown, asked);
        if (!startFrom) this.tell({ isComputing: true });
        const output = await this.live.run({ kind: "layout", boundary, entrance, inputs: { ...inputs, quality: "draft", startFrom } });
        if (stale()) return;
        this.show(asked, output);
        this.tell(startFrom ? { isRough: false, isComputing: false } : { isRough: true });
      }
      this.tell({ isImproving: true, error: null });

      for (const effort of [SHORT, LONG]) {
        const startFrom = this.from(this.shown, asked);
        const found = await Promise.all(
          this.search.map((lane, i) => lane.run({ kind: "layout", boundary, entrance, inputs: { ...inputs, effort: { ...effort, seed: i + (effort === LONG ? this.search.length : 0) }, startFrom } }))
        );
        if (this.looking) await new Promise<void>((go) => this.whenDone.push(go));
        if (stale()) return;
        const best = found.reduce((a, b) => ((b.score ?? 0) > (a.score ?? 0) ? b : a));
        settleOn(best, effort === LONG);
      }
    } catch (e) {
      if (stale()) return;
      this.current = "";
      // A worker can fail for no fault of the site, such as the connection dropping while it loads.
      if (!again) return this.settle(asked, true);
      this.tell({ isComputing: false, isImproving: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
}

export function useLiveLayout({ boundary, entrance, inputs, isDragging, isLooking }: UseLiveLayoutOptions): UseLiveLayoutResult {
  const [state, setState] = useState<Omit<UseLiveLayoutResult, "retry">>(NOTHING);
  const designer = useRef<Designer | null>(null);
  useEffect(() => {
    const d = new Designer((s) => setState((was) => ({ ...was, ...s })));
    designer.current = d;
    return () => {
      d.close();
      designer.current = null;
    };
  }, []);

  useEffect(() => designer.current?.look(isLooking), [isLooking]);

  const last = useRef<Asked | null>(null);
  const retry = useCallback(() => {
    if (last.current) void designer.current?.settle(last.current, true);
  }, []);

  const isValid = boundary.length >= 3 && entrance !== null;
  useEffect(() => {
    const d = designer.current;
    if (!d) return;
    if (!isValid) return d.nothing();
    // The same question asked again, however it came about, needs no new answer.
    const asked: Asked = { key: questionKey(boundary, entrance, inputs), boundary, entrance, inputs };
    last.current = asked;
    if (isDragging) d.drag(asked);
    else void d.settle(asked);
  }, [isValid, boundary, entrance, inputs, isDragging]);

  return isValid ? { ...state, retry } : { ...NOTHING, retry };
}
