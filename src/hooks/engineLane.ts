"use client";

import type { EntranceSuggestion } from "@/engine/autoEntrance";
import type { EngineOutput } from "@/engine/types";
import type { EngineAnswer, EngineAsk } from "@/engine/workerProtocol";

/**
 * One engine worker, one job at a time. The engine can't be interrupted, so
 * stopping a job means ending its worker; a fresh one is started at once so
 * the next job never waits for it to load.
 */
export class EngineLane {
  private worker: Worker | null = null;
  private busy = false;

  get isBusy() {
    return this.busy;
  }

  warm() {
    if (!this.worker) {
      this.worker = new Worker(new URL("../engine/worker-entry.ts", import.meta.url));
      // Failed to load while nobody was waiting on it: the next job starts another.
      this.worker.onerror = () => this.close();
    }
    return this.worker;
  }

  /** Never settles if the job is stopped. */
  run(ask: Extract<EngineAsk, { kind: "layout" }>): Promise<EngineOutput>;
  run(ask: Extract<EngineAsk, { kind: "entrance" }>): Promise<EntranceSuggestion>;
  run(ask: EngineAsk): Promise<EngineOutput | EntranceSuggestion> {
    this.stop();
    const worker = this.warm();
    this.busy = true;
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<EngineAnswer>) => {
        this.busy = false;
        if (data.ok) resolve(data.result);
        else reject(new Error(data.error));
      };
      worker.onerror = (e) => {
        this.busy = false;
        this.close();
        reject(new Error(e.message || "The layout engine stopped"));
      };
      worker.postMessage(ask);
    });
  }

  stop() {
    if (!this.busy) return;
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
    this.busy = false;
  }
}

/** How many searches can run side by side and leave the page itself a core or two. */
export function searchLanes(): number {
  const cores = typeof navigator === "undefined" ? 2 : (navigator.hardwareConcurrency ?? 2);
  return Math.max(1, Math.min(4, Math.floor(cores / 2)));
}
