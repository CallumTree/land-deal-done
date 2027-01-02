// Would an architect be happy with it? Lays out fields councils have set
// aside, for the council's own number of homes, and measures two things:
// how much land ends up belonging to nobody, and whether the number is met.
// Then the one scheme where we know how many a real architect put on the same
// land, with the same homes: asked for that many, is the land used up? The
// pass marks are in
// .claude/skills/uk-housing-layout/SKILL.md.
//
//   npm run report:architect            about 10 minutes
//   npm run report:architect -- 1/2     half of them, so two can run side by side
//   npm run report:architect -- quick   one in six

import { readFileSync } from "node:fs";
import { suggestEntrance } from "../src/engine/autoEntrance";
import { clipToSite } from "../src/engine/clip";
import * as geo from "../src/engine/geometry";
import { unusedLandPercent } from "../src/engine/landUse";
import type { BNGPoint, BNGPolygon, EngineInputs } from "../src/engine/types";
import { asSite, landIn } from "../src/lib/find/land";
import { findDesign } from "../src/lib/search";
import { APPROVED_SCHEMES } from "./approved-schemes";
import { oneThread } from "./crew";
import { checkInvariants } from "./invariants";

const [LEFTOVER_MOST, NEAR_ENOUGH, THIN_M] = [10, 0.95, 5];
const [part, parts] = process.argv[2] === "quick" ? [1, 6] : (process.argv[2] ?? "1/1").split("/").map(Number);
// Choosing the way in goes by the clock. Stopped, it looks as hard as it ever would, so every run gives the same answer.
performance.now = () => 0;
globalThis.fetch = (async (url: string) => new Response(readFileSync(`public${url}`))) as typeof fetch;

async function design(site: BNGPolygon, entrance: BNGPoint, inputs: EngineInputs) {
  // Six times slower than this machine, like an old phone.
  const out = await findDesign(oneThread(site, entrance, inputs, { slow: 6 }), null, () => {});
  const areaOf = (shapes: BNGPolygon[]) => shapes.reduce((sum, s) => sum + geo.area(s), 0);
  // A green is somebody's, and so is land kept clear, such as the ground round a tree. A thin strip called a green isn't.
  const isThin = (g: BNGPolygon) => geo.area(g) / Math.max(...g.map((p, i) => geo.length(geo.sub(p, g[(i + 1) % g.length])))) < THIN_M;
  const keptClear = (clipToSite((inputs.restrictions ?? []).map((r) => r.polygon), site) ?? []).map(([outer]) => outer);
  const onPurpose = areaOf([...(out.layout.greensBng ?? []).filter((g) => !isThin(g)), ...keptClear]);
  return {
    homes: out.metrics.totalUnits,
    leftover: Math.max(0, Math.round((unusedLandPercent(out.layout, site) ?? 100) - (100 * onPurpose) / geo.area(site))),
    broken: checkInvariants(out, site, entrance, inputs).filter((c) => !c.pass).length,
  };
}

const { set } = await landIn([0, 0, 700_000, 700_000]);
const fields = set
  .filter((a) => !a.built && typeof a.homes === "number" && a.pieces === 1 && !a.mixed && a.rings.length === 1)
  .map((a) => ({ id: a.id, name: a.name, code: a.plan.codes?.[0] ?? "pembrokeshire", site: asSite(a.rings[0]), want: a.homes as number, ha: geo.area(a.rings[0]) / 10_000 }))
  .filter((a) => a.ha > 0.3 && a.ha < 5);

let broken = 0;
for (const [label, from, to] of [["Few homes (8 to 20 a hectare)", 8, 20], ["Many homes (30 to 45 a hectare)", 30, 45]] as const) {
  const mine = fields.filter((f) => f.want / f.ha >= from && f.want / f.ha < to).sort((a, b) => a.id - b.id).filter((_, i) => i % parts === part - 1);
  const count = { tidy: 0, met: 0 };
  const nobodys: number[] = [];
  for (const { name, code, site, want, ha } of mine) {
    if (!site) continue;
    // No roads looked up, so this is about the layout and not about the way in.
    const inputs: EngineInputs = { scheme: "likely", localAuthority: code === "W06000009" ? "pembrokeshire" : code, roadsOutside: [], aim: { homes: want } };
    const got = await design(site, suggestEntrance(site, inputs).entrance, inputs);
    broken += got.broken;
    nobodys.push(got.leftover);
    if (got.leftover < LEFTOVER_MOST) count.tidy++;
    if (got.homes >= want * NEAR_ENOUGH) count.met++;
    console.log(`  ${name.slice(0, 44).padEnd(44)} ${ha.toFixed(2)} ha  wants ${String(want).padStart(3)}  got ${String(got.homes).padStart(3)}  nobody's ${String(got.leftover).padStart(2)}%${got.broken ? `  BROKEN ${got.broken}` : ""}`);
  }
  console.log(`${label}: ${count.tidy} of ${mine.length} leave under ${LEFTOVER_MOST}% to nobody (the middle one ${nobodys.sort((a, b) => a - b)[nobodys.length >> 1]}%), ${count.met} of ${mine.length} reach the council's number or come within 5%\n`);
}

if (part === 1) {
  const real = APPROVED_SCHEMES.find((s) => s.id.startsWith("nant"))!;
  const at = JSON.parse(readFileSync(`test-sites/${real.id}.json`, "utf8"));
  // Without the corner past the hedge, the drainage and the flats: how it was traced is in BLIND-TEST-nant-y-dderwen.md.
  const land = JSON.parse(readFileSync("test-sites/source/nant-y-dderwen/usable-land.json", "utf8"))["hedge+drainage+flats"].ring;
  const homes = Object.values(real.mix).reduce((a, b) => a + b, 0);
  const got = await design(land, at.entranceBng, { ...at.inputs, mix: real.mix, aim: { homes } });
  broken += got.broken;
  console.log(`Nant y Dderwen, the land, the homes and the number its architect had: ${got.homes} of ${homes}, ${got.leftover}% nobody's`);
}
console.log(`checker failures ${broken}`);
process.exit(broken === 0 ? 0 : 1);
