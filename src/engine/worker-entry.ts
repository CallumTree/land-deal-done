/// <reference lib="webworker" />
// Runs inside the worker, off the page's own thread. Everything it calls is
// plain engine code: this is only the glue.

import { suggestEntrance } from "./autoEntrance";
import type { Pausing } from "./designer";
import { finishLayout, generateLayout, scoutLayouts, type LayoutScout } from "./generateLayout";
import type { BNGPoint, BNGPolygon } from "./types";
import type { EngineAnswer, EngineMessage } from "./workerProtocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const answer = (a: EngineAnswer) => ctx.postMessage(a);
/** Lets a message that has come in be read. */
const pause = () => new Promise<void>((go) => setTimeout(go, 0));

/** Keeps what it has found, to polish later. */
let scout: LayoutScout | null = null;
/** The newest message. Work on anything older is dropped. */
let newest = 0;

/** Null if it was called off. */
async function unlessStopped<T>(id: number, work: Pausing<T>): Promise<T | null> {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
    await pause();
    if (id !== newest) return null;
  }
}

ctx.onmessage = async ({ data: { id, ask } }: MessageEvent<EngineMessage>) => {
  newest = id;
  if (!ask) return;
  try {
    if (ask.kind === "look" || ask.kind === "polish") {
      if (ask.kind === "look") scout = scoutLayouts(ask.boundary, ask.entrance, ask.inputs);
      if (!scout) throw new Error("The search lost its place");
      const result = await unlessStopped(id, ask.kind === "look" ? scout.look(ask.most, ask.start) : scout.polish(ask.most, ask.best));
      if (result) answer({ id, ok: true, result });
    } else if (ask.kind === "entrance") answer({ id, ok: true, result: suggestEntrance(ask.boundary, ask.inputs, ask.places, ask.nearly) });
    else if (ask.kind === "finish") answer({ id, ok: true, result: finishLayout(ask.boundary, ask.entrance, ask.inputs, ask.plans) });
    else answer({ id, ok: true, result: generateLayout(ask.boundary, ask.entrance, ask.inputs) });
  } catch (e) {
    answer({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};

/**
 * The browser runs new code slowly until it has seen it run for a while: the
 * first half second of a cold search finds about a third as much. So a new
 * worker practises on a plain field until it's given something to do.
 */
const PRACTICE_MS = 1500;
const FIELD: BNGPolygon = [[200000, 200000], [200130, 200000], [200130, 200110], [200000, 200110]];
const WAY_IN: BNGPoint = [200065, 200000];
async function practise() {
  const until = performance.now() + PRACTICE_MS;
  while (performance.now() < until) {
    const leaders = await unlessStopped(0, scoutLayouts(FIELD, WAY_IN, { effort: { tries: 1e6, timeBudgetMs: 1 } }).look({ looks: 400, ms: 500 }, null));
    if (!leaders?.[0]) return;
    generateLayout(FIELD, WAY_IN, { ...leaders[0].plan, quality: "draft" });
    await pause();
    if (newest > 0) return;
    finishLayout(FIELD, WAY_IN, {}, [leaders[0].plan]);
  }
}
void practise();
