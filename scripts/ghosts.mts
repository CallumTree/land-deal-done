// The ghost villages on land councils have set aside: what our engine really
// draws there for the council's own number of homes, worked out beforehand.
// How to run it is at the top of scripts/land-seen.py, which goes first.
//
// Each comes in off a real road where one reaches the land. What the app
// looks up once somebody takes a piece of land (flooding, slopes, pipes)
// isn't in it, so the design they get can differ.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as geo from "../src/engine/geometry";
import { suggestEntrance } from "../src/engine/autoEntrance";
import { bayLine } from "../src/engine/turningBay";
import type { BNGPoint, BNGPolygon, EngineInputs } from "../src/engine/types";
import { asSite, landIn, type SetAside } from "../src/lib/find/land";
import { roadsBeside, waysInBesides } from "../src/lib/roads/besideRoad";
import { findDesign } from "../src/lib/search";
import { usualDensity } from "../src/rules/localHomes";
import { oneThread } from "./crew";

/** Past this the land is a new district, not one design, and only its edge is drawn. */
const MOST_HA = 12;
const SQUARE_M = 20_000;
const OUT = "public/ghosts";

type Seen = Record<string, { built?: BNGPolygon[]; roads?: BNGPolygon[][] }>;
interface Village {
  roads: BNGPoint[][];
  homes: BNGPolygon[];
}

const [from, job] = process.argv.slice(2);
const seen = JSON.parse(readFileSync(from, "utf8")) as Seen;
globalThis.fetch = (async (url: string) => new Response(readFileSync(`public${url}`))) as typeof fetch;
const { set } = await landIn([0, 0, 700_000, 700_000]);
const haOf = (a: SetAside) => geo.area(a.rings[0]) / 10_000;
const open = set.filter((a) => seen[a.id]?.roads && haOf(a) <= MOST_HA);

/** The council's number, or its share of it where the land's in several pieces. Where it gives none, what homes here usually come to. */
function homesFor(a: SetAside, code: string): number {
  const ha = haOf(a);
  const said = Array.isArray(a.homes) ? a.homes[1] : a.homes;
  if (said === null) return Math.round(ha * (usualDensity(code)?.[1] ?? 30));
  if (a.pieces === 1) return said;
  const all = set.filter((o) => o.plan === a.plan && o.name === a.name).reduce((sum, o) => sum + haOf(o), 0);
  return Math.round((said * ha) / all);
}

async function village(a: SetAside): Promise<Village | null> {
  const site = asSite(a.rings[0]);
  if (!site) return null;
  const code = a.plan.codes?.[0] ?? "pembrokeshire";
  const beside = roadsBeside(site, seen[a.id].roads!);
  const keepOff = a.rings.slice(1).flatMap((hole) => [asSite(hole)].filter((h) => h !== null));
  const inputs: EngineInputs = {
    scheme: "likely",
    localAuthority: code === "W06000009" ? "pembrokeshire" : code,
    roadsOutside: beside.streets,
    aim: { homes: Math.max(1, homesFor(a, code)) },
    restrictions: keepOff.map((polygon) => ({ polygon, label: "Not part of this land", hardness: "hard", reason: "choice", bars: "everything" })),
  };
  const { entrance } = suggestEntrance(site, inputs, beside.waysIn, beside.nearly);
  const others = waysInBesides(entrance, beside);
  const { layout } = await findDesign(oneThread(site, entrance, { ...inputs, ...(others.length > 0 && { otherWaysIn: others }) }, { slow: 6, scouts: 2 }), null, () => {});
  if (layout.plots.length === 0) return null;
  return {
    roads: [...layout.roads.map((r) => r.centerlineBng), ...(layout.turningHeadsBng ?? []).map((bay) => bayLine(bay))],
    homes: layout.plots.map((p) => p.footprintBng),
  };
}

const partFile = (n: number | string) => `${from}.part${n}`;
if (job !== "write") {
  const [part, parts] = job.split("/").map(Number);
  // What's been done already is kept, so it can be stopped and started.
  const done: Record<string, Village | null> = existsSync(partFile(part)) ? JSON.parse(readFileSync(partFile(part), "utf8")) : {};
  const mine = open.filter((_, i) => i % parts === part - 1);
  for (const [n, a] of mine.entries()) {
    if (a.id in done) continue;
    const t = Date.now();
    done[a.id] = await village(a);
    writeFileSync(partFile(part), JSON.stringify(done));
    console.log(`${n + 1}/${mine.length}  ${a.plan.council}, ${a.name}: wants ${a.homes}, ${haOf(a).toFixed(1)} ha, drew ${done[a.id]?.homes.length ?? 0}, ${Date.now() - t} ms`);
  }
} else {
  const all: Record<string, Village | null> = {};
  for (let n = 1; existsSync(partFile(n)); n++) Object.assign(all, JSON.parse(readFileSync(partFile(n), "utf8")));
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT);
  const count = { built: 0, drawn: 0, squares: 0 };
  const counted = new Set<number>();
  for (const file of readdirSync("public/land").filter((f) => /^\d+-\d+\.json$/.test(f))) {
    const [e0, n0] = file.slice(0, -5).split("-").map((v) => Number(v) * SQUARE_M);
    /** Tenths of a metre, each as the step from the last, as in public/land. */
    const steps = (points: BNGPoint[], start: [number, number] = [0, 0]) => {
      let [x, y] = start;
      return points.flatMap(([e, n]) => {
        const [nx, ny] = [Math.round((e - e0) * 10), Math.round((n - n0) * 10)];
        const step = [nx - x, ny - y];
        [x, y] = [nx, ny];
        return step;
      });
    };
    const here: Record<string, { b: number[][] } | { r: number[][]; h: number[] }> = {};
    for (const { i } of (JSON.parse(readFileSync(`public/land/${file}`, "utf8")) as { set: { i: number }[] }).set) {
      if (seen[i]?.built) here[i] = { b: seen[i].built.map((ring) => steps(ring)) };
      // Three corners of each home: the fourth follows from them.
      else if (all[i]) here[i] = { r: all[i].roads.map((r) => steps(r)), h: steps(all[i].homes.flatMap((h) => h.slice(0, 3))) };
      else continue;
      if (!counted.has(i)) count[seen[i]?.built ? "built" : "drawn"]++;
      counted.add(i);
    }
    // An empty one where there was nothing to draw: the app asks wherever a plan says what its land is for.
    if (!(await landIn([e0 + 1, n0 + 1, e0 + SQUARE_M - 1, n0 + SQUARE_M - 1])).set.some((a) => !a.plan.unknown)) continue;
    writeFileSync(`${OUT}/${file}`, JSON.stringify(here));
    count.squares++;
  }
  console.log(count);
}
process.exit(0);
