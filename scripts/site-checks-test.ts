// What the app says about a piece of land, from recorded map answers, and
// the two things it works out for itself: the strip along a pipe and the
// view out of the way in. Runs offline.
//
// Run with: npm run test:site-checks

import assert from "node:assert/strict";
import { generateLayout, geo } from "../src/engine";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import { CLEAR_M, clearStrips, pipeRestrictions, type Pipe } from "../src/lib/pipes";
import { builtShare, treesOver, wildlifeFindings, wildlifeOn } from "../src/lib/nature/look";
import type { Nature } from "../src/lib/nature/types";
import { entranceView } from "../src/lib/roads/entranceView";
import type { Building } from "../src/lib/roads/types";
import { zonesOn } from "../src/lib/siteLayers/server/flood";
import { sorted } from "../src/lib/siteLayers/server/floodEngland";
import { CHECK_IDS, type Hit, type SiteChecks } from "../src/lib/siteChecks/types";
import { findings, flooding, keepOffLand, notChecked, standingOn, type Finding } from "../src/lib/siteChecks/what";
import { shapeOf, titlesOn } from "../src/lib/siteChecks/titles";
import { coverOf, inEnglish } from "../src/lib/siteChecks/server/wfs";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.log(`FAIL  ${name}`);
    console.log(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}
const SITE: BNGPolygon = [[1000, 1000], [1100, 1000], [1100, 1080], [1000, 1080]];
const hit = (id: Hit["id"], more: Partial<Hit> = {}): Hit => ({ id, onSite: true, withinM: 0, names: [], ...more });
const checks = (hits: Hit[], nation: SiteChecks["nation"] = "W"): SiteChecks => ({ status: "ok", nation, hits, clear: [], failed: [] });

test("places with a Welsh and an English name are given in English, whichever comes first", () => {
  for (const [given, shown] of [
    ["Arfordir Penfro / Pembrokeshire Coast", "Pembrokeshire Coast"],
    ["Arfordir Saundersfoot - Telpyn / Saundersfoot -  Telpyn Coast", "Saundersfoot -  Telpyn Coast"],
    ["Pembrokeshire Marine / Sir Benfro Forol                 ", "Pembrokeshire Marine"],
    ["BRYNIAU CLWYD A DYFFRYN DYFRDWY/CLWYDIAN RANGE AND DEE VALLEY", "CLWYDIAN RANGE AND DEE VALLEY"],
    ["Cynffig / Kenfig", "Kenfig"],
    ["Kenfig / Cynffig", "Kenfig"],
    ["River Wye / Afon Gwy (Wales)", "River Wye"],
    ["Afon Teifi", "Afon Teifi"],
    ["", ""],
  ])
    assert.equal(inEnglish(given), shown);
});

test("buildings on the land are counted, homes apart from barns, and a neighbour's clipped by the line isn't", () => {
  const house = (x: number, y: number, home = true) => ({ outline: [[x, y], [x + 8, y], [x + 8, y + 8], [x, y + 8]] as BNGPolygon, home });
  assert.equal(standingOn(SITE, []), null);
  assert.equal(standingOn(SITE, [house(1096, 1010), house(1200, 1000)]), null, "half in, half out and next door");
  const say = (...b: ReturnType<typeof house>[]) => findings(checks([standingOn(SITE, b)!]))[0];
  assert.match(say(house(1010, 1010), house(1030, 1010), house(1050, 1010, false)).means, /^3 buildings already stand on this land, 2 of them homes\. The layout is drawn over them/);
  assert.match(say(house(1010, 1010)).means, /^A building already stands on this land, and it’s a home\. The layout is drawn over it/);
  const barn = say(house(1010, 1010, false));
  assert.ok(!barn.couldStop && /^A building already stands on this land\. /.test(barn.means));
  assert.ok(say(house(1010, 1010)).couldStop);
});

/** The most words anything found on the land gets (Callum, 30 Dec 2026: "there's just so much nonsense to read through"). If one won't fit, make it plainer, not the limit bigger. */
function assertShort(f: Finding) {
  for (const [said, most] of [[f.means, 34], [f.needs ?? "", 24], [f.cost ?? "", 16]] as const) assert.ok(said.split(/\s+/).length <= most, `${f.id} takes ${said.split(/\s+/).length} words, and the most is ${most}: ${said}`);
}

test("everything the maps can find is explained, in every nation, on the site and near it", () => {
  for (const nation of ["W", "E", "S"] as const) {
    for (const id of CHECK_IDS) {
      if (id === "flooding" || id === "trees" || id === "bats" || id === "newts") continue;
      for (const onSite of [true, false]) {
        const [f] = findings(checks([hit(id, { onSite, withinM: onSite ? 0 : 250, grade: id === "radon" ? "10 to 30%" : "2" })], nation));
        assert.ok(f && f.means.length > 20 && f.source.url.startsWith("https://"), id);
        assertShort(f);
        assert.ok(!/undefined|null|NaN/.test(JSON.stringify(f)), `${id}: ${f.means}`);
      }
    }
    assert.ok(notChecked(nation).length >= 5);
  }
});

test("worst comes first, and nitrogen is a job to sort, with a way through, not a stop sign", () => {
  const found = findings(checks([hit("radon", { grade: "10 to 30%" }), hit("water-source", { grade: "1" }), hit("nitrogen", { names: ["Milford Haven Inner"] })]));
  assert.deepEqual(found.map((f) => f.id), ["nitrogen", "water-source", "radon"]);
  assert.deepEqual(found.map((f) => f.couldStop), [false, false, false]);
  assert.match(found[0].means, /Milford Haven Inner/);
  assert.match(found[1].means, /inner zone/);
  assert.match(found[2].means, /full protection/);
});

test("titles are counted by how much of the land they hold", () => {
  const box = (w: number, s: number, e: number, n: number): BNGPolygon => [[w, s], [e, s], [e, n], [w, n]];
  const site = box(0, 0, 100, 100);
  assert.deepEqual(titlesOn(site, [[[box(-50, -50, 200, 200)]]]), { titles: 1, unregisteredPct: 0 });
  // The neighbour's garden is clipped by a metre, and doesn't count.
  assert.deepEqual(titlesOn(site, [[[box(0, 0, 100, 100)]], [[box(99, 0, 140, 100)]]]), { titles: 1, unregisteredPct: 0 });
  assert.equal(titlesOn(site, [[[box(0, 0, 60, 100)]], [[box(60, 0, 100, 100)]]]).titles, 2);
  const holed = titlesOn(site, [[[box(0, 0, 100, 100), box(20, 20, 80, 80)]]]);
  assert.ok(holed.titles === 1 && Math.abs(holed.unregisteredPct - 41) < 3);
  assert.deepEqual(titlesOn(site, []), { titles: 0, unregisteredPct: 100 });
  const [piece] = shapeOf("MULTIPOLYGON (((-1.2 52.7, -1.199 52.7, -1.199 52.701, -1.2 52.7), (-1.1996 52.7001, -1.1994 52.7001, -1.1994 52.7002, -1.1996 52.7001)))");
  assert.equal(piece.length, 2);
  assert.ok(Math.abs(piece[0][0][0] - 454100) < 200 && Math.abs(piece[0][0][1] - 311600) < 600);
});

test("who owns the land is said by how many titles it's in", () => {
  const say = (grade: string) => findings(checks([hit("titles", { grade })]))[0];
  assert.match(say("3,0").means, /^3 titles, so there may be more than one owner\.$/);
  assert.match(say("2,31").means, /And about 30% isn’t registered/);
  assert.match(say("1,40").means, /^One title, but about 40% isn’t registered/);
  assert.match(say("0,100").means, /^Not registered/);
  assert.ok(!say("3,0").couldStop && /£7 a copy/.test(say("3,0").needs!));
});

test("old coal workings are a job for a ground engineer, and the money for them is never pretended", () => {
  const [f] = findings(checks([hit("coal")]));
  assert.ok(!f.couldStop && /isn’t in the costs/.test(f.means) && /coal mining risk assessment/i.test(f.needs!));
  assert.ok(notChecked("W").some((n) => /pipelines/.test(n.what) && n.url?.startsWith("https://www.hse.gov.uk/")));
});

test("radon is only raised where homes need protecting", () => {
  assert.equal(findings(checks([hit("radon", { grade: "1 to 3%" })])).length, 0);
  assert.match(findings(checks([hit("radon", { grade: "5 to 10%" })]))[0].means, /basic protection/);
});

test("the design keeps off woodland and the 15m round it, and not off a mere nitrogen catchment", () => {
  const wood = { properties: {}, geometry: { type: "Polygon", coordinates: [[[1090, 1020], [1130, 1020], [1130, 1060], [1090, 1060], [1090, 1020]]] } };
  const cover = coverOf([wood], SITE, 15);
  const land = keepOffLand([hit("ancient-woodland", { cover }), hit("nitrogen", { cover })]);
  const covers = (p: BNGPoint) => land.some((z) => geo.pointInPolygon(p, z.polygon));
  assert.ok(covers([1095, 1040]) && covers([1076, 1040]) && !covers([1073, 1040]));
  assert.equal(land.length, cover.length);
  const { layout } = generateLayout(SITE, [1010, 1000], { localAuthority: "pembrokeshire", restrictions: land, quality: "full", roadsOutside: [] });
  assert.ok(layout.plots.length > 0);
  for (const p of layout.plots) for (const z of land) assert.ok(!geo.convexPolygonsOverlap(p.plotBng, z.polygon), `${p.id} is in the wood's margin`);
});

test("a wood beside the land isn't hatched or kept off where it doesn't reach", () => {
  // In the corner of the box round an L-shaped field, a long way from the field itself.
  const field: BNGPolygon = [[1000, 1000], [1200, 1000], [1200, 1040], [1040, 1040], [1040, 1200], [1000, 1200]];
  const wood = (x: number) => ({ properties: {}, geometry: { type: "Polygon", coordinates: [[[x, 1150], [x + 30, 1150], [x + 30, 1190], [x, 1190], [x, 1150]]] } });
  assert.deepEqual(coverOf([wood(1150)], field, 15), []);
  assert.ok(coverOf([wood(1050)], field, 15).length > 0, "the 15m round it still counts");
});

const PIPE: Pipe = { kind: "sewer", line: [[1000, 1030], [1060, 1034], [1100, 1070]] };
test("the strip along a pipe reaches the whole distance each side, bends included", () => {
  const strips = clearStrips(PIPE);
  assert.equal(strips.length, 2);
  for (const [i, b] of PIPE.line.slice(1).entries()) {
    const a = PIPE.line[i];
    for (let t = 0; t <= 1; t += 0.05) {
      for (let turn = 0; turn < 6.28; turn += 0.2) {
        const p: BNGPoint = [a[0] + (b[0] - a[0]) * t + Math.cos(turn) * (CLEAR_M.sewer - 0.05), a[1] + (b[1] - a[1]) * t + Math.sin(turn) * (CLEAR_M.sewer - 0.05)];
        assert.ok(strips.some((s) => geo.pointInPolygon(p, s)), `missed ${p}`);
      }
    }
  }
});

test("homes keep clear of a pipe, and still fit", () => {
  const { layout } = generateLayout(SITE, [1050, 1000], { localAuthority: "pembrokeshire", restrictions: pipeRestrictions([PIPE]), garages: true, quality: "full", roadsOutside: [] });
  assert.ok(layout.plots.length >= 4, `${layout.plots.length} homes`);
  for (const p of layout.plots) {
    for (const wall of [p.footprintBng, ...(p.garageBng ? [p.garageBng] : [])]) {
      const gap = Math.min(...PIPE.line.slice(1).map((b, i) => geo.minDistanceBetweenPolygons(wall, [PIPE.line[i], b, b])));
      assert.ok(gap >= CLEAR_M.sewer - 0.01, `${p.id} is ${gap.toFixed(2)}m from the sewer`);
    }
  }
});

// A road 6m wide along the south of the site, 1m off the red line.
const road = (x0: number, x1: number): BNGPolygon[] => [[[x0, 993], [x1, 993], [x1, 999], [x0, 999]]];
test("a way in at the middle of a long straight side sees all the way both ways", () => {
  const v = entranceView([1050, 1000], [[900, 1000], [1200, 1000], [1200, 1080], [900, 1080]], [road(800, 1300)])!;
  assert.ok(v.leftM >= 79 && v.rightM >= 79 && v.suitsMph === 37, JSON.stringify(v));
});

test("next door's land cuts the view short, on the side it's on", () => {
  // 6m from the corner. Past it a pavement's width is highway, and the line of sight needs more than that beyond 36m.
  const v = entranceView([1006, 1000], SITE, [road(800, 1300)])!;
  // Facing the road, which is south, left is along the site and right is past next door.
  assert.ok(v.leftM >= 79 && v.rightM >= 30 && v.rightM <= 40 && v.suitsMph === 20, JSON.stringify(v));
});

test("a wide verge in front of the site is taken to carry on past it", () => {
  const v = entranceView([1006, 1000], SITE, [[[[800, 990], [1300, 990], [1300, 996], [800, 996]]]])!;
  assert.ok(v.rightM >= 79, JSON.stringify(v));
});

test("a wall of somebody else's land 1m from the kerb blocks a corner entrance", () => {
  // The site is a finger 8m wide reaching a road that bends away round next door.
  const finger: BNGPolygon = [[1000, 1000], [1008, 1000], [1008, 1060], [1000, 1060]];
  const bend: BNGPolygon[] = [[[1000, 999], [1008, 999], [1030, 1012], [1033, 1007], [1010, 993], [998, 993], [975, 1007], [978, 1012]]];
  const v = entranceView([1004, 1000], finger, [bend])!;
  assert.ok(v.leftM < 25 && v.rightM < 25 && v.suitsMph === null, JSON.stringify(v));
});

test("a side road opposite the walk along the kerb doesn't end the view", () => {
  const withGap: BNGPolygon[][] = [road(800, 1060), [[[1060, 993], [1072, 993], [1072, 1000], [1068, 1040], [1064, 1040], [1060, 1000]]], road(1072, 1300)];
  const v = entranceView([1050, 1000], [[900, 1000], [1058, 1000], [1058, 1080], [900, 1080]], withGap)!;
  assert.ok(v.leftM >= 43, JSON.stringify(v));
});

test("no road by the way in, no claim about the view", () => {
  assert.equal(entranceView([1050, 1000], SITE, [[[[800, 960], [1300, 960], [1300, 966], [800, 966]]]]), null);
});

test("Wales's flood zones are told in the same words as the rest", () => {
  assert.equal(flooding("W", []), null);
  const z = (source: "rivers" | "sea" | "surface", zone: 2 | 3, percent: number, keptOff = false) => ({ source, zone, percent, keptOff });
  const rain = flooding("W", [z("surface", 3, 2), z("surface", 2, 4)])!;
  assert.ok(!rain.couldStop && /^2% of the site is in flood zone 3 from rain/.test(rain.means) && /assessment/.test(rain.needs!));
  const river = flooding("W", [z("rivers", 3, 20, true), z("surface", 2, 4)])!;
  [rain, river].forEach(assertShort);
  assert.ok(river.couldStop && /^20%.*zone 3 from rivers, .*lower risk from rain.*keeps off it/.test(river.means));
  // Gibbas Way: a sliver of sea flooding the design already avoids. Nitrogen is what got it refused.
  assert.ok(!flooding("W", [z("sea", 3, 1, true)])!.couldStop);
  const letOn = flooding("W", [z("sea", 3, 0.4, false)])!;
  assert.ok(letOn.couldStop && /^Under 1%.*let homes onto it/.test(letOn.means));
});

test("England's are held to England's rule: safer land first, not never", () => {
  const river = flooding("E", [{ source: "rivers", zone: 3, percent: 40, keptOff: true }])!;
  assert.ok(river.couldStop && /only allowed in zone 3 when nowhere safer will do/.test(river.means) && !/Wales/.test(JSON.stringify(river)));
  const edge = flooding("E", [{ source: "sea", zone: 2, percent: 5, keptOff: false }])!;
  assert.ok(!edge.couldStop && /nowhere safer nearby/.test(edge.means));
});

test("England's flood shapes: no land is counted twice", () => {
  const at = (w: number, e: number) => [[[w, 900], [e, 900], [e, 1200], [w, 1200], [w, 900]]];
  const shape = (flood_zone: string, flood_source: string, ...coordinates: number[][][][]) => ({ properties: { flood_zone, flood_source }, geometry: { type: "MultiPolygon", coordinates } });
  const { zones, anyPct } = zonesOn(SITE, sorted([shape("FZ2", "river", at(900, 1050)), shape("FZ3", "river", at(900, 1020)), shape("FZ3", "sea", at(900, 1030)), shape("FZ2", "sea", at(1080, 1300))], SITE));
  assert.deepEqual(Object.fromEntries(zones.map((z) => [z.id, Math.round(z.percent)])), { "rivers-3": 20, "rivers-2": 20, "sea-3": 10, "sea-2": 20 });
  assert.equal(Math.round(anyPct), 70);
  assert.deepEqual(sorted([], SITE), { rivers: { 2: [], 3: [] }, sea: { 2: [], 3: [] } });
});

const box = (w: number, s: number, across: number, up = across): BNGPolygon => [[w, s], [w + across, s], [w + across, s + up], [w, s + up]];
const nature = (n: Partial<Nature>): Nature => ({ status: "ok", hedges: [], trees: [], woods: [], ponds: [], ...n });
const said = (n: Partial<Nature>, buildings: Building[] = []) => {
  const { found, clear } = wildlifeFindings(wildlifeOn(SITE, nature(n), buildings), "W");
  found.forEach(assertShort);
  return { ids: found.map((f) => f.id), clear, means: found.map((f) => f.means).join(" ") };
};

test("bare land: nothing said about bats or newts but that they're unlikely", () => {
  assert.deepEqual(said({}), { ids: [], clear: ["trees", "bats", "newts"], means: "" });
});

test("only the hedge beside the site counts, not the rest of it down the lane", () => {
  const w = wildlifeOn(SITE, nature({ hedges: [[[700, 1083], [1400, 1083]]] }), []);
  assert.ok(Math.abs(w.hedgeM - 119) < 4, `${w.hedgeM} m`);
  assert.match(said({ hedges: [[[700, 1083], [1400, 1083]]] }).means, /^About 120 m of hedge on or beside the site/);
  assert.deepEqual(said({ hedges: [[[700, 1200], [1400, 1200]]] }).ids, []);
});

test("a wood on the land is said first and could stop it; a hedge the red line clips isn't a wood", () => {
  const [all, some, edge] = [box(900, 900, 400), box(1000, 1000, 100, 12), box(1000, 1000, 100, 2)];
  assert.equal(Math.round(treesOver(SITE, [[all]])), 100);
  assert.ok(Math.abs(treesOver(SITE, [[some]]) - (100 * 1200) / geo.area(SITE)) < 2);
  assert.ok(treesOver(SITE, [[all, box(1010, 1010, 60)]]) < 100, "a clearing isn't under trees");
  const find = (nation: "W" | "E" | "S", ...woods: BNGPolygon[][]) => wildlifeFindings(wildlifeOn(SITE, nature({ woods }), []), nation).found.find((f) => f.id === "trees");
  assert.ok(find("W", [all])!.couldStop && /trees over nearly all of the site.*three planted for every one lost/.test(find("W", [all])!.means));
  assert.ok(!/Wales/.test(find("E", [all])!.means) && !/Wales/.test(find("S", [all])!.means));
  assert.equal(find("W", [some])!.couldStop, false);
  assert.equal(find("W", [edge]), undefined);
});

test("an old barn on the land brings bats in; next door's doesn't, and neither does a new house", () => {
  const barn = (at: BNGPolygon, more: Partial<Building> = { farm: true }): Building => ({ outline: at, home: false, ...more });
  assert.deepEqual(said({}, [barn(box(1040, 1040, 12))]).ids, ["bats"]);
  assert.deepEqual(said({}, [barn(box(1120, 1040, 12))]).ids, []);
  assert.deepEqual(said({}, [barn(box(1040, 1040, 12), { home: true })]).ids, []);
});

test("a pond counts to 500 m in the country, and only close by in a town", () => {
  assert.match(said({ ponds: [box(1300, 1040, 10)] }).means, /There’s a pond within 500 m, the nearest about 200 m away/);
  assert.deepEqual(said({ ponds: [box(1650, 1040, 10)] }).ids, []);
  assert.match(said({ ponds: [box(1050, 1040, 10), box(1300, 1040, 10)] }).means, /There are 2 ponds within 500 m, one of them on the site/);
  const town = [box(905, 905, 290, 40), box(905, 1100, 290, 40)].map((outline): Building => ({ outline, home: true }));
  assert.ok(builtShare(SITE, town) > 0.2);
  assert.deepEqual(said({ ponds: [box(1300, 1040, 10)] }, town).ids, []);
  // A pool among the streets is no use to a newt that can't get here from it.
  assert.deepEqual(said({ ponds: [box(1160, 1040, 10)] }, town).ids, []);
  assert.deepEqual(said({ ponds: [box(1160, 1040, 10)], trees: [box(1130, 1040, 8)] }, town).ids, ["newts"]);
  assert.deepEqual(said({ ponds: [box(1050, 1040, 10)] }, town).ids, ["newts"]);
});

console.log(`\n${passed} passed`);
