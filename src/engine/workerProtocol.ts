// What the page and the engine's workers say to each other. Plain data only,
// so both sides can import it.

import type { EntranceSuggestion } from "./autoEntrance";
import type { Enough } from "./designer";
import type { Scouted } from "./generateLayout";
import type { BNGPoint, BNGPolygon, EngineInputs, EngineOutput, RoadPlan } from "./types";

export type EngineAsk =
  | { kind: "layout"; boundary: BNGPolygon; entrance: BNGPoint; inputs: EngineInputs }
  /** Look for good roads on this site, or polish the best that any worker has found on the one it has. */
  | { kind: "look"; boundary: BNGPolygon; entrance: BNGPoint; inputs: EngineInputs; most: Enough; start: RoadPlan | null }
  | { kind: "polish"; most: Enough; best: RoadPlan[] }
  /** Work these roads out in full. */
  | { kind: "finish"; boundary: BNGPolygon; entrance: BNGPoint; inputs: EngineInputs; plans: RoadPlan[] }
  | { kind: "entrance"; boundary: BNGPolygon; inputs: EngineInputs; places?: BNGPoint[]; nearly?: BNGPoint[] };

/** Every message has a number and its answer has the same one, so an answer nobody wants any more is easy to spot. No `ask`: stop looking. */
export interface EngineMessage {
  id: number;
  ask: EngineAsk | null;
}
export type EngineAnswer = { id: number } & ({ ok: true; result: EngineOutput | EntranceSuggestion | Scouted } | { ok: false; error: string });
