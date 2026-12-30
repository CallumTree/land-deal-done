"use client";

// Everything about the site on screen: what the user has set, the design the
// engine gives back, and every change that can be made. The panels, the map
// and the report all read from this one object.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ACCOUNTS_ON } from "@/account/config";
import { keepCopy, lastWasSaved, readSaved, readUnsaved } from "@/account/thisBrowser";
import { getComplianceCopy } from "@/copy/labels";
import { geo, reprice, unusedLandPercent } from "@/engine";
import { heightAt } from "@/engine/ground";
import { levelsOf } from "@/engine/levels";
import { slopeOf } from "@/lib/ground/slope";
import type { BNGPoint, BNGPolygon, ComplianceCheck, DesignOption, RestrictionBars, RoadPlan } from "@/engine/types";
import { followEntrance, followRoads } from "@/engine/followRoads";
import { pathLength } from "@/engine/roadPath";
import { runsThrough, streetsThatStop } from "@/engine/userRoads";
import { useAutoEntrance } from "@/hooks/useAutoEntrance";
import { useGround } from "@/hooks/useGround";
import { questionKey, useLiveLayout } from "@/hooks/useLiveLayout";
import { useNature } from "@/hooks/useNature";
import { useRoads } from "@/hooks/useRoads";
import { useSiteChecks } from "@/hooks/useSiteChecks";
import { useSiteLayers } from "@/hooks/useSiteLayers";
import { asSite, landIn, setAsideUnder, type SetAside } from "@/lib/find/land";
import { EXAMPLE_SITES, type ExampleSite } from "@/lib/examples";
import { breaksARule } from "@/lib/dragRoad";
import { FREE } from "@/lib/search";
import { addSideRoad, fromPlan, handRoadPaths, MAX_SIDE_ROADS, removeSideRoad, squareEnds, type HandRoads } from "@/lib/handRoads";
import { councilAt, type SiteCouncil } from "@/lib/places";
import { moneyInputs, PEMBROKESHIRE, pricesAt, roadsToShare, siteEngineInputs } from "@/lib/siteEngineInputs";
import { isNoHomes } from "@/lib/siteLayers/floodPolicy";
import type { FloodZoneId } from "@/lib/siteLayers/types";
import { sameLand } from "@/lib/land";
import { clearStrips, type Pipe, type PipeKind } from "@/lib/pipes";
import { entranceView } from "@/lib/roads/entranceView";
import { landRange } from "@/lib/landRange";
import { wildlifeFindings, wildlifeOn } from "@/lib/nature/look";
import { CREDITS, findings, flooding, keepOffLand, isStandingOn, needsCredits, ORDER, standingOn } from "@/lib/siteChecks/what";
import type { Hit, Nation } from "@/lib/siteChecks/types";
import { BESIDE_M, metresToRoad, roadsBeside, waysInBesides } from "@/lib/roads/besideRoad";
import { buildShareUrl, DEFAULT_MONEY, encodeSiteStateToHash, quantizePoint, readHashSiteState, type Money, type SiteState } from "@/lib/siteState";
import { groundPicture as drawGround } from "@/map/groundPicture";
import { ARRIVAL_MS } from "@/map/drawing/arrival";
import type { Land } from "@/map/landShow";
import type { Drawing, MapView } from "@/map/SiteCanvas";
import { COUNCIL_ASKS, shareAskedFor, theAsk } from "@/rules/councilAsks";
import { APPROVED_DENSITY } from "@/rules/jurisdictions/approvedDensity";
import { regionOf } from "@/rules/jurisdictions/anywhere";
import { localHomes, usualDensity } from "@/rules/localHomes";
import type { Verdict } from "@/ui/controls";

export const EMPTY_SITE: SiteState = {
  boundary: [],
  entrance: null,
  mixMode: "nearby",
  sizeMix: { Small: 2, Medium: 5, Large: 3, XL: 0 },
  bungalows: 0,
  garages: false,
  faceRoad: null,
  money: DEFAULT_MONEY,
  restrictions: [],
  pipes: [],
  floodOverrides: {},
  roadEnd: null,
  roadBend: null,
  sideRoads: [],
  secondEntrance: null,
};
/** The land has a new edge: the entrance stays on its side, and any roads that were set grow or shrink with it. */
function onMovedLand(was: SiteState, boundary: BNGPolygon): SiteState {
  if (!was.entrance) return { ...was, boundary };
  const entrance = quantizePoint(followEntrance(was.entrance, was.boundary, boundary));
  if (!was.roadEnd) return { ...was, boundary, entrance };
  const nothingHere = was.restrictions.filter((z) => z.bars !== "buildings").map((z) => z.polygon);
  const roads = followRoads({ entrance: was.entrance, boundary: was.boundary, end: was.roadEnd, bend: was.roadBend, sideRoads: was.sideRoads, ...(was.secondEntrance && { second: was.secondEntrance }) }, { entrance, boundary, nothingHere });
  if (!roads) return { ...was, boundary, entrance };
  return {
    ...was,
    boundary,
    entrance,
    roadEnd: quantizePoint(roads.end),
    roadBend: roads.bend && quantizePoint(roads.bend),
    sideRoads: roads.sideRoads.map((r) => ({ ...r, at: Math.round(r.at * 1000) / 1000, end: quantizePoint(r.end), ...(r.bend && { bend: quantizePoint(r.bend) }), ...(r.joins && { joins: { ...r.joins, at: Math.round(r.joins.at * 1000) / 1000 } }) })),
    secondEntrance: roads.second ? quantizePoint(roads.second) : null,
  };
}
const NO_ROADS: Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads" | "secondEntrance"> = { roadEnd: null, roadBend: null, sideRoads: [], secondEntrance: null };

/** The biggest real scheme the engine has been checked against is 4.55 ha. */
const CHECKED_UP_TO_HA = 5;
/** How much of a site has to be blocked by flooding before no homes is put down to that rather than its shape. Our judgement. */
const FLOOD_BLOCKS_SITE_PCT = 90;
/** Checks about one home rather than the scheme: a few of these is "tight", not broken. */
const PER_PLOT_CHECKS = new Set(["ndss-gia", "garden-depth", "parking"]);
/** About the money, so shown with the costs. */
const MONEY_CHECKS = new Set(["appraisal-sourcing", "acg-approximation"]);

// --- Undo ---

interface History {
  past: SiteState[];
  now: SiteState;
  future: SiteState[];
}
type Step =
  | { do: "edit"; change: (s: SiteState) => SiteState; quiet?: boolean }
  /** Remember where things are before a drag, so the whole drag is one undo. */
  | { do: "mark" }
  | { do: "load"; site: SiteState }
  | { do: "undo" }
  | { do: "redo" };
const KEEP = 60;

function history(h: History, step: Step): History {
  switch (step.do) {
    case "edit": {
      const now = step.change(h.now);
      if (now === h.now) return h;
      return step.quiet ? { ...h, now } : { past: [...h.past, h.now].slice(-KEEP), now, future: [] };
    }
    case "mark":
      return { ...h, past: [...h.past, h.now].slice(-KEEP), future: [] };
    case "load":
      return { past: [], now: step.site, future: [] };
    case "undo": {
      // A drag that went nowhere leaves the same site twice.
      const past = h.past.at(-1) === h.now ? h.past.slice(0, -1) : h.past;
      if (past.length === 0) return h;
      return { past: past.slice(0, -1), now: past[past.length - 1], future: [h.now, ...h.future] };
    }
    case "redo":
      return h.future.length === 0 ? h : { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) };
  }
}

/** One lasting empty list, so "no places known" never looks like news. */
const NOWHERE: BNGPoint[] = [];
const NO_HITS: Hit[] = [];
/** Council codes start with the nation they're in. */
const nationOf = (code: string | null | undefined): Nation | null => (/^[EWS]/.test(code ?? "") ? (code![0] as Nation) : null);

/** Between two spots written "easting,northing". */
function metresApart(a: string, b: string) {
  const [[ax, ay], [bx, by]] = [a, b].map((p) => p.split(",").map(Number));
  return Math.hypot(ax - bx, ay - by);
}

export function useSite() {
  const [{ past, now: site, future }, step] = useReducer(history, { past: [], now: EMPTY_SITE, future: [] });
  const edit = useCallback((change: Partial<SiteState> | ((s: SiteState) => SiteState), quiet = false) => {
    step({ do: "edit", quiet, change: typeof change === "function" ? change : (s) => ({ ...s, ...change }) });
  }, []);
  const [isDragging, setIsDragging] = useState(false);
  /** The site as it was when the drag began, so moving there and back changes nothing. */
  const dragFrom = useRef<SiteState | null>(null);
  const [view, setView] = useState<MapView | null>(null);
  const viewKey = useRef(0);
  const show = useCallback((v: { center: BNGPoint; resolution: number } | { fit: BNGPolygon }) => setView({ ...v, key: ++viewKey.current }), []);
  const { boundary, entrance, roadEnd } = site;
  const hasSite = boundary.length >= 3;

  /** Looking for other land, with this site still there to come back to. */
  const [lookingElsewhere, setLookingElsewhere] = useState(false);

  // --- Opening ---
  const [name, setNameState] = useState("");
  const setName = useCallback((n: string) => {
    setNameState(n);
    keepCopy({ name: n });
  }, []);
  /** The saved site this is, if it's in someone's account. */
  const [savedId, setSavedId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  /** Put a whole site on screen, from a link, an account or this browser. */
  const load = useCallback(
    (opened: SiteState, called: string) => {
      step({ do: "load", site: opened });
      setName(called);
      if (opened.boundary.length >= 3) show({ fit: opened.boundary });
      setLookingElsewhere(false);
      setReady(true);
    },
    [setName, show]
  );
  /** Whatever was being drawn here before, or a clean start. */
  const loadUnsaved = useCallback(() => {
    const copy = readUnsaved();
    load(copy?.site ?? EMPTY_SITE, copy?.name ?? "");
  }, [load]);
  const opened = useRef(false);
  useEffect(() => {
    // Once only: opening clears the address, so a second look would find nothing.
    if (opened.current) return;
    opened.current = true;
    // A shared link wins, then the saved site in the address, then whatever
    // was last open in this browser.
    const shared = readHashSiteState();
    const address = new URLSearchParams(window.location.search);
    const saved = ACCOUNTS_ON ? readSaved() : null;
    // Someone else's link and a new site both start as nobody's saved site.
    const id =
      shared || !ACCOUNTS_ON || address.has("new") || address.has("unsaved") ? null : (address.get("site") ?? (lastWasSaved() ? (saved?.savedAs.id ?? null) : null));
    const copy = id !== null && id === saved?.savedAs.id ? saved : null;
    keepCopy({ site: null, savedAs: copy?.savedAs ?? null });
    setSavedId(id);
    window.history.replaceState(null, "", window.location.pathname + (id ? `?site=${id}` : ""));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (shared) load(shared, "");
    else if (address.has("new")) load(EMPTY_SITE, "");
    else if (copy) load(copy.site, copy.name);
    else if (id === null) loadUnsaved();
    // Otherwise it's only in the account: useSaving fetches it.
  }, [load, loadUnsaved]);
  /** This is different land now, so it isn't the saved site any more. */
  const newLand = useCallback(() => {
    setSavedId(null);
    keepCopy({ savedAs: null });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  // `ready` is state, not a ref, so the first save can only happen in a
  // render that already holds the restored site.
  useEffect(() => {
    if (ready && !isDragging) keepCopy({ site });
  }, [ready, isDragging, site]);

  // --- Drawing ---
  const [drawingZone, setDrawingZone] = useState<RestrictionBars | null>(null);
  const [drawingPipe, setDrawingPipe] = useState<PipeKind | null>(null);
  const [redrawing, setRedrawing] = useState(false);
  const [draft, setDraft] = useState<BNGPolygon>([]);
  const drawing: Drawing = drawingPipe ? "pipe" : drawingZone ? "zone" : ready && redrawing ? "boundary" : null;
  /** Nothing to design yet: the map shows what land there is, and a tap picks it. */
  const finding = ready && !drawing && (!hasSite || lookingElsewhere);
  const stopDrawing = useCallback(() => {
    setDraft([]);
    setDrawingZone(null);
    setDrawingPipe(null);
    setRedrawing(false);
  }, []);
  /** A new red line is a new site. How the homes and money are set stays. */
  const startOn = useCallback(
    (land: BNGPolygon, notOurs: BNGPolygon[], called: string) => {
      const restrictions: SiteState["restrictions"] = notOurs.map((polygon) => ({ polygon, label: "Not part of this land", hardness: "hard", reason: "choice", bars: "everything" }));
      edit((s) => ({ ...s, boundary: land, entrance: null, restrictions, pipes: [], floodOverrides: {}, ...NO_ROADS }));
      show({ fit: land });
      setName(called);
      newLand();
      setLookingElsewhere(false);
    },
    [edit, newLand, setName, show]
  );
  const draw = {
    kind: drawing,
    bars: drawingZone,
    pipe: drawingPipe,
    /** Enough points to finish what's being drawn. */
    canFinish: draft.length >= (drawing === "pipe" ? 2 : 3),
    points: draft,
    areaM2: draft.length >= 3 && drawing !== "pipe" ? Math.abs(geo.area(draft)) : 0,
    canCancel: drawing !== null,
    startBoundary: () => {
      stopDrawing();
      setRedrawing(true);
    },
    startZone: (bars: RestrictionBars) => {
      stopDrawing();
      setDrawingZone(bars);
    },
    startPipe: (kind: PipeKind) => {
      stopDrawing();
      setDrawingPipe(kind);
    },
    add: useCallback((p: BNGPoint) => setDraft((d) => [...d, quantizePoint(p)]), []),
    undo: () => setDraft((d) => d.slice(0, -1)),
    cancel: stopDrawing,
    finish: () => {
      if (draft.length < (drawingPipe ? 2 : 3)) return;
      if (drawingPipe) {
        const pipe: Pipe = { kind: drawingPipe, line: draft };
        edit((s) => ({ ...s, pipes: [...s.pipes, pipe] }));
      } else if (drawingZone) {
        const label = drawingZone === "buildings" ? "No homes here" : "Nothing here";
        edit((s) => ({ ...s, restrictions: [...s.restrictions, { polygon: draft, label, hardness: "hard", reason: "choice", bars: drawingZone }] }));
      } else {
        startOn(draft, [], "");
      }
      stopDrawing();
    },
  };

  // --- Facts about the land ---
  const areaM2 = useMemo(() => (hasSite ? Math.abs(geo.area(boundary)) : 0), [boundary, hasSite]);
  // Which council, looked up once per place rather than on every nudge of a corner. The last answer stands while a corner's new spot is looked up.
  const near = hasSite ? boundary[0].map((v) => Math.round(v / 200) * 200).join() : "";
  const [council, setCouncil] = useState<{ near: string; found: SiteCouncil | null } | null>(null);
  useEffect(() => {
    if (!near || isDragging) return;
    const stop = new AbortController();
    councilAt(near.split(",").map(Number) as BNGPoint, AbortSignal.any([stop.signal, AbortSignal.timeout(5000)]))
      .catch(() => null)
      .then((found) => !stop.signal.aborted && setCouncil({ near, found }));
    return () => stop.abort();
  }, [near, isDragging]);
  const placeStands = council !== null && near !== "" && (council.near === near || metresApart(council.near, near) < 1000);
  const place = placeStands ? council.found : null;
  const local = useMemo(() => pricesAt(place), [place]);
  const nation = nationOf(place?.code);
  const isLooking = hasSite && !drawing && !isDragging;
  // Whether a council has set this land aside, and for how many homes.
  const [aside, setAsideFound] = useState<{ on: BNGPolygon; found: SetAside | null } | null>(null);
  useEffect(() => {
    if (!isLooking) return;
    let gone = false;
    const [xs, ys] = [boundary.map((p) => p[0]), boundary.map((p) => p[1])];
    landIn([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).then(
      (land) => !gone && setAsideFound({ on: boundary, found: setAsideUnder(land, boundary) }),
      () => {}
    );
    return () => {
      gone = true;
    };
  }, [boundary, isLooking]);
  const setAsideHere = aside && (aside.on === boundary || sameLand(aside.on, boundary)) ? aside.found : null;
  const setAside = useMemo(() => {
    if (!setAsideHere) return null;
    // The council's number of homes is for all of its land, so it only counts where this is about all of it.
    const share = areaM2 / geo.area(setAsideHere.rings[0]);
    return { ...setAsideHere, homes: setAsideHere.pieces === 1 && share > 0.85 && share < 1.15 ? setAsideHere.homes : null };
  }, [setAsideHere, areaM2]);
  const siteLayers = useSiteLayers(boundary, nation, isLooking);
  const floodZones = useMemo(() => (siteLayers.status === "ok" ? siteLayers.flood.zones : []), [siteLayers]);
  const mapFloodZones = useMemo(
    () => floodZones.map((z) => ({ polygons: z.polygons, zone: z.zone, noHomes: isNoHomes(z, site.floodOverrides) })),
    [floodZones, site.floodOverrides]
  );
  const { answer: heights, isWaiting: isWaitingForGround } = useGround(boundary, nation, isLooking, hasSite && !placeStands);
  const ground = heights.status === "ok" ? heights.ground : null;
  const slope = useMemo(() => (ground && hasSite ? slopeOf(ground, boundary) : null), [ground, boundary, hasSite]);
  const maps = useSiteChecks(boundary, nation, isLooking);
  // The flood map is a service of its own. To the user it's one more map.
  const withFlooding = useMemo(() => {
    if (maps.status !== "ok" || nation === "S" || (siteLayers.status !== "ok" && siteLayers.status !== "unavailable")) return maps;
    if (siteLayers.status === "unavailable") return { ...maps, failed: [...maps.failed, "flooding" as const] };
    return siteLayers.flood.zones.length > 0 ? maps : { ...maps, clear: ["flooding" as const, ...maps.clear] };
  }, [maps, nation, siteLayers]);
  const roadsNear = useRoads(boundary, hasSite && !drawing && !isDragging);
  // So is what already stands there: it comes with the roads.
  const isExample = useMemo(() => EXAMPLE_SITES.some((e) => sameLand(e.boundary, boundary)), [boundary]);
  const { buildings } = roadsNear;
  const nature = useNature(boundary, isLooking);
  const wildlife = useMemo(() => (hasSite && nature?.status === "ok" ? wildlifeOn(boundary, nature, isExample ? [] : (buildings ?? [])) : null), [hasSite, nature, buildings, boundary, isExample]);
  const living = useMemo(() => (wildlife && nation ? wildlifeFindings(wildlife, nation) : null), [wildlife, nation]);
  const standingHere = useMemo(() => {
    const here = isExample ? [] : (buildings ?? []).filter((b) => isStandingOn(b, boundary));
    return { outlines: here.map((b) => b.outline), homes: here.filter((b) => b.home).length };
  }, [buildings, boundary, isExample]);
  const checks = useMemo(() => {
    if (withFlooding.status !== "ok") return withFlooding;
    const standing = buildings ? standingOn(boundary, buildings, isExample) : null;
    return {
      ...withFlooding,
      hits: standing ? [standing, ...withFlooding.hits] : withFlooding.hits,
      clear: [...(buildings && !standing ? ["buildings" as const] : []), ...withFlooding.clear, ...(living?.clear ?? [])],
      failed: [...withFlooding.failed, ...(buildings === null ? ["buildings" as const] : []), ...(nature?.status === "unavailable" ? (["trees", "bats", "newts"] as const) : [])],
    };
  }, [withFlooding, buildings, boundary, isExample, living, nature]);
  // Only what the open maps found shapes the design, so a building turning up later never redraws it.
  const hits = maps.status === "ok" ? maps.hits : NO_HITS;
  const found = useMemo(() => {
    const wet = nation ? flooding(nation, floodZones.map((z) => ({ ...z, keptOff: isNoHomes(z, site.floodOverrides) }))) : null;
    const all = [...(wet ? [wet] : []), ...(checks.status === "ok" ? findings(checks) : []), ...(living?.found ?? [])];
    // Whatever could stop it comes first, everywhere the list is shown.
    return all.sort((a, b) => Number(b.couldStop) - Number(a.couldStop) || ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  }, [checks, nation, floodZones, site.floodOverrides, living]);
  /** Whose figures and rules this land goes by. It follows the red line, always. */
  const { localAuthority } = local;
  const elsewhere = placeStands && localAuthority !== PEMBROKESHIRE;

  const beside = useMemo(() => (roadsNear.shapes && hasSite ? roadsBeside(boundary, roadsNear.shapes) : null), [roadsNear.shapes, boundary, hasSite]);

  // --- The design ---
  const { mixMode, sizeMix, bungalows, garages, faceRoad, restrictions, pipes, floodOverrides, roadBend, sideRoads, secondEntrance } = site;
  const landInputs = useMemo(
    () => siteEngineInputs({ mixMode, sizeMix, bungalows, garages, faceRoad, restrictions, pipes, floodOverrides, roadEnd, roadBend, sideRoads, secondEntrance }, floodZones, beside?.streets, hits, ground, localAuthority),
    [mixMode, sizeMix, bungalows, garages, faceRoad, restrictions, pipes, floodOverrides, roadEnd, roadBend, sideRoads, secondEntrance, floodZones, beside, hits, ground, localAuthority]
  );
  const suggested = useAutoEntrance(boundary, landInputs, beside?.waysIn ?? NOWHERE, { enabled: hasSite && !roadsNear.isWaiting && !isWaitingForGround && entrance === null, isDragging });
  // Snapped like everything else, so the share link carries exactly this point.
  const suggestedEntrance = useMemo(() => (suggested.entrance ? quantizePoint(suggested.entrance) : null), [suggested.entrance]);
  const entranceShown = entrance ?? suggestedEntrance;
  /** Where a second road could come in: where a real one meets the red line, well clear of the first. */
  const otherWaysIn = useMemo(() => (beside && entranceShown ? waysInBesides(entranceShown, beside).map(quantizePoint) : NOWHERE), [beside, entranceShown]);
  const inputs = useMemo(() => (otherWaysIn.length > 0 && !roadEnd ? { ...landInputs, otherWaysIn } : landInputs), [landInputs, otherWaysIn, roadEnd]);
  /** How far the way in is from a real road: past a pavement and a verge, there's somebody's land to cross. */
  const wayInM = useMemo(() => (roadsNear.shapes && entranceShown ? metresToRoad(entranceShown, roadsNear.shapes) : null), [roadsNear.shapes, entranceShown]);
  const wayInGapM = wayInM !== null && wayInM > BESIDE_M ? wayInM : null;
  /** What a driver pulling out can see each way. */
  const viewOut = useMemo(() => (roadsNear.shapes && entranceShown && !isDragging ? entranceView(entranceShown, boundary, roadsNear.shapes) : null), [roadsNear.shapes, entranceShown, boundary, isDragging]);
  /** The drawing has been asked something, so the design on it stays put. */
  const [isAsked, setIsAsked] = useState(false);
  const live = useLiveLayout({ boundary, entrance: roadsNear.isWaiting || isWaitingForGround ? null : entranceShown, inputs, isDragging, isLooking: isAsked });
  // The map shows the first rough idea. Figures wait for a design worth reading.
  const output = live.isRough ? null : live.output;

  /** The first design for this land has only just come up. It's drawing itself, and its figures are counting up with it. */
  const [isArriving, setIsArriving] = useState(true);
  const hasDesign = output !== null;
  useEffect(() => {
    const t = setTimeout(() => setIsArriving(!hasDesign), hasDesign ? ARRIVAL_MS : 0);
    return () => clearTimeout(t);
  }, [hasDesign]);

  // Floors, gradients, walls and earth on the real ground. A layout that's only a first idea doesn't get any.
  // While something is held they stay as they were: working them out for every frame would make a phone stutter.
  const [levelled, setLevelled] = useState<{ output: typeof output; boundary: BNGPolygon }>({ output, boundary });
  if (!isDragging && (levelled.output !== output || levelled.boundary !== boundary)) setLevelled({ output, boundary });
  const levels = useMemo(
    () => (levelled.output && ground && levelled.output.metrics.totalUnits > 0 ? levelsOf(levelled.output.layout, levelled.boundary, (p) => heightAt(ground, p)) : null),
    [levelled, ground]
  );

  const groundPicture = useMemo(() => (ground && slope ? drawGround(ground, boundary, slope, levelled.output?.layout ?? null, levels) : null), [ground, slope, boundary, levelled, levels]);

  const { money } = site;
  // Prices never change a layout, so they reprice the one on screen.
  const allowance = needsCredits(hits) ? CREDITS.usual : 0;
  const priced = useMemo(() => ({ ...inputs, ...moneyInputs({ money }, local, allowance), groundworks: levels ?? undefined }), [inputs, money, local, allowance, levels]);
  const metrics = useMemo(() => (output ? reprice(output, areaM2, priced) : null), [output, areaM2, priced]);
  /** What each money figure would be if the user hadn't changed it. */
  const defaults = useMemo(() => {
    if (!output) return null;
    const ours = (affordablePercent: number | null) => reprice(output, areaM2, { ...inputs, ...moneyInputs({ money: { ...DEFAULT_MONEY, band: money.band, affordablePercent } }, local, allowance) }).assumptions;
    // Less profit is taken on affordable homes, so the usual profit goes by however many there are.
    return { ...ours(null), profitPercent: ours(money.affordablePercent).profitPercent };
  }, [output, areaM2, inputs, money.band, money.affordablePercent, local, allowance]);
  const homes = metrics?.totalUnits ?? 0;
  /**
   * What the land value is waiting for. The share of affordable homes moves it
   * a long way, so where we don't hold the council's, or it depends on which
   * part of the council this is, a guess would only mislead.
   */
  const needs = !elsewhere ? null : !local.sold && money.salesPerSqm === null ? "price" : money.affordablePercent === null && shareAskedFor(localAuthority, homes) === null ? "affordable" : null;
  /** What the land could be worth at the worst and best our figures are likely to be. Not mid-drag: it's a dozen sums. */
  const range = useMemo(
    () =>
      output && metrics && homes > 0 && needs === null && !isDragging
        ? landRange({
            now: metrics,
            reprice: (change) => reprice(output, areaM2, { ...priced, ...change }),
            inputs: priced,
            own: { sales: money.salesPerSqm !== null, build: money.buildPerSqm !== null, roads: money.roadPerM !== null, ground: money.wallPerSqm !== null || money.awayPerM3 !== null },
            miss: local.miss,
            contributions: elsewhere && homes >= 10 && COUNCIL_ASKS[localAuthority]?.study?.s106PerHome === undefined && money.s106PerHome === null,
            credits: allowance > 0 && money.extraPerHome === null ? CREDITS : null,
          })
        : null,
    [output, metrics, homes, needs, isDragging, areaM2, priced, money, local, localAuthority, elsewhere, allowance]
  );

  // --- Roads ---
  const roads = useMemo((): HandRoads | null => {
    if (!entranceShown) return null;
    if (roadEnd) return { entrance: entranceShown, end: roadEnd, bend: roadBend, sideRoads, second: secondEntrance };
    return output?.plan && output.metrics.totalUnits > 0 ? fromPlan(entranceShown, output.plan) : null;
  }, [entranceShown, roadEnd, roadBend, sideRoads, secondEntrance, output]);
  const streets = useMemo(() => {
    if (!roads) return null;
    const paths = handRoadPaths(roads);
    return { lengthM: Math.round(paths.reduce((sum, p) => sum + pathLength(p), 0)), waysIn: roads.second ? 2 : 1, deadEnds: streetsThatStop(roads.sideRoads, paths) };
  }, [roads]);
  const roadProblem = roadEnd && metrics?.zeroHomesCause === "road-breaks-rule" ? metrics.zeroHomesReason : null;
  const [selectedRoad, setSelectedRoad] = useState<number | null>(null);
  const [addingSideRoad, setAddingSideRoad] = useState(false);
  const [roadStop, setRoadStop] = useState<string | null>(null);
  const noRoads = useMemo(() => inputs.restrictions.filter((z) => z.hardness === "hard" && z.bars !== "buildings").map((z) => z.polygon), [inputs]);
  // An edit fixes every road: the parts not being held must stay where they can be seen.
  const setRoads = useCallback(
    (r: HandRoads, quiet = false) => edit((s) => ({ ...s, entrance: r.entrance, roadEnd: r.end, roadBend: r.bend, sideRoads: r.sideRoads, secondEntrance: r.second ?? null }), quiet),
    [edit]
  );
  const sideRoadAdded = useCallback(
    (r: HandRoads, quiet = false) => {
      setRoads(r, quiet);
      setSelectedRoad(r.sideRoads.length);
      setAddingSideRoad(false);
    },
    [setRoads]
  );
  const sideRoadTapped = useCallback(
    (r: HandRoads, from: number, at: number) => {
      // The longest one that fits, square to its road.
      const options = squareEnds(r, from, at).map((end) => addSideRoad(r, from, at, end));
      const fits = options.find((o) => !breaksARule(o, { boundary, nothingHere: noRoads }));
      if (fits) sideRoadAdded(fits);
      else setRoadStop("There’s no room for a side road from here. Try further along.");
    },
    [boundary, noRoads, sideRoadAdded]
  );

  // The engine's designs for this land, kept while the user tries them out or drags one about.
  const landKey = useMemo(() => questionKey(boundary, entranceShown, { ...landInputs, roadEnd: undefined, roadBend: undefined, sideRoads: undefined, secondEntrance: undefined, otherWaysIn }), [boundary, entranceShown, landInputs, otherWaysIn]);
  const [designs, setDesigns] = useState<{ key: string; boundary: BNGPolygon; entrance: BNGPoint; options: DesignOption[] } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (output?.options && live.answers === landKey && entranceShown) setDesigns({ key: landKey, boundary, entrance: entranceShown, options: output.options });
  }, [output, landKey, live.answers, boundary, entranceShown]);
  const planOnScreen: RoadPlan | undefined = roadEnd ? { roadEnd, ...(roadBend && { roadBend }), ...(secondEntrance && { secondEntrance }), ...(sideRoads.length > 0 && { sideRoads }) } : output?.plan;
  // After a change the last ones stay in place, greyed, until the new ones come: a panel that jumps about is hard to use.
  const optionsAreOld = designs !== null && designs.key !== landKey && !roadEnd && sameLand(designs.boundary, boundary);
  const options = (designs && (optionsAreOld || designs.key === landKey) ? designs.options : []).map((d) => ({ ...d, boundary: designs!.boundary, entrance: designs!.entrance, showing: !optionsAreOld && JSON.stringify(d.plan) === JSON.stringify(planOnScreen ?? null) }));

  // --- Finishing the user's roads ---
  // Theirs stay exactly where they are. The app joins up the loose ends and puts roads into what's left.
  const roadsKey = roadEnd ? JSON.stringify([boundary, entranceShown, roadEnd, roadBend, sideRoads, secondEntrance]) : "";
  const [isFinishing, setIsFinishing] = useState(false);
  /** The roads it was last done for, so it isn't offered twice, and what to say if it couldn't help. */
  const [finished, setFinished] = useState<{ key: string; note: string | null } | null>(null);
  const joined = !secondEntrance || runsThrough(sideRoads);
  const { addTo } = live;
  const finishRoads = async () => {
    if (!roadEnd || !entranceShown || !planOnScreen) return;
    setSelectedRoad(null);
    setIsFinishing(true);
    try {
      const found = await addTo(planOnScreen, { ...landInputs, ...FREE, ...(otherWaysIn.length > 0 && { otherWaysIn }) });
      if (!found) return;
      const more = found.plan && found.plan.sideRoads && found.plan.sideRoads.length > sideRoads.length ? fromPlan(entranceShown, found.plan) : null;
      if (more) setRoads(more);
      setFinished(
        more
          ? { key: JSON.stringify([boundary, more.entrance, more.end, more.bend, more.sideRoads, more.second ?? null]), note: null }
          : { key: roadsKey, note: joined ? "Another road here would cost more than it makes" : "They can’t be joined from where they are. Move one and try again" }
      );
    } catch {
      setFinished({ key: roadsKey, note: "That didn’t finish. Move a road and try again" });
    } finally {
      setIsFinishing(false);
    }
  };

  // --- Rules ---
  const ruleChecks = useMemo(() => (output?.compliance ?? []).filter((c) => !MONEY_CHECKS.has(c.id)), [output]);
  const tightPlotIds = useMemo(() => new Set(ruleChecks.flatMap((c) => (PER_PLOT_CHECKS.has(c.id) ? (c.affectedPlotIds ?? []) : []))), [ruleChecks]);
  const floodBlocks = floodZones.filter((z) => isNoHomes(z, floodOverrides)).reduce((max, z) => Math.max(max, z.percent), 0) >= FLOOD_BLOCKS_SITE_PCT;
  const noHomesReason =
    !metrics || homes > 0
      ? null
      : floodBlocks && !roadProblem
        ? nation === "E"
          ? "Nearly all of this site is in flood zone 3, where homes are only allowed when nowhere safer will do. Turn the flood zones off under Site to see a layout anyway."
          : "This site is in a flood zone where Wales doesn’t allow new homes on greenfield land. Land that has been built on before can be treated differently. Turn the flood zones off under Site to see a layout anyway."
        : metrics.zeroHomesReason;
  const crossed = useMemo(() => hasSite && !geo.isSimplePolygon(boundary), [boundary, hasSite]);
  const rules = ((): { verdict: Verdict; text: string } | null => {
    if (crossed) return { verdict: "fail", text: "The red line crosses itself" };
    if (!output) return null;
    if (homes === 0) return { verdict: "fail", text: roadProblem ?? "No homes fit yet" };
    const broken = ruleChecks.find((c: ComplianceCheck) => c.status === "fail" && !PER_PLOT_CHECKS.has(c.id));
    if (broken) return { verdict: "fail", text: getComplianceCopy(broken).title };
    const [stopper, ...others] = found.filter((f) => f.couldStop);
    if (stopper) return { verdict: "warn", text: `${stopper.title}${others.length > 0 ? ` and ${others.length} more` : ""} could hold this up` };
    if (tightPlotIds.size > 0) return { verdict: "warn", text: `${tightPlotIds.size} ${tightPlotIds.size === 1 ? "home is" : "homes are"} a bit tight` };
    if (wayInGapM !== null) return { verdict: "warn", text: wayInGapM > 200 ? "No road near the way in" : `The way in is ${Math.round(wayInGapM)} m short of a road` };
    if (viewOut && viewOut.suitsMph === null) return { verdict: "warn", text: "Poor view out of the way in" };
    const unsure = ruleChecks.find((c: ComplianceCheck) => c.status === "warn");
    if (unsure) return { verdict: "warn", text: `Worth a look: ${getComplianceCopy(unsure).title.toLowerCase()}` };
    // Silence from a map is never good news: central Birmingham came up clean one day with the flood map down.
    if (checks.status === "waiting" && (!placeStands || nation !== null)) return null;
    const silent = checks.status === "ok" ? checks.failed : [];
    if (checks.status !== "ok" || silent.length > 0) return { verdict: "warn", text: silent.includes("flooding") ? "Flooding couldn’t be checked" : silent.length > 0 ? `${silent.length} ${silent.length === 1 ? "map" : "maps"} didn’t answer` : "The open maps didn’t answer" };
    // The design is right. What the land still needs is the next stage, so it's counted here and named under Planning.
    const jobs = found.filter((f) => f.needs).length;
    return { verdict: "pass", text: jobs > 0 ? `Every rule met. ${jobs} to sort for planning` : "Every rule we check is met" };
  })();

  const land = useMemo(
    (): Land => ({ site: boundary, view: viewOut, wildlife, flood: floodZones, floodPct: siteLayers.status === "ok" ? siteLayers.flood.anyPct : 0, ground, standing: standingHere }),
    [boundary, viewOut, wildlife, floodZones, siteLayers, ground, standingHere]
  );

  const areaHa = areaM2 / 10000;
  /** How close together homes usually go here: schemes we know were approved, or what the government counts on. */
  const density = useMemo(() => {
    const usual = usualDensity(localAuthority);
    const range = !elsewhere ? APPROVED_DENSITY[PEMBROKESHIRE] : usual && { low: usual[0], high: usual[2], schemes: null };
    return range && { ...range, homesLow: Math.round(areaHa * range.low), homesHigh: Math.round(areaHa * range.high) };
  }, [elsewhere, localAuthority, areaHa]);

  // The entrance and roads on screen go into links and saved sites. The search
  // has a time limit, so another device could otherwise design it differently.
  const asShown = useMemo((): SiteState => ({ ...site, entrance: entranceShown, ...roadsToShare(site, output?.plan) }), [site, entranceShown, output]);
  const question = useMemo(() => questionKey(boundary, entranceShown, inputs), [boundary, entranceShown, inputs]);
  // Mid-drag the figures are always a frame behind, and that's fine.
  const isWorking = live.isComputing || suggested.isSuggesting || roadsNear.isWaiting || isWaitingForGround || (near !== "" && !placeStands) || (output !== null && !isDragging && live.answers !== question && !live.error);
  /** The site as saved text, once there's a settled design to save. */
  const packed = useMemo(() => (ready && hasSite && !isWorking && !isDragging ? encodeSiteStateToHash(asShown) : null), [ready, hasSite, isWorking, isDragging, asShown]);

  return {
    site,
    hasSite,
    ready,
    edit,
    setMoney: (m: Partial<Money>) => edit((s) => ({ ...s, money: { ...s.money, ...m } })),
    name,
    setName,
    /** What to call the site when it has no name yet. */
    defaultName: place?.parish ? `Land at ${place.parish}` : "Untitled site",
    undo: past.length > 0 ? () => step({ do: "undo" }) : null,
    redo: future.length > 0 ? () => step({ do: "redo" }) : null,
    drag: useCallback(
      (on: boolean) => {
        if (on) {
          step({ do: "mark" });
          dragFrom.current = site;
        }
        setIsDragging(on);
      },
      [site]
    ),
    isDragging,
    view,
    show,
    draw,
    finding,
    findOther: () => {
      stopDrawing();
      setLookingElsewhere(true);
    },
    stopFinding: hasSite ? () => {
      setLookingElsewhere(false);
      show({ fit: boundary });
    } : null,
    /** Take a piece of land as it is, holes and all. */
    takeLand: useCallback(
      ([outline, ...holes]: BNGPolygon[], called: string) => {
        const land = asSite(outline);
        if (land) startOn(land, holes.map(asSite).filter((h) => h !== null && geo.area(h) > 20) as BNGPolygon[], called.slice(0, 80));
      },
      [startOn]
    ),
    setAside,
    areaM2,
    areaHa,
    tooBigToTrust: areaHa > CHECKED_UP_TO_HA,
    place,
    elsewhere,
    localAuthority,
    councilName: place?.council ?? "this council",
    needs,
    /** The share of affordable homes the app would use if left alone. Null where it can't say. */
    ourShare: elsewhere ? shareAskedFor(localAuthority, homes) : (defaults?.affordablePercent ?? null),
    /** Many councils charge a levy on new homes. True where we don't know this one's and nobody has said. */
    levyMissing: elsewhere && nation !== "S" && money.cilPerSqm === null && COUNCIL_ASKS[localAuthority]?.study?.cilPerSqm === undefined,
    /** What the council asks for in affordable homes, where we hold it, and the one that applies without being told more. */
    asks: elsewhere && COUNCIL_ASKS[localAuthority] ? { ...COUNCIL_ASKS[localAuthority], ours: theAsk(COUNCIL_ASKS[localAuthority].asks) } : null,
    local,
    /** Whether we can see the real roads, whether any run along the red line, and how far short of one the way in stops. */
    /** The roads on screen in three figures. */
    streets,
    roadsOutside: { known: beside !== null, streets: beside?.streets.length ?? 0, wayInGapM },
    siteLayers,
    nation,
    /** The real ground, how it falls, and the layout fitted to it. */
    heights,
    slope,
    ground,
    levels,
    groundPicture,
    /** What the open maps say: found, clear, or not answered. */
    landChecks: checks,
    found,
    /** What's on this land, for showing it on the plan. */
    land,
    viewOut,
    floodZones,
    mapFloodZones,
    /** What the map calls while something is being dragged: part of one undo. */
    moveBoundary: useCallback((b: BNGPolygon) => edit((s) => onMovedLand(dragFrom.current ?? s, b.map(quantizePoint)), true), [edit]),
    moveEntrance: useCallback((p: BNGPoint) => edit((s) => ({ ...s, entrance: quantizePoint(p) }), true), [edit]),
    dragRoads: useCallback((r: HandRoads) => setRoads(r, true), [setRoads]),
    dropSideRoad: useCallback((r: HandRoads) => sideRoadAdded(r, true), [sideRoadAdded]),
    /** Every piece of land kept clear, whoever marked it. Flooding is drawn by itself. */
    mapZones: useMemo(
      () => [
        ...restrictions.map((z) => ({ polygon: z.polygon, bars: z.bars ?? ("everything" as const) })),
        ...pipes.flatMap((p) => clearStrips(p).map((polygon) => ({ polygon, bars: "buildings" as const, quiet: true }))),
        ...keepOffLand(hits).map((z) => ({ polygon: z.polygon, bars: "everything" as const, quiet: true })),
      ],
      [restrictions, pipes, hits]
    ),
    removePipe: (i: number) => edit((s) => ({ ...s, pipes: s.pipes.filter((_, n) => n !== i) })),
    setFloodZone: (id: FloodZoneId, noHomes: boolean) => edit((s) => ({ ...s, floodOverrides: { ...s.floodOverrides, [id]: noHomes } })),
    removeZone: (i: number) => edit((s) => ({ ...s, restrictions: s.restrictions.filter((_, n) => n !== i) })),
    entrance: entranceShown,
    entranceIsOurs: entrance === null && suggestedEntrance !== null,
    output,
    layout: live.output?.layout ?? null,
    isRough: live.isRough,
    isArriving,
    metrics,
    moneyDefaults: defaults,
    /** Land value at the ends of what’s likely, and what moves it. */
    range,
    /** What the £ a home for extras is called: what we allowed for, until the user puts in their own. */
    extras: allowance > 0 && money.extraPerHome === null ? "Nitrogen credits" : "Extras",
    homes,
    /** What the mix of homes is counted from. Null in Scotland. */
    builtHere: useMemo(() => localHomes(localAuthority, regionOf(localAuthority)), [localAuthority]),
    /** The homes this site would have at the density usual here. Null where nobody says. */
    usualRange: hasSite ? density : null,
    openPercent: useMemo(() => (output && output.metrics.totalUnits > 0 ? unusedLandPercent(output.layout, boundary) : null), [output, boundary]),
    checks: ruleChecks,
    rules,
    crossed,
    tightPlotIds,
    noHomesReason,
    isWorking,
    /** The design on screen is a proper answer, so its figures can be compared. */
    isProper: live.isProper,
    isImproving: live.isImproving,
    /** Keep this design on screen, even if a better one turns up. */
    holdStill: setIsAsked,
    error: live.error,
    retry: live.retry,
    options,
    optionsAreOld,
    chooseDesign: (d: DesignOption) => {
      if (!d.plan) edit(NO_ROADS);
      else if (entranceShown) setRoads(fromPlan(entranceShown, d.plan));
      setSelectedRoad(null);
    },
    /** The user has moved a road, so the engine leaves them alone. */
    roadsAreTheirs: roadEnd !== null && !options.some((o) => o.showing),
    /** Roads the user has set, and what the app can do for them. Null while they're the app's own. */
    finishing:
      roadEnd !== null && !options.some((o) => o.showing) && homes > 0
        ? { joined, /** Not on a design that has only been opened. */ offer: past.length > 0 || !joined, isWorking: isFinishing, canStart: finished?.key !== roadsKey && !isFinishing && sideRoads.length < MAX_SIDE_ROADS, note: finished?.key === roadsKey ? finished.note : null, start: () => void finishRoads() }
        : null,
    redesign: () => {
      edit(NO_ROADS);
      setSelectedRoad(null);
      setAddingSideRoad(false);
    },
    roads,
    canAddRoad: homes > 0 && roads !== null && roads.sideRoads.length < MAX_SIDE_ROADS,
    /** The roads are fixed, so moving the entrance moves them. Otherwise it's designed again from there. */
    roadsAreSet: roadEnd !== null,
    setRoads,
    roadProblem,
    noRoads,
    /** Why the road being dragged won't follow the finger. */
    roadStop,
    setRoadStop,
    selectedRoad: selectedRoad !== null && roads?.sideRoads[selectedRoad - 1] ? selectedRoad : null,
    selectRoad: setSelectedRoad,
    removeSelectedRoad: () => {
      if (roads && selectedRoad) setRoads(removeSideRoad(roads, selectedRoad));
      setSelectedRoad(null);
    },
    addingSideRoad,
    setAddingSideRoad: (on: boolean) => {
      setAddingSideRoad(on);
      setRoadStop(null);
    },
    sideRoadTapped,
    share: () => buildShareUrl(asShown),
    packed,
    savedId,
    setSavedId,
    load,
    loadUnsaved,
    open: useCallback(
      (e: ExampleSite) => {
        step({
          do: "edit",
          change: (s) => ({
            ...s,
            ...NO_ROADS,
            boundary: e.boundary,
            entrance: e.entrance,
            floodOverrides: {},
            pipes: [],
            restrictions: e.zones.map((z) => ({ ...z, label: z.bars === "buildings" ? "No homes here" : "Nothing here", hardness: "hard", reason: "choice" })),
          }),
        });
        setName(`${e.name}, ${e.place}`);
        newLand();
        stopDrawing();
        setLookingElsewhere(false);
        show({ fit: e.boundary });
      },
      [newLand, setName, show, stopDrawing]
    ),
  };
}

export type Site = ReturnType<typeof useSite>;
