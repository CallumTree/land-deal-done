"use client";

import type { EntranceSuggestion } from "@/engine/autoEntrance";
import type { Scouted } from "@/engine/generateLayout";
import type { EngineOutput } from "@/engine/types";
import type { EngineAnswer, EngineAsk, EngineMessage } from "@/engine/workerProtocol";

/**
 * One engine worker, one job at a time. Looking is called off by asking.
 * Nothing else can be interrupted, so stopping that means ending the worker,
 * and a fresh one is started at once so the next job never waits for it to load.
 */
export class EngineLane {
  private worker: Worker | null = null;
  private busy: EngineAsk["kind"] | null = null;
  private id = 0;
  /** When the job in hand is finished with, one way or another. */
  done: Promise<void> = Promise.resolve();

  get isBusy() {
    return this.busy !== null;
  }

  warm() {
    if (!this.worker) {
      this.worker = new Worker(new URL("../engine/worker-entry.ts", import.meta.url));
      // Failed to load while nobody was waiting on it: the next job starts another.
      this.worker.onerror = () => this.close();
    }
    return this.worker;
  }

  private send(ask: EngineAsk | null) {
    this.warm().postMessage({ id: ++this.id, ask } satisfies EngineMessage);
    return this.id;
  }

  /** Never settles if the job is stopped. */
  run(ask: Extract<EngineAsk, { kind: "layout" | "finish" }>): Promise<EngineOutput>;
  run(ask: Extract<EngineAsk, { kind: "look" | "polish" }>): Promise<Scouted>;
  run(ask: Extract<EngineAsk, { kind: "entrance" }>): Promise<EntranceSuggestion>;
  run(ask: EngineAsk): Promise<EngineOutput | EntranceSuggestion | Scouted> {
    this.stop();
    const worker = this.warm();
    this.busy = ask.kind;
    const answer = new Promise<EngineOutput | EntranceSuggestion | Scouted>((resolve, reject) => {
      const id = this.id + 1;
      worker.onmessage = ({ data }: MessageEvent<EngineAnswer>) => {
        if (data.id !== id) return;
        this.busy = null;
        if (data.ok) resolve(data.result);
        else reject(new Error(data.error));
      };
      worker.onerror = (e) => {
        this.busy = null;
        this.close();
        reject(new Error(e.message || "The layout engine stopped"));
      };
      this.send(ask);
    });
    this.done = answer.then(
      () => {},
      () => {}
    );
    return answer;
  }

  stop() {
    if (!this.busy) return;
    if ((this.busy === "look" || this.busy === "polish") && this.worker) {
      this.busy = null;
      // One that fails later has nobody waiting on it.
      this.worker.onerror = () => this.close();
      this.send(null);
      return;
    }
    this.close();
    this.warm();
  }

  close() {
    if (this.worker) {
      // One stopped while still loading reports an error later on. By then
      // another has taken its place, and that one must be left alone.
      this.worker.onmessage = this.worker.onerror = null;
      this.worker.terminate();
    }
    this.worker = null;
    this.busy = null;
  }
}

/** How many searches can run side by side and leave the page itself a core or two. */
export function searchLanes(): number {
  const cores = typeof navigator === "undefined" ? 2 : (navigator.hardwareConcurrency ?? 2);
  return Math.max(1, Math.min(4, Math.floor(cores / 2)));
}
