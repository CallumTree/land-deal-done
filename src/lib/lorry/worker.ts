/// <reference lib="webworker" />
// Off the page's own thread: a big site takes a second or two.

import type { LayoutResult } from "@/engine/types";
import { roundsOf } from "./drive";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = ({ data }: MessageEvent<LayoutResult>) => ctx.postMessage(roundsOf(data));
