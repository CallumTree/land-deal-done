/// <reference lib="webworker" />
// Runs inside the worker, off the page's own thread. Everything it calls is
// plain engine code: this is only the glue.

import { suggestEntrance } from "./autoEntrance";
import { generateLayout } from "./generateLayout";
import type { EngineAnswer, EngineAsk } from "./workerProtocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = ({ data: ask }: MessageEvent<EngineAsk>) => {
  let answer: EngineAnswer;
  try {
    answer = { ok: true, result: ask.kind === "layout" ? generateLayout(ask.boundary, ask.entrance, ask.inputs) : suggestEntrance(ask.boundary, ask.inputs, ask.places) };
  } catch (e) {
    answer = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  ctx.postMessage(answer);
};
