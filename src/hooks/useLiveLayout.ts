"use client";

// Keeps the layout on screen in step with the land and the settings.
//
// - While something is being dragged, every frame keeps the design's own
//   roads and refills them, one frame at a time, always the newest. Frames
//   that can't be reached in time are skipped, never queued.
// - When it's let go, or a setting changes, the same roads are refilled at
//   once so there is always an answer on screen. Then several workers look
//   for something better side by side (src/lib/search.ts).
// - A design already found is remembered, so undo brings back exactly what
//   was there.

import { useCallback, useEffect, useRef, useState } from "react";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, RoadPlan } from "@/engine/types";
import { runsThrough } from "@/engine/userRoads";
import { sameLand } from "@/lib/land";
import { ADDING, findDesign, FULL_LOOK, onThese, orders, type Crew, type Effort } from "@/lib/search";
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
  /** The best design that keeps `keep` as it is and adds to it. null when something else came first. */
  addTo: (keep: RoadPlan, inputs: UseLiveLayoutOptions["inputs"]) => Promise<EngineOutput | null>;
  /** The designs for the same land with other settings, without touching what's on screen. null when something else came first. */
  lookAside: (inputs: UseLiveLayoutOptions["inputs"]) => Promise<EngineOutput | null>;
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
  /** Only a first idea. Nothing may be built on it. */
  isRough?: boolean;
}

const MAP_BACK_MS = 800;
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

  constructor(private tell: (s: Partial<Omit<UseLiveLayoutResult, "retry" | "addTo" | "lookAside">>) => void) {
    this.live.warm();
    for (const lane of this.search) lane.warm();
  }

  /** Somebody is looking closely at what's on screen. The newest design waits here until they've finished. */
  private looking = false;
  private waiting: (() => void) | null = null;
  look(on: boolean) {
    this.looking = on;
    if (on) return;
    // The map is on its way back to where it was. A new design landing on top of that would make it stumble.
    setTimeout(() => {
      if (this.looking) return;
      this.waiting?.();
      this.waiting = null;
    }, MAP_BACK_MS);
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
    this.adding++;
    this.overtaken?.();
    this.overtaken = null;
  }

  private show(asked: Asked, output: EngineOutput, isRough = false) {
    this.shown = { ...asked, output, isRough };
    this.tell({ output, answers: asked.key });
  }

  private from(s: Shown | null, to: Asked): EngineInputs["startFrom"] {
    return s?.output.plan && !s.isRough && s.output.metrics.totalUnits > 0 && sameLand(s.boundary, to.boundary)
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
    const startFrom = this.from(this.anchor, asked);
    // Moved before there was any design to move: what comes back is another first idea.
    const isRough = !startFrom && !this.anchor && !inputs.roadEnd;
    this.live.run({ kind: "layout", boundary, entrance, inputs: { ...inputs, quality: "draft", startFrom } }).then(
      (output) => {
        this.previewing = false;
        this.show(asked, output, isRough);
        this.tell({ isRough, error: null });
        this.pump();
      },
      () => {
        this.previewing = false;
        this.pump();
      }
    );
  }

  /**
   * The answer to another question, without showing it: the best that can be done by adding to somebody's roads, or the
   * designs for this land with no number to aim for. null when it's overtaken by something else. Only once what's on
   * screen has settled: it borrows the searchers, who have nothing to do then.
   */
  private adding = 0;
  async aside(asked: Asked, how: Effort): Promise<EngineOutput | null> {
    const { current } = this;
    const turn = ++this.adding;
    const stale = () => this.current !== current || this.adding !== turn;
    const over = new Promise<null>((go) => (this.overtaken = () => go(null)));
    const { keep } = asked.inputs;
    const joined = !keep?.secondEntrance || runsThrough(keep.sideRoads ?? []);
    // Nothing on screen changes until it's done, so there's nobody to tell about the ones on the way.
    return Promise.race([over, findDesign(this.crew(asked, stale), joined ? (keep ?? null) : null, () => {}, how)]);
  }
  private overtaken: (() => void) | null = null;

  // --- At rest ---

  /** Everyone who can work on a question. Once it's stale nobody starts anything more on it. */
  private crew({ boundary, entrance, inputs }: Asked, stale: () => boolean): Crew {
    const never = new Promise<never>(() => {});
    return {
      scouts: this.search.length,
      look: (nth, round, most, start) => (stale() ? never : this.search[nth].run({ kind: "look", boundary, entrance, inputs: orders(inputs, nth, round, this.search.length), most, start })),
      polish: (nth, most, best) => (stale() ? never : this.search[nth].run({ kind: "polish", most, best })),
      fill: async (plan) => {
        while (!stale()) {
          if (this.live.isBusy) await this.live.done;
          else return this.live.run({ kind: "layout", boundary, entrance, inputs: { ...onThese(inputs, plan), quality: "draft" } });
        }
        return never;
      },
      finish: async (plan, by) => {
        // The spare first, because the others are about to be sent out looking.
        const lanes = by === "spare" ? [this.live] : [this.live, ...this.search];
        while (!stale()) {
          const free = lanes.find((lane) => !lane.isBusy);
          if (!free) await Promise.race(lanes.map((lane) => lane.done));
          else return free.run({ kind: "finish", boundary, entrance, inputs, plans: plan ? [plan] : [] });
        }
        return never;
      },
    };
  }

  async settle(asked: Asked, again = false): Promise<void> {
    if (asked.key === this.current && this.atRest) return;
    this.atRest = true;
    this.halt();
    this.next = null;
    if (this.live.isBusy) this.live.stop();
    this.previewing = false;
    this.waiting = null;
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
    const whenLookedAt = (go: () => void) => {
      if (this.looking) this.waiting = go;
      else go();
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

      // Something to look at straight away: the roads already there, or a first idea.
      const follow = this.from(this.shown, asked);
      if (!before && this.shown?.key !== asked.key) {
        if (!follow) this.tell({ isComputing: true });
        const first = this.live.run({ kind: "layout", boundary, entrance, inputs: { ...inputs, quality: "draft", startFrom: follow } }).then((output) => {
          if (stale() || this.shown?.key === asked.key) return;
          this.show(asked, output, !follow);
          this.tell(follow ? { isRough: false, isComputing: false } : { isRough: true });
        });
        // The search carries on from roads that are already there. A first idea is only something to look at, so it needn't wait.
        if (follow) await first;
        else first.catch(() => {});
        if (stale()) return;
      }
      this.tell({ isImproving: true, error: null });

      const start = follow && this.shown!.output.metrics.totalUnits > 0 ? (this.shown!.output.plan ?? null) : null;
      const found = await findDesign(this.crew(asked, stale), start, (output) => {
        if (!stale()) whenLookedAt(() => settleOn(output, false));
      });
      if (!stale()) whenLookedAt(() => settleOn(found, true));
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
  const [state, setState] = useState<Omit<UseLiveLayoutResult, "retry" | "addTo" | "lookAside">>(NOTHING);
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

  const addTo = useCallback(async (keep: RoadPlan, inputs: UseLiveLayoutOptions["inputs"]) => {
    const now = last.current;
    return now && designer.current ? designer.current.aside({ ...now, inputs: { ...inputs, keep } }, ADDING) : null;
  }, []);
  const lookAside = useCallback(async (inputs: UseLiveLayoutOptions["inputs"]) => {
    const now = last.current;
    return now && designer.current ? designer.current.aside({ ...now, inputs }, FULL_LOOK) : null;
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

  return { ...(isValid ? state : NOTHING), retry, addTo, lookAside };
}
