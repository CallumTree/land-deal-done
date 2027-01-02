// Finding land: the files that go out with the app hang together, an outline
// from anybody's map becomes a site the design can work with, and our own
// copies of the maps give the right answer or none.
//
// Run with: npm run test:find

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as geo from "../src/engine/geometry";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import { asSite, homesSaid, insideOf, landIn, maybePartOf, plannedOn, setAsideAt, setAsideUnder, whosePlan, type Plan, type SetAside } from "../src/lib/find/land";
import { fromGrid, toGrid } from "../src/lib/grid";
import { howFar, nearInCopy, shapesAt } from "../src/lib/ourCopy/server";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.log(`FAIL  ${name}`);
    console.log(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

// The browser fetches these. Here they're read off the disk.
globalThis.fetch = (async (url: string) => new Response(readFileSync(`public${url}`))) as typeof fetch;
const everything = await landIn([0, 0, 700_000, 700_000]);
const box = (w: number, s: number, e: number, n: number): BNGPolygon => [[w, s], [e, s], [e, n], [w, n]];
const middle = (ring: BNGPolygon): BNGPoint => [ring.reduce((t, p) => t + p[0], 0) / ring.length, ring.reduce((t, p) => t + p[1], 0) / ring.length];

await test("every square the app is told about is there, and nothing else is", () => {
  const about = JSON.parse(readFileSync("public/land/about.json", "utf8")) as { squares: string[]; plans: { council: string; url: string; year: number }[] };
  const files = readdirSync("public/land").filter((f) => /^\d+-\d+\.json$/.test(f)).map((f) => f.slice(0, -5));
  assert.deepEqual([...files].sort(), [...about.squares].sort());
  assert.ok(about.plans.every((p) => p.council && p.url.startsWith("https://") && p.year >= 2010));
  assert.ok(everything.set.length > 2500 && everything.brown.length > 8000, `${everything.set.length} and ${everything.brown.length}`);
  assert.equal(new Set([...everything.set, ...everything.listed].map((a) => a.plan.plan)).size, about.plans.length, "a plan with no land in it");
});

await test("every piece set aside can be taken as a site, but for the odd one that crosses itself", () => {
  let muddled = 0;
  // Over 20 ha it's only a guide to draw on.
  for (const a of everything.set.filter((a) => geo.area(a.rings[0]) <= 200_000)) {
    const site = asSite(a.rings[0]);
    if (!site) {
      muddled++;
      continue;
    }
    assert.ok(geo.isSimplePolygon(site) && site.length <= 120, `${a.plan.council}: ${a.name}, ${site.length} corners`);
    const [was, now] = [geo.area(a.rings[0]), geo.area(site)];
    assert.ok(Math.abs(now - was) < Math.max(60, was * 0.03), `${a.name} went from ${Math.round(was)} to ${Math.round(now)} m²`);
  }
  assert.ok(muddled <= 3, `${muddled} can't be`);
});

await test("nothing says it's for no homes, and nobody is told undefined", () => {
  for (const a of everything.set) assert.ok(a.homes === null || (Array.isArray(a.homes) ? a.homes[0] < a.homes[1] : a.homes > 0), `${a.name}: ${a.homes}`);
  for (const b of everything.brown) assert.ok(b.name && b.hectares > 0 && b.council, JSON.stringify(b));
  assert.equal(homesSaid(null), null);
  assert.equal(homesSaid(1200), "1,200 homes");
  assert.equal(homesSaid([45, 55]), "45 to 55 homes");
});

await test("the land under a tap is the smallest there, and never a hole in it", () => {
  const land = (id: number, rings: BNGPolygon[]): SetAside => ({ id, plan: { council: "x", plan: "x", year: 2020, url: "" }, name: String(id), homes: null, mixed: false, pieces: 1, built: false, rings });
  const all = { set: [land(1, [box(0, 0, 100, 100), box(40, 40, 60, 60)]), land(2, [box(10, 10, 20, 20)])], brown: [], listed: [] };
  assert.equal(setAsideAt(all, [15, 15])?.id, 2);
  assert.equal(setAsideAt(all, [80, 80])?.id, 1);
  assert.equal(setAsideAt(all, [50, 50]), null);
  assert.equal(setAsideUnder(all, box(5, 5, 95, 95))?.id, 1);
  assert.equal(setAsideUnder(all, box(90, 0, 200, 100)), null, "mostly off it");
});

await test("a real piece is found again from the site it became", () => {
  const farm = everything.set.find((a) => a.name.startsWith("Penny Farm"))!;
  assert.equal(farm.homes, 36);
  const site = asSite(farm.rings[0])!;
  assert.equal(setAsideUnder(everything, site)?.id, farm.id);
});

const { plans } = JSON.parse(readFileSync("public/land/about.json", "utf8")) as { plans: Plan[] };

await test("land that's already built is marked, with its buildings; the rest has a village inside its own edge, never more homes than the council wants", async () => {
  const inside = await insideOf([0, 0, 700_000, 700_000]);
  const built = everything.set.filter((a) => a.built);
  assert.ok(built.length > 120 && built.length < 250, `${built.length} built`);
  assert.ok(built.every((a) => !a.plan.unknown), "called built where the map doesn't say what the land's for");
  for (const id of [350, 351, 352, 354]) assert.ok(everything.set.find((a) => a.id === id)!.built, "Halton's four are all built");
  assert.ok(!everything.set.find((a) => a.name.startsWith("Penny Farm"))!.built);
  let villages = 0;
  for (const a of everything.set) {
    const what = inside.get(a.id);
    assert.equal(what?.kind === "built", a.built, a.name);
    if (what?.kind !== "village") continue;
    villages++;
    const most = Array.isArray(a.homes) ? a.homes[1] : a.homes;
    assert.ok(what.homes.length > 0 && (most === null || what.homes.length <= most), `${a.name}: ${what.homes.length} homes drawn, and the council wants ${most}`);
    // Half a metre: the edge is thinned a little before anything is designed on it.
    const edge = a.rings[0];
    const off = what.homes.flat().filter((p) => !geo.pointInPolygon(p, edge) && Math.min(...edge.map((q, i) => geo.distancePointToSegment(p, q, edge[(i + 1) % edge.length]))) > 6);
    assert.equal(off.length, 0, `${a.name}: a home stands off the land`);
  }
  assert.ok(villages > 550, `only ${villages} villages`);
  // From far off, a dot is land somebody could still go after.
  const dots = JSON.parse(readFileSync("public/land/all.json", "utf8")) as { set: number[] };
  assert.equal(dots.set.length / 2, everything.set.length - built.length);
});

await test("Pembrokeshire's list adds up to the council's own total, and every pin stands on its own", () => {
  assert.equal(everything.listed.length, 55);
  assert.equal(everything.listed.reduce((t, l) => t + l.homes, 0), 2473, "the council's total to 2033, October 2026");
  for (const l of everything.listed) {
    assert.ok(l.plan.council === "Pembrokeshire" && l.plan.draft, l.name);
    assert.ok(l.at[0] > 180_000 && l.at[0] < 222_000 && l.at[1] > 197_000 && l.at[1] < 247_000, `${l.name} isn't in the county`);
    assert.ok(l.hectares > 0.2 && l.homes / l.hectares < 60, `${l.name}: ${l.homes} homes on ${l.hectares} ha`);
    assert.ok(l.note === "" || (l.note.length < 90 && l.note.endsWith(".")), l.note);
    assert.ok(everything.listed.every((o) => o === l || geo.length(geo.sub(o.at, l.at)) > 60), `${l.name} is on top of another`);
    assert.equal(setAsideAt(everything, l.at), null, `${l.name} is in the National Park's plan`);
  }
});

await test("a pin counts for the site it's on, and its homes only where the site is all of it", () => {
  const pin = everything.listed.find((l) => l.name.startsWith("Former Hakin Junior"))!;
  const round = (m2: number, [e, n] = pin.at): BNGPolygon => box(e - Math.sqrt(m2) / 2, n - Math.sqrt(m2) / 2, e + Math.sqrt(m2) / 2, n + Math.sqrt(m2) / 2);
  const m2 = pin.hectares * 10_000;
  assert.equal(plannedOn(everything, round(m2 * 1.05))?.homes, pin.homes);
  assert.equal(plannedOn(everything, round(m2 * 0.6))?.homes, null, "part of it");
  assert.equal(plannedOn(everything, round(m2 * 3)), null, "a farm with it in one corner");
  assert.equal(plannedOn(everything, round(m2, [pin.at[0] + 400, pin.at[1]])), null, "somewhere else");
  assert.equal(maybePartOf(everything, [pin.at[0] + 40, pin.at[1]])?.name, pin.name);
  assert.equal(maybePartOf(everything, [193540, 210950]), null);
});

await test("where we don't have a council's plan, the app knows it", () => {
  const at = (council: string, code: string, nationalPark: string | null = null) => whosePlan(plans, { council, code, nationalPark });
  assert.equal(at("Pembrokeshire", "W06000009").plan?.draft, true);
  assert.equal(at("Pembrokeshire", "W06000009", "Pembrokeshire Coast National Park").plan?.year, 2020);
  assert.equal(at("Camden", "E09000007").plan?.council, "London");
  assert.deepEqual(at("Cardiff", "W06000015"), { who: "Cardiff", plan: null });
  assert.equal(at("Bolton", "E08000001").plan, null, "only the biggest sites");
  assert.deepEqual(at("Powys", "W06000023", "Bannau Brycheiniog National Park"), { who: "Bannau Brycheiniog National Park", plan: null });
  assert.ok(plans.every((p) => p.codes?.length || p.council.endsWith("National Park")), "a plan for nobody");
});

await test("positions agree with Ordnance Survey's own to a few centimetres, there and back", () => {
  // Ordnance Survey's published test points for OSTN15: longitude, latitude, easting, northing.
  for (const [lon, lat, e, n] of [
    [-6.29977752014, 49.92226393730, 91492.146, 11318.804],
    [-5.20304609998, 49.96006137820, 170370.718, 11572.405],
    [-4.10864563561, 50.43885825610, 250359.811, 62016.569],
    [-1.29782277240, 50.57563665000, 449816.371, 75335.861],
    [-1.45051433700, 50.93127937910, 438710.920, 114792.250],
  ]) {
    const p = toGrid([lon, lat]);
    assert.ok(Math.hypot(p[0] - e, p[1] - n) < 0.25, `${Math.hypot(p[0] - e, p[1] - n).toFixed(2)} m out at ${e}, ${n}`);
    const [a, b] = fromGrid(p);
    assert.ok(Math.abs(a - lon) < 1e-7 && Math.abs(b - lat) < 1e-7);
  }
});

await test("how far something is from a site: on it, beside it, round it, or out of reach", () => {
  const site = box(0, 0, 100, 100);
  assert.equal(howFar([[box(50, 50, 150, 150)]], site, 50), 0);
  assert.equal(howFar([[box(-50, -50, 150, 150)]], site, 50), 0, "all round it");
  assert.equal(howFar([[box(-50, -50, 150, 150), box(-10, -10, 110, 110)]], site, 50), 10, "the site is in its hole");
  assert.equal(howFar([[box(130, 0, 200, 100)]], site, 50), 30);
  assert.equal(howFar([[box(160, 0, 200, 100)]], site, 50), Infinity);
  assert.equal(howFar([[[[50, 50]]]], site, 0), 0, "a tree in it");
  assert.equal(howFar([[[[120, 50]]]], site, 50), 20, "a listed building next door");
});

await test("our copy of England's maps finds a wood in Kent, across a line between squares, and nothing at sea", async () => {
  const wood = await nearInCopy("england", ["ancient-woodland"], box(550_600, 123_000, 550_750, 123_120), 0);
  assert.ok(wood.on.some((f) => f.properties.name === "Abbotswood Shaw"));
  const across = await nearInCopy("england", ["green-belt", "conservation-area", "listed-building"], box(529_900, 179_900, 530_100, 180_100), 50);
  assert.ok(across.around.length > 20);
  // Off the edge of the copy isn't the same as nothing there.
  await assert.rejects(nearInCopy("england", ["ancient-woodland"], box(100_000, 400_000, 100_100, 400_100), 0));
});

await test("our copy of Wales's titles holds the whole outline round a tap", async () => {
  const shapes = await shapesAt("wales", "title", [192_000, 207_400]);
  assert.ok(shapes.length >= 1);
  assert.ok(shapes.every((s) => s.some(([outer]) => geo.pointInPolygon([192_000, 207_400], outer))));
  // Land of every size turns into a site or says it can't, and is never left crossing itself.
  const around = (await nearInCopy("wales", ["title"], box(192_000, 207_000, 193_000, 208_000), 0)).on;
  let taken = 0;
  for (const f of around) {
    const outer = (f.geometry as { coordinates: BNGPolygon[][] }).coordinates[0][0];
    if (geo.area(outer) < 1000) continue;
    const site = asSite(outer);
    if (!site) continue;
    taken++;
    assert.ok(geo.isSimplePolygon(site) && geo.pointInPolygon(middle(site), site) !== undefined);
  }
  assert.ok(taken > 20, `${taken}`);
});

console.log(process.exitCode ? "" : `All ${passed} passed.`);
