import type { Verdict } from "@/ui/controls";
import { plural } from "@/ui/format";
import type { Round } from "./drive";
import { MOVES_ALLOWED } from "./lorry";

export interface LorryResult {
  verdict: Verdict;
  /** For a list: "3 moves". */
  figure: string;
  say: string;
}

export const verdictOf = (moves: number | null): Verdict => (moves === null ? "fail" : moves <= MOVES_ALLOWED ? "pass" : "warn");

/** How a bin lorry got on, in a few words. */
export function lorryResult(rounds: Round[]): LorryResult {
  const stops = rounds.flatMap((r) => r.stops);
  if (stops.length === 0) return { verdict: "pass", figure: "No turning", say: "A bin lorry never has to turn round: the roads join up, or are short enough to back out of" };
  const stuck = stops.filter((s) => s.moves === null).length;
  const places = (n: number) => (stops.length === 1 ? "here" : n === stops.length ? "at every dead end" : `at ${n} of ${stops.length} dead ends`);
  if (stuck > 0) return { verdict: "fail", figure: "Can’t turn", say: `A bin lorry can’t turn round ${places(stuck)}` };
  const most = Math.max(...stops.map((s) => s.moves!));
  const slow = stops.filter((s) => s.moves! > MOVES_ALLOWED).length;
  if (slow > 0) return { verdict: "warn", figure: `${most} moves`, say: `It gets round, but takes ${most} moves ${places(slow)}. Many councils want ${MOVES_ALLOWED} or fewer` };
  return { verdict: "pass", figure: plural(most, "move"), say: `A bin lorry gets in, round and out, turning in ${plural(most, "move")}` };
}
