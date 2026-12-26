// Pipes the user has drawn across the site. Homes keep clear of them;
// roads, drives and gardens can cross.

import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon, Restriction } from "@/engine/types";

export type PipeKind = "sewer" | "main";
/** Packed by position in a share link: append only. */
export const PIPE_KINDS: readonly PipeKind[] = ["sewer", "main"];

export interface Pipe {
  kind: PipeKind;
  line: BNGPoint[];
}

/**
 * How far homes stay from the middle of a pipe, each side. Welsh Water's own
 * figures for the 12-home scheme at Sageston (a 225mm foul sewer and a water
 * main). Bigger or deeper pipes need more, so the owner has the last word.
 */
export const CLEAR_M: Record<PipeKind, number> = { sewer: 3.5, main: 4.5 };
export const PIPE_NAME: Record<PipeKind, string> = { sewer: "Sewer", main: "Water main" };

/** The strip along a pipe, one piece for each straight run. The pieces overlap at bends, so no corner is missed. */
export function clearStrips({ kind, line }: Pipe): BNGPolygon[] {
  const m = CLEAR_M[kind];
  return line.slice(1).flatMap((b, i) => {
    const a = line[i];
    const long = geo.length(geo.sub(b, a));
    if (long < 0.05) return [];
    const u = geo.scale(geo.sub(b, a), 1 / long);
    const along = geo.scale(u, m);
    const across: BNGPoint = [-u[1] * m, u[0] * m];
    const [from, to] = [geo.sub(a, along), geo.add(b, along)];
    return [[geo.add(from, geo.scale(across, -1)), geo.add(to, geo.scale(across, -1)), geo.add(to, across), geo.add(from, across)] as BNGPolygon];
  });
}

export const pipeRestrictions = (pipes: Pipe[]): Restriction[] =>
  pipes.flatMap((p) => clearStrips(p).map((polygon) => ({ polygon, label: `No homes here: ${PIPE_NAME[p.kind].toLowerCase()}`, hardness: "hard" as const, reason: "policy" as const, bars: "buildings" as const, source: "Dŵr Cymru Welsh Water, Sageston 2026" })));

export const pipeLengthM = ({ line }: Pipe) => line.slice(1).reduce((sum, p, i) => sum + geo.length(geo.sub(p, line[i])), 0);
