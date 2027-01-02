// Share link / auto-save test: a shared link must reproduce the sender's
// home count EXACTLY, flood-zone switches included, and every older link
// format must still decode.
//
// Runs offline: the flood zones come from a recorded /api/site-layers
// response (test-sites/site-layers/haverfordwest-riverside.json), and
// the engine inputs are built by the same siteEngineInputs() the live
// page uses, so this checks what a recipient's browser would really run.
//
// Run with: npm run test:share-link   (exits 1 on any failure)

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generateLayout, suggestEntrance } from "../src/engine";
import type { BNGPoint, BNGPolygon } from "../src/engine/types";
import {
  DEFAULT_MONEY,
  decodeHashToSiteState,
  decodeStoredSiteState,
  encodeSiteStateToHash,
  encodeStoredSiteState,
  quantizePoint,
  type SiteState,
} from "../src/lib/siteState";
import { aimOf, roadsToShare, siteEngineInputs } from "../src/lib/siteEngineInputs";
import type { SiteLayers } from "../src/lib/siteLayers/types";

const recorded = JSON.parse(readFileSync(join(process.cwd(), "test-sites/site-layers/haverfordwest-riverside.json"), "utf8")) as {
  boundary: BNGPolygon;
  response: SiteLayers;
};
const zones = recorded.response.flood.zones;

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

function b64url(s: string): string {
  return Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Runs the engine exactly as a browser holding `state` would, once its site layers have loaded. */
function homes(state: SiteState) {
  assert.ok(state.entrance, "state must carry an entrance (share links pin it)");
  const inputs = siteEngineInputs(state, zones);
  return generateLayout(state.boundary, state.entrance, { ...inputs, quality: "full" });
}

// The sender, built the way the UI builds it: raw float map clicks,
// snapped as they're placed (quantizePoint), then the auto-suggested
// entrance, also snapped, which the share link pins.
const rawClicks: BNGPoint[] = [
  [195220.0371, 215840.0449],
  [195339.9612, 215840.0123],
  [195340.0388, 215929.9551],
  [195219.9617, 215930.0302],
];
function senderState(floodOverrides: SiteState["floodOverrides"]): SiteState {
  const base: SiteState = {
    boundary: rawClicks.map(quantizePoint),
    entrance: null,
    mixMode: "council",
    sizeMix: { Small: 1, Medium: 1, Large: 1, XL: 1 },
    bungalows: 0,
    garages: false,
    faceRoad: true,
    money: DEFAULT_MONEY,
    restrictions: [
      {
        polygon: [[195230.04, 215900.01], [195245.02, 215900.03], [195245.01, 215915.04], [195230.03, 215915.02]].map((p) => quantizePoint(p as BNGPoint)),
        label: "No homes here",
        hardness: "hard",
        reason: "choice",
        bars: "buildings",
      },
    ],
    pipes: [{ kind: "sewer", line: [[195225, 215850], [195300.1, 215860.2], [195335, 215900]] }],
    floodOverrides,
    roadEnd: null,
    roadBend: null,
    sideRoads: [],
    secondEntrance: null,
    aim: null,
  };
  const inputs = siteEngineInputs(base, zones);
  const suggested = suggestEntrance(base.boundary, { ...inputs, quality: "full" });
  return { ...base, entrance: quantizePoint(suggested.entrance) };
}

// Homes facing the road outside: left to where real roads are, taken on the user's word, or never.
test("a link keeps whether homes face the road outside", () => {
  for (const faceRoad of [null, true, false]) assert.equal(decodeHashToSiteState(encodeSiteStateToHash({ ...senderState({}), faceRoad }))?.faceRoad, faceRoad);
});

test("homes only face a road that's known to be there, or that the user says is", () => {
  const state = senderState({});
  const street: [BNGPoint, BNGPoint] = [[195220, 215840], [195340, 215840]];
  assert.deepEqual(siteEngineInputs({ ...state, faceRoad: null }, []).roadsOutside, []);
  assert.deepEqual(siteEngineInputs({ ...state, faceRoad: null }, [], [street]).roadsOutside, [street]);
  assert.equal(siteEngineInputs({ ...state, faceRoad: true }, [], []).roadsOutside, undefined);
  assert.equal(siteEngineInputs({ ...state, faceRoad: false }, [], [street]).faceExistingRoad, false);
});

// Rivers Zone 3 opened to homes, Rivers Zone 2 and surface water blocked:
// every kind of override, both directions.
const OVERRIDES = { "rivers-3": false, "rivers-2": true, "surface-2": true } as const;

test("a link round-trips the sender's state exactly, flood switches included", () => {
  const sender = senderState(OVERRIDES);
  assert.deepStrictEqual(decodeHashToSiteState(encodeSiteStateToHash(sender)), sender);
});

test("auto-save round-trips the sender's state exactly, flood switches included", () => {
  const sender = senderState(OVERRIDES);
  assert.deepStrictEqual(decodeStoredSiteState(encodeStoredSiteState(sender)), sender);
});

test("a shared link reproduces the sender's home count and layout exactly", () => {
  // As the Share button does it: the link carries the design on screen, so
  // it can't matter how fast either device is.
  const sender = senderState(OVERRIDES);
  const a = homes(sender);
  assert.ok(a.plan);
  const recipient = decodeHashToSiteState(encodeSiteStateToHash({ ...sender, ...roadsToShare(sender, a.plan) }));
  assert.ok(recipient);
  const b = homes(recipient);
  assert.equal(b.metrics.totalUnits, a.metrics.totalUnits);
  assert.equal(JSON.stringify(b.layout), JSON.stringify(a.layout));
  console.log(`      sender ${a.metrics.totalUnits} homes, recipient ${b.metrics.totalUnits} homes`);
});

test("the switches matter: same site on default switches gives a different count (so the test above isn't vacuous)", () => {
  const withOverrides = homes(senderState(OVERRIDES)).metrics.totalUnits;
  const defaults = homes(senderState({})).metrics.totalUnits;
  assert.notEqual(withOverrides, defaults);
  console.log(`      overrides ${withOverrides} homes vs defaults ${defaults} homes`);
});

test("unsnapped coordinates are why points are snapped: the link stores 0.1m", () => {
  const unsnapped: SiteState = { ...senderState(OVERRIDES), boundary: rawClicks };
  const decoded = decodeHashToSiteState(encodeSiteStateToHash(unsnapped));
  assert.ok(decoded);
  assert.notDeepStrictEqual(decoded.boundary, rawClicks);
  assert.deepStrictEqual(decoded.boundary, rawClicks.map(quantizePoint));
});

const V1_PAYLOAD = [1, 0, 0, 1, 1, 1, 0, 4, 1952200, 2158400, 1200, 0, 0, 900, -1200, 0, 600, 0];

// --- v6: a road dragged into place ---

test("a dragged road survives the link and the auto-save, and gives the same homes", () => {
  const base = senderState(OVERRIDES);
  const auto = homes(base);
  const sender: SiteState = { ...base, entrance: quantizePoint([195300.04, 215840]), roadEnd: quantizePoint([195290.06, 215921.03]) };
  const recipient = decodeHashToSiteState(encodeSiteStateToHash(sender));
  assert.deepStrictEqual(recipient, sender);
  assert.deepStrictEqual(decodeStoredSiteState(encodeStoredSiteState(sender)), sender);
  const a = homes(sender);
  const b = homes(recipient!);
  assert.ok(a.metrics.totalUnits > 0, a.metrics.zeroHomesReason ?? "");
  assert.deepStrictEqual(a.layout.roads[0].centerlineBng, [sender.entrance, sender.roadEnd]);
  assert.equal(JSON.stringify(b.layout), JSON.stringify(a.layout));
  assert.notEqual(JSON.stringify(a.layout), JSON.stringify(auto.layout));
  console.log(`      sender ${a.metrics.totalUnits} homes, recipient ${b.metrics.totalUnits} homes`);
});

test("a real v5 link (flood switches, no road) decodes with no road", () => {
  const s = decodeHashToSiteState(b64url(JSON.stringify([-1, 5, ...V1_PAYLOAD, 0, 1, 0, 0])));
  assert.ok(s);
  assert.deepStrictEqual(s.floodOverrides, { "rivers-3": false });
  assert.equal(s.roadEnd, null);
});

test("a v5-era auto-save decodes with no road", () => {
  const s = decodeStoredSiteState(JSON.stringify([...V1_PAYLOAD, 0, 0]));
  assert.ok(s);
  assert.equal(s.roadEnd, null);
});

test("a cut-off v6 road is rejected, not misread", () => {
  assert.equal(decodeHashToSiteState(b64url(JSON.stringify([-1, 6, ...V1_PAYLOAD, 0, 0, 1, 500]))), null);
});

// --- v7: bends and side roads ---

test("a bend and side roads survive the link and the auto-save, and give the same homes", () => {
  const sender: SiteState = {
    ...senderState(OVERRIDES),
    entrance: [195280, 215840],
    roadEnd: [195280, 215925],
    roadBend: [195285.3, 215880.1],
    sideRoads: [
      { from: 0, at: 0.612, end: [195335, 215892.4] },
      { from: 0, at: 0.6, end: [195225.1, 215890], bend: [195255, 215893.2] },
    ],
  };
  const recipient = decodeHashToSiteState(encodeSiteStateToHash(sender));
  assert.deepStrictEqual(recipient, sender);
  assert.deepStrictEqual(decodeStoredSiteState(encodeStoredSiteState(sender)), sender);
  const a = homes(sender);
  assert.equal(a.layout.roads.length, 3);
  assert.ok(a.metrics.totalUnits > 0, a.metrics.zeroHomesReason ?? "");
  assert.equal(JSON.stringify(homes(recipient!).layout), JSON.stringify(a.layout));
});

// --- v16: how many homes it aims for ---
test("a link keeps the number of homes it was designed for", () => {
  for (const aim of [null, "off", { homes: 30, spare: 4 }] as const) {
    const sender = { ...senderState({}), aim };
    assert.deepEqual(decodeHashToSiteState(encodeSiteStateToHash(sender)), sender);
    assert.deepEqual(decodeStoredSiteState(encodeStoredSiteState(sender)), sender);
  }
});

test("a link from before there was a number never picks one up", () => {
  const packed = JSON.parse(Buffer.from(encodeSiteStateToHash({ ...senderState({}), aim: null }), "base64url").toString()) as number[];
  const old = [packed[0], 15, ...packed.slice(2, -1)];
  assert.equal(decodeHashToSiteState(Buffer.from(JSON.stringify(old)).toString("base64url"))?.aim, "off");
});

test("a shared design keeps the council's number, and its spare plots stay spare", () => {
  const sender = senderState({});
  const aim = { homes: 3 };
  const inputs = { ...siteEngineInputs(sender, [], [], [], null, undefined, aim), quality: "full" as const };
  const a = generateLayout(sender.boundary, sender.entrance!, inputs);
  assert.equal(a.metrics.totalUnits, 3);
  const sent: SiteState = { ...sender, ...roadsToShare(sender, a.plan), aim: { ...aim, spare: a.spare ?? 0 } };
  const got = decodeHashToSiteState(encodeSiteStateToHash(sent))!;
  const b = generateLayout(got.boundary, got.entrance!, { ...siteEngineInputs(got, [], [], [], null, undefined, aimOf(got.aim, null)), quality: "full" });
  assert.deepEqual(b.layout.plots, a.layout.plots);
});

// --- v15: a second way in, and roads that join up ---

test("a way through and a loop survive the link and the auto-save, and give the same homes", () => {
  const sender: SiteState = {
    ...senderState({}),
    entrance: [195250, 215840],
    roadEnd: [195250, 215900],
    secondEntrance: [195310.5, 215840],
    sideRoads: [
      { from: -1, at: 0, end: [195310, 215905] },
      { from: 0, at: 1, end: [195310, 215905], joins: { road: 1, at: 1 } },
    ],
  };
  const recipient = decodeHashToSiteState(encodeSiteStateToHash(sender));
  assert.deepStrictEqual(recipient, sender);
  assert.deepStrictEqual(decodeStoredSiteState(encodeStoredSiteState(sender)), sender);
  const a = homes(sender);
  assert.ok(a.metrics.totalUnits > 0, a.metrics.zeroHomesReason ?? "");
  assert.deepEqual(a.layout.turningHeadsBng, [], "a way through needs no turning bay");
  assert.equal(JSON.stringify(homes(recipient!).layout), JSON.stringify(a.layout));
});

test("a damaged v15 link is refused, not misread", () => {
  const sender: SiteState = { ...senderState({}), entrance: [195250, 215840], roadEnd: [195250, 215900], sideRoads: [{ from: 0, at: 0.5, end: [195290, 215870] }, { from: 0, at: 1, end: [195290, 215900], joins: { road: 1, at: 0.9 } }] };
  const now = JSON.parse(Buffer.from(encodeSiteStateToHash(sender), "base64url").toString()) as number[];
  const packed = [now[0], 15, ...now.slice(2, -1)];
  assert.ok(decodeHashToSiteState(b64url(JSON.stringify(packed))));
  // The last five numbers: no second way in, one joined road, and which joins what where.
  assert.deepEqual(packed.slice(-5), [0, 1, 1, 1, 900]);
  for (const bad of [[0, 1, 1, 1], [0, 1, 5, 1, 900], [0, 1, 1, 2, 900], [0, 1, 1, 1, 1900], [0, 9], [1, 5]]) assert.equal(decodeHashToSiteState(b64url(JSON.stringify([...packed.slice(0, -5), ...bad]))), null, JSON.stringify(bad));
});

test("a real v6 link, copied from the live version, gives the same one straight road", () => {
  const s = decodeHashToSiteState("Wy0xLDYsMSwxLDAsMSwxLDEsMCw0LDE5NTIyMDAsMjE1ODQwMCwxMjAwLDAsMCw5MDAsLTEyMDAsMCw4MDAsMCwwLDAsMSw3MDEsODEwXQ");
  assert.ok(s);
  assert.deepStrictEqual([s.entrance, s.roadEnd, s.roadBend, s.sideRoads], [[195300, 215840], [195290.1, 215921], null, []]);
  assert.deepStrictEqual(homes(s).layout.roads.map((r) => r.centerlineBng), [[s.entrance, s.roadEnd]]);
});

test("a v6-era auto-save keeps its road", () => {
  const s = decodeStoredSiteState(JSON.stringify([...V1_PAYLOAD, 0, 0, 1, 700, 810]));
  assert.ok(s?.roadEnd);
  assert.deepStrictEqual([s.roadBend, s.sideRoads], [null, []]);
});

test("a damaged v7 link is rejected, not misread", () => {
  const road = [...V1_PAYLOAD, 0, 0, 1, 700, 810];
  for (const tail of [[1, 5], [0, 1, 0, 500, 100], [0, 1, 1, 500, 100, 100, 0], [0, 1, 0, 1500, 100, 100, 0], [0, 99], [2, 0]]) {
    assert.equal(decodeHashToSiteState(b64url(JSON.stringify([-1, 7, ...road, ...tail]))), null, JSON.stringify(tail));
  }
});

// --- v8: homes, garages and money ---

test("the mix, garages and money assumptions survive the link and the auto-save", () => {
  const sender: SiteState = {
    ...senderState(OVERRIDES),
    mixMode: "picked",
    sizeMix: { Small: 3, Medium: 5, Large: 0, XL: 1 },
    bungalows: 2,
    garages: true,
    faceRoad: false,
    money: { ...DEFAULT_MONEY, salesPerSqm: 3150, affordablePercent: 0, profitPercent: 17.5, roadPerM: 1650, band: 3, extraPerHome: 2500, awayPerM3: 40, plotWorksPerHome: 11000, contingencyPercent: 7.5, landFeesPercent: 0 },
  };
  assert.deepStrictEqual(decodeHashToSiteState(encodeSiteStateToHash(sender)), sender);
  assert.deepStrictEqual(decodeStoredSiteState(encodeStoredSiteState(sender)), sender);
  assert.deepStrictEqual(decodeHashToSiteState(encodeSiteStateToHash({ ...sender, mixMode: "nearby" }))?.mixMode, "nearby");
});

test("a link from before pipes still opens, and a damaged pipe is refused", () => {
  const packed = JSON.parse(Buffer.from(encodeSiteStateToHash(senderState({})), "base64url").toString()) as number[];
  // The pipe and thirteen "not given" flags are the last 3 + 6 + 13 numbers, before three noughts for the ways in and joined roads. The last nine flags came in v13.
  const [before, pipe] = [packed.slice(2, -25), packed.slice(-25, -12)];
  assert.deepEqual(decodeHashToSiteState(b64url(JSON.stringify([-1, 11, ...before])))?.pipes, []);
  for (const bad of [pipe.slice(0, 5), [1, 9, ...pipe.slice(2)], [1, 0, 1, ...pipe.slice(3)], [99]]) assert.equal(decodeHashToSiteState(b64url(JSON.stringify([-1, 12, ...before, ...bad]))), null);
});

test("a link from before every rate could be changed still opens, on our rates", () => {
  const sent = { ...senderState({}), money: { ...DEFAULT_MONEY, awayPerM3: 40, financePercent: 9.5, s106PerHome: 0 } };
  const packed = JSON.parse(Buffer.from(encodeSiteStateToHash(sent), "base64url").toString()) as number[];
  assert.deepEqual(decodeHashToSiteState(encodeSiteStateToHash(sent))?.money, sent.money);
  // Seven "not given" flags and two figures, then three noughts.
  assert.deepEqual(decodeHashToSiteState(b64url(JSON.stringify([-1, 12, ...packed.slice(2, -14)])))?.money, { ...DEFAULT_MONEY, awayPerM3: 40 });
});

test("a v7 link keeps its mix, with a quarter of its 3-beds as bungalows when the old switch was on", () => {
  const old = (auto: number, bungalows: number) => decodeHashToSiteState(b64url(JSON.stringify([-1, 7, 1, auto, bungalows, 0, 4, 0, 0, ...V1_PAYLOAD.slice(7), 0, 0, 0])));
  const picked = old(0, 1);
  assert.ok(picked);
  assert.deepStrictEqual([picked.mixMode, picked.sizeMix.Medium, picked.bungalows, picked.garages], ["picked", 3, 1, false]);
  assert.deepStrictEqual(picked.money, DEFAULT_MONEY);
  assert.equal(old(1, 0)?.mixMode, "council");
});

test("a damaged v8 link is rejected, not misread", () => {
  const good = [...V1_PAYLOAD, 0, 0, 0];
  for (const tail of [[0, 0, 0, 0, 0, 0, 9], [0, 0, 1, -5, 0, 0, 0, 2], [0, 0, 0, 0]]) {
    assert.equal(decodeHashToSiteState(b64url(JSON.stringify([-1, 8, ...good, ...tail]))), null, JSON.stringify(tail));
  }
});

// --- v9: the price of road, and homes facing the road outside ---

test("an older link with its roads set keeps the homes it was sent with", () => {
  const v8 = (road: number[]) => decodeHashToSiteState(b64url(JSON.stringify([-1, 8, ...V1_PAYLOAD, 0, 0, ...road, 0, 0, 0, 0, 0, 0, 2])));
  assert.deepStrictEqual([v8([0])?.faceRoad, v8([1, 700, 810, 0, 0])?.faceRoad], [null, false]);
  assert.equal(v8([0])?.money.roadPerM, null);
});

// --- v10: the price area can be the one the site is in ---

test("an older link keeps the price area it was sent with, and a new one can leave it to the site", () => {
  const link = (version: number, band: number) => decodeHashToSiteState(b64url(JSON.stringify([-1, version, ...V1_PAYLOAD, 0, 0, 0, 0, 0, 0, 0, 0, 0, band, 0, 1])));
  assert.equal(link(9, 2)?.money.band, 2);
  assert.equal(link(9, 0), null);
  assert.equal(link(10, 0)?.money.band, null);
  assert.equal(link(10, 4)?.money.band, 4);
});

// --- Older formats still decode, with every flood zone on its default ---

test("v1 (unversioned) link decodes, no flood overrides", () => {
  const s = decodeHashToSiteState(b64url(JSON.stringify(V1_PAYLOAD)));
  assert.ok(s);
  assert.deepStrictEqual(s.boundary, [[195220, 215840], [195340, 215840], [195340, 215930], [195220, 215930]]);
  assert.deepStrictEqual(s.entrance, [195280, 215840]);
  assert.deepStrictEqual(s.floodOverrides, {});
});

test("v4 link (zones with bars, no flood tail) decodes, no flood overrides", () => {
  const zone = [4, 0, 1952300, 2159000, 150, 0, 0, 150, -150, 0];
  const s = decodeHashToSiteState(b64url(JSON.stringify([-1, 4, ...V1_PAYLOAD, 1, ...zone])));
  assert.ok(s);
  assert.equal(s.restrictions.length, 1);
  assert.equal(s.restrictions[0].bars, "buildings");
  assert.deepStrictEqual(s.floodOverrides, {});
});

test("v4-era auto-save (no flood tail) decodes, no flood overrides", () => {
  const s = decodeStoredSiteState(JSON.stringify([...V1_PAYLOAD, 0]));
  assert.ok(s);
  assert.deepStrictEqual(s.floodOverrides, {});
});

test("v5 link with an unknown flood zone code is rejected, not misread", () => {
  assert.equal(decodeHashToSiteState(b64url(JSON.stringify([-1, 5, ...V1_PAYLOAD, 0, 1, 99, 1]))), null);
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}.`);
