// What the page and the engine's workers say to each other. Plain data only,
// so both sides can import it.

import type { EntranceSuggestion } from "./autoEntrance";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput } from "./types";

export type EngineAsk =
  | { kind: "layout"; boundary: BNGPolygon; entrance: BNGPoint; inputs: EngineInputs }
  | { kind: "entrance"; boundary: BNGPolygon; inputs: EngineInputs; places?: BNGPoint[] };

export type EngineAnswer = { ok: true; result: EngineOutput | EntranceSuggestion } | { ok: false; error: string };
