"use client";

// "Grid Runner" — the one main UI, mobile-first dark neon map app. Full-
// bleed OS map as the hero, a floating top pill (wordmark, postcode
// search, live dot), and a draggable bottom sheet (floating left panel
// at 768px+) carrying the stats, mix controls and compliance line. See
// CLAUDE.md "Default view dead simple... compliance shown as colour."
//
// The generative logic itself (engine, worker, hooks, optimiser, the OS
// map/vector overlay) is untouched by this rebuild — this file only
// wires those existing pieces into the new presentation.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SiteCanvas, type DrawMode } from "@/components/plot-line/SiteCanvas";
import { Scene3D } from "@/components/plot-line/Scene3D";
import { BottomSheet, type SheetSnap } from "@/components/plot-line/BottomSheet";
import { PostcodeSearch } from "@/components/plot-line/PostcodeSearch";
import { MetricsPanel } from "@/components/plot-line/MetricsPanel";
import { ComplianceList } from "@/components/plot-line/ComplianceList";
import { ProvenanceSummary } from "@/components/plot-line/ProvenanceDisclosure";
import { useEngineWorker } from "@/hooks/useEngineWorker";
import { useLiveLayout } from "@/hooks/useLiveLayout";
import { useAutoEntrance } from "@/hooks/useAutoEntrance";
import { useMixState } from "@/hooks/useMixState";
import { useOptimizer } from "@/hooks/useOptimizer";
import { SIZE_TIERS } from "@/engine/sizeTiers";
import { readStoredMapTheme, storeMapTheme } from "@/components/plot-line/mapFilter";
import { readHashSiteState, readStoredSiteState, storeSiteState, writeHashSiteState, buildShareUrl, quantizePoint, type SiteState } from "@/components/plot-line/siteState";
import { getComplianceCopy, describeSizeMix, MIX_CARD_COPY, BUNGALOW_TOGGLE_HELP } from "@/copy/labels";
import { resolveJurisdiction } from "@/rules/jurisdictions";
import { appraisalProvenance, planningProvenance } from "@/rules/jurisdictions/provenance";
import { schemeSizeBandForUnits, type MarketBand } from "@/rules/jurisdictions/types";
import type { BNGPoint, BNGPolygon, EngineInputs, ComplianceCheck, DesignOption, Restriction, RestrictionBars } from "@/engine/types";
import { geo, unusedLandPercent } from "@/engine";
import { checkRoads } from "@/engine/userRoads";
import { addSideRoad, handRoadPaths, removeSideRoad, squareEnds, fromPlan, MAX_SIDE_ROADS, type HandRoads } from "@/lib/handRoads";
import { GRID_KEEPCLEAR } from "@/components/plot-line/gridColors";
import { SiteLayersCard } from "@/components/plot-line/SiteLayersCard";
import { useSiteLayers } from "@/hooks/useSiteLayers";
import { isNoHomes, type FloodOverrides } from "@/lib/siteLayers/floodPolicy";
import { isSteepSite } from "@/lib/siteLayers/slopePolicy";
import { handRoadInputs, siteEngineInputs, FIXED_SIDE_GAP_TIER } from "@/lib/siteEngineInputs";
import type { FloodZoneId } from "@/lib/siteLayers/types";

const gbp = (n: number) => `£${Math.round(n).toLocaleString()}`;

/** The biggest real scheme the engine has been compared with is 4.55ha (Pond Bridge, see test-sites/README.md). Beyond that it is untested. */
const LARGE_SITE_THRESHOLD_HA = 5;

/**
 * How much of a site a blocked flood zone has to cover before a "zero
 * homes" result is blamed on flood policy rather than site shape/size —
 * see blockedFloodPct's own comment where it's used. Not a sourced
 * figure, just a high enough bar that a site genuinely blocked almost
 * everywhere gets the honest flood message instead of the misleading
 * turning-circle one.
 */
const FLOOD_BLOCKS_SITE_THRESHOLD_PCT = 90;

/**
 * Checks that are genuinely per-plot (a specific home's own GIA/garden/
 * parking falls short) rather than scheme-structural (road/topology/
 * turning-head/etc). Drives both tightPlotIds (the map's amber outlines)
 * and the compliance line's "N homes a bit tight" vs a more serious
 * message — see ComplianceCheck.affectedPlotIds' own doc comment.
 */
const PER_PLOT_CHECK_IDS = new Set(["ndss-gia", "garden-depth", "parking"]);

function unionAffectedPlotIds(compliance: ComplianceCheck[]): Set<string> {
  const ids = new Set<string>();
  for (const check of compliance) {
    if (PER_PLOT_CHECK_IDS.has(check.id) && check.affectedPlotIds) {
      for (const id of check.affectedPlotIds) ids.add(id);
    }
  }
  return ids;
}

// Audit: was a user-facing "Plot spacing" control (Tighter/Typical/
// Roomier, see EngineInputs.sideGapTier). Hidden per CLAUDE.md's "default
// view dead simple... challenge every screen and every click" — a
// first-time developer has no way to judge between three spacing
// presets, two of which (typical/roomier) are this engine's own unsourced
// modelling choices rather than a planning standard (see rules.ts's
// SIDE_GAP_TIER_M comment). Fixed at "tighter" — the ONE sourced value
// (the documented ~1m fire/visual-separation convention) and the same
// default this already was, so hiding the control changes no behaviour.
// The engine still accepts all three tiers via EngineInputs.sideGapTier
// for a future "advanced" surface — only the front-and-centre control is
// removed.
// (FIXED_SIDE_GAP_TIER now lives in lib/siteEngineInputs.ts, shared with the share-link test.)

type RoadState = Pick<SiteState, "roadEnd" | "roadBend" | "sideRoads">;
const NO_ROAD: RoadState = { roadEnd: null, roadBend: null, sideRoads: [] };

export default function Home() {
  const [boundary, setBoundary] = useState<BNGPolygon>([]);
  const [entrance, setEntrance] = useState<BNGPoint | null>(null);
  // The roads once the user has moved, bent or added one. From then on
  // they are theirs: nothing but another edit or "Reset road" changes
  // them. No roadEnd = the engine chooses the road.
  const [road, setRoad] = useState<RoadState>(NO_ROAD);
  const { roadEnd } = road;
  // The side road last touched (1 = the first), so it can be removed.
  const [selectedRoad, setSelectedRoad] = useState<number | null>(null);
  const [addingSideRoad, setAddingSideRoad] = useState(false);
  const [mode, setMode] = useState<DrawMode>("boundary");
  const [isDragging, setIsDragging] = useState(false);
  const [view3D, setView3D] = useState(false);

  // "Keep clear" zones — see SiteCanvas's own "restriction" draw mode.
  // Every zone drawn through this UI is always hard+choice (land the
  // user is choosing to set aside, with the engine fully enforcing it —
  // see EngineInputs.restrictions/Restriction's own doc comments);
  // `restrictions` holds completed zones, `draftRestriction` the points
  // placed so far for the one currently being drawn.
  const [restrictions, setRestrictions] = useState<Restriction[]>([]);
  const [draftRestriction, setDraftRestriction] = useState<BNGPolygon>([]);

  // Site Layers flood-zone switches the user changed from their default
  // (see floodPolicy.ts). Saved and shared with the rest of the site
  // (siteState.ts v5), so a recipient gets the sender's home count.
  const [floodOverrides, setFloodOverrides] = useState<FloodOverrides>({});

  // Must start "dark" (matching SSR, which has no window/localStorage)
  // rather than reading the stored preference in a lazy initializer —
  // same hydration-mismatch reasoning as BottomSheet's isDesktop state:
  // a returning user whose stored preference is "light" would make the
  // CLIENT's first render disagree with the server-rendered HTML. The
  // synchronous setState below runs post-hydration (a later commit), so
  // it corrects to the real preference without that risk — one frame of
  // "dark" before it flips, not an error.
  const [mapDark, setMapDark] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMapDark(readStoredMapTheme() === "dark");
  }, []);
  const handleToggleMapTheme = useCallback(() => {
    setMapDark((prev) => {
      const next = !prev;
      storeMapTheme(next ? "dark" : "light");
      return next;
    });
  }, []);

  const [marketBand] = useState<MarketBand>(2);
// Defaults to "peek" (not "half") so the map stays at least ~60% of
  // the screen height at rest, per the brief's "always the hero" — the
  // user can drag/tap it up to half or full themselves.
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("peek");
  const [showDetail, setShowDetail] = useState(false);

  const [flyTo, setFlyTo] = useState<{ center: BNGPoint; resolution?: number; key: number } | undefined>(undefined);
  const flyToKeyRef = useRef(0);

  const worker = useEngineWorker();
  const mix = useMixState();
  const optimizer = useOptimizer(worker);

  // Save/share (Audit Part 5): restore once on mount, from the URL hash
  // if a shared link brought the user here, else from the one
  // localStorage auto-save slot — hash always wins, since a shared link
  // should show what was shared, not the viewer's own last site. Runs
  // post-hydration like mapDark's own restore effect above; boundary/
  // entrance/mode already start at values identical on server and
  // client, so there's no hydration-mismatch risk in overwriting them
  // here.
  //
  // `restored` (real state, not a ref) is the guard that makes this safe
  // under React's dev-only Strict Mode double-invoke of effects: a ref
  // set synchronously inside this effect would already read "true" by
  // the time the auto-save effect below runs IN THE SAME commit — but
  // auto-save's closure would still be holding render 1's blank
  // boundary/mix values, so it would write blank state to localStorage
  // regardless of the ref, right before Strict Mode's second invocation
  // of THIS effect reads that now-corrupted localStorage back. A real
  // setState doesn't apply until the next commit, so the auto-save
  // effect below never observes `restored === true` until the SAME
  // commit that also carries the final restored boundary/entrance/mix
  // values — there's no window where it can fire with stale data. Found
  // via a real Playwright test (seed localStorage, reload, assert the
  // site is still there) that failed without this guard.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const hashState = readHashSiteState();
    const state = hashState ?? readStoredSiteState();
    if (state) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBoundary(state.boundary);
      setEntrance(state.entrance);
      // "done" whenever there's a real boundary, even with no entrance
      // of its own — auto-entrance (see below) suggests one immediately,
      // and the suggested marker only renders/drags in "done" mode.
      setMode(state.boundary.length >= 3 ? "done" : "boundary");
      mix.setMode(state.mixMode);
      for (const tier of SIZE_TIERS) mix.setTierWeight(tier, state.sizeMix[tier] ?? 0);
      mix.setIncludeBungalows(state.includeBungalows);
      setRestrictions(state.restrictions);
      setFloodOverrides(state.floodOverrides);
      setRoad({ roadEnd: state.roadEnd, roadBend: state.roadBend, sideRoads: state.sideRoads });
      if (hashState) storeSiteState(state); // a shared link becomes the new auto-save going forward
      // Show the restored site, not the default map position — a shared
      // link that opens somewhere else entirely reads as "it's empty".
      if (state.boundary.length >= 3) {
        const xs = state.boundary.map((p) => p[0]);
        const ys = state.boundary.map((p) => p[1]);
        const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        flyToKeyRef.current += 1;
        setFlyTo({
          center: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2],
          resolution: Math.min(20, Math.max(0.25, span / 250)), // site fills ~250px of a phone-width map
          key: flyToKeyRef.current,
        });
      }
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save: write the one localStorage slot on every real change to
  // the site's own state, once restoration has had its chance to run
  // first (see `restored` above). Skipped while isDragging — a drag
  // fires onBoundaryChange on every pointer move, and the drag's own
  // release already leaves boundary/entrance at their final value a
  // moment later, which this effect then catches via the isDragging
  // transition itself re-running it.
  useEffect(() => {
    if (!restored || isDragging) return;
    storeSiteState({ boundary, entrance, mixMode: mix.mode, sizeMix: mix.sizeMix, includeBungalows: mix.includeBungalows, restrictions, floodOverrides, ...road });
  }, [restored, boundary, entrance, mix.mode, mix.sizeMix, mix.includeBungalows, restrictions, floodOverrides, road, isDragging]);

  // Site Layers (slope + flood, Wales only for v0) — fetched once the
  // boundary is finished and not mid-drag. Flood zones switched to "No
  // homes here" become engine restrictions (bars: "buildings" — gardens,
  // parking and roads may still sit on the land, the homes may not),
  // using each zone's convex cover rectangles, never its raw outline
  // (see FloodZoneLayer.cover). Kept apart from the user's own drawn
  // keep-clear zones: not saved/shared, re-derived from the live data.
  const siteLayers = useSiteLayers(boundary, mode === "done" && !isDragging);
  const handleToggleFloodZone = useCallback((id: FloodZoneId, noHomes: boolean) => {
    setFloodOverrides((o) => ({ ...o, [id]: noHomes }));
  }, []);
  const floodZones = useMemo(() => (siteLayers.status === "ok" ? siteLayers.flood.zones : []), [siteLayers]);
  const mapFloodZones = useMemo(
    () => floodZones.map((z) => ({ polygons: z.polygons, zone: z.zone, noHomes: isNoHomes(z, floodOverrides) })),
    [floodZones, floodOverrides]
  );
  const liveInputs = useMemo(
    () =>
      siteEngineInputs(
        { mixMode: mix.mode, sizeMix: mix.sizeMix, includeBungalows: mix.includeBungalows, restrictions, floodOverrides, ...road },
        floodZones,
        marketBand
      ),
    [mix.mode, mix.sizeMix, mix.includeBungalows, restrictions, floodOverrides, road, floodZones, marketBand]
  );
  const engineRestrictions = liveInputs.restrictions;

  // Auto-entrance: only searches once a real boundary exists AND the
  // user hasn't set their own entrance — a user drag/tap always wins
  // outright (see handleEntranceChange below), at which point this stops
  // searching entirely (entrance is no longer null, so `enabled` goes
  // false) rather than racing the user's own choice.
  const autoEntrance = useAutoEntrance(worker, boundary, liveInputs, {
    enabled: boundary.length >= 3 && entrance === null,
    isDragging,
  });
  // The suggestion is snapped to the share link's 0.1m grid, same as a
  // user-placed entrance (see quantizePoint), and the share link pins it
  // (see handleShare): suggestEntrance has a time budget, so a slower
  // device could otherwise suggest a different entrance and get a
  // different home count from the same link.
  const suggestedEntrance = useMemo(
    () => (autoEntrance.suggestion ? quantizePoint(autoEntrance.suggestion.entrance) : null),
    [autoEntrance.suggestion]
  );
  const effectiveEntrance = entrance ?? suggestedEntrance;
  const entranceIsSuggested = entrance === null && autoEntrance.suggestion !== null;

  const liveLayout = useLiveLayout(worker, { boundary, entrance: effectiveEntrance, inputs: liveInputs, isDragging });

  // "Refining" glow: a one-shot 2s ring (see globals.css's .grid-refining,
  // already a one-shot per the motion hard limits) around the map while a
  // just-released drag's draft result is replaced by the full-quality
  // recalculation. pendingRefineRef is armed on drag release and consumed
  // the next time isComputing flips back to false (the full result has
  // landed) — never on the plain-input-change recomputes that happen
  // outside a drag.
  const pendingRefineRef = useRef(false);
  const [refining, setRefining] = useState(false);
  const handleDragStateChange = useCallback((dragging: boolean) => {
    setIsDragging(dragging);
    if (dragging) {
      // Dragging an existing boundary corner/entrance is itself a map
      // interaction — collapse an overlapping sheet the same as a tap
      // does (handleMapInteraction below), so the map stays visible
      // the moment the user actually starts working on it.
      setSheetSnap("peek");
    } else {
      pendingRefineRef.current = true;
    }
  }, []);

  // Any tap on the map (adding a boundary point, setting the entrance,
  // or just tapping while in "done" mode) drops an overlapping sheet
  // back to peek — "the map is always one gesture away."
  const handleMapInteraction = useCallback(() => {
    setSheetSnap("peek");
  }, []);
  useEffect(() => {
    if (liveLayout.isComputing || !pendingRefineRef.current) return;
    pendingRefineRef.current = false;
    setRefining(true);
    const t = setTimeout(() => setRefining(false), 2000);
    return () => clearTimeout(t);
  }, [liveLayout.isComputing]);

  const output = liveLayout.output;
  const metrics = output?.metrics ?? null;

  const tightPlotIds = useMemo(() => (output ? unionAffectedPlotIds(output.compliance) : new Set<string>()), [output]);

  const complianceStatus = useMemo((): { dot: "green" | "amber" | "red" | "none"; text: string } => {
    if (!output) return { dot: "none", text: "Draw a boundary to see compliance — the entrance is suggested for you." };
    const structuralFail = output.compliance.find((c) => !PER_PLOT_CHECK_IDS.has(c.id) && c.status === "fail");
    if (structuralFail) return { dot: "red", text: getComplianceCopy(structuralFail).detail };
    if (tightPlotIds.size > 0) {
      return { dot: "amber", text: `${tightPlotIds.size} home${tightPlotIds.size === 1 ? "" : "s"} a bit tight.` };
    }
    // The engine itself has no notion of slope (flat-site assumption
    // throughout layout generation) — this is a UI-only heads-up on top
    // of an otherwise all-green result, not a new compliance rule, so it
    // only kicks in once nothing else is already flagged above. See
    // SLOPE_STEEP_THRESHOLD_PCT's own comment: the 25% line is a
    // judgement call, not a sourced standard. Left green when slope data
    // isn't available yet (siteLayers.status !== "ok") rather than
    // guessing.
    if (siteLayers.status === "ok" && isSteepSite(siteLayers.slope.steeperThan1in15Pct)) {
      return {
        dot: "amber",
        text: "All the rules we check are met. Slope isn't modelled yet, so check levels before relying on this layout.",
      };
    }
    return { dot: "green", text: "All rules met." };
  }, [output, tightPlotIds, siteLayers]);

  // Flood honesty for the zero-homes message: a blocked ("No homes
  // here") flood zone can eat enough of the buildable area that the
  // engine reports 0 homes — but flood restrictions are "buildings"-
  // bars (gardens/parking/roads may still sit on that land, see
  // floodPolicy.ts's floodRestrictions), so they never actually trip
  // generateLayout.ts's own "turning-head-no-fit" check, which only
  // looks at "everything"-bars restrictions blocking the road corridor.
  // Confirmed empirically (scripts/optimizer-timing.ts's sibling probe,
  // not committed): a fully-flood-blocked site instead reports
  // "area-too-small" or "frontage-too-narrow" — labels that read just
  // as misleadingly as a turning-circle message when the real story is
  // "this is all flood zone". So this override is deliberately
  // cause-agnostic: whenever homes are 0 AND blocked flood zones cover
  // (nearly) the whole site, show the flood message regardless of which
  // internal cause label generateLayout.ts assigned — fixed here,
  // client-side, using data the engine doesn't see at all (which zones
  // the user has switched to block homes), not in generateLayout.ts.
  // blockedFloodPct is deliberately approximate: the largest single
  // blocked zone's own percent-of-site figure, not a true polygon union
  // (zones can overlap — e.g. river Zone 3 sitting inside surface-water
  // Zone 2 — and working that out exactly isn't worth it just to decide
  // which message to show).
  const blockedFloodPct = useMemo(
    () => floodZones.filter((z) => isNoHomes(z, floodOverrides)).reduce((max, z) => Math.max(max, z.percent), 0),
    [floodZones, floodOverrides]
  );
  const zeroHomesMessage = useMemo(() => {
    if (!metrics || metrics.totalUnits !== 0) return null;
    if (metrics.zeroHomesCause !== "road-breaks-rule" && blockedFloodPct >= FLOOD_BLOCKS_SITE_THRESHOLD_PCT) {
      return "All of this site is in a flood zone where we block new homes by default. Different rules can apply to previously developed land (TAN 15 §10.23), which this tool doesn't model yet. Switch the flood zones off to see a layout anyway.";
    }
    return metrics.zeroHomesReason;
  }, [metrics, blockedFloodPct]);

  const boundaryAreaHectares = useMemo(() => (boundary.length >= 3 ? geo.area(boundary) / 10000 : 0), [boundary]);
  const isLargeSite = boundaryAreaHectares > LARGE_SITE_THRESHOLD_HA;

  // Any design can be edited by hand. Until the user does, the handles sit
  // on the engine's own roads.
  const nothingHere = useMemo(
    () => engineRestrictions.filter((r) => r.hardness === "hard" && r.bars !== "buildings").map((r) => r.polygon),
    [engineRestrictions]
  );
  const shownRoads = useMemo((): HandRoads | null => {
    if (!effectiveEntrance) return null;
    if (roadEnd) return { entrance: effectiveEntrance, end: roadEnd, bend: road.roadBend, sideRoads: road.sideRoads };
    return output?.plan && output.metrics.totalUnits > 0 ? fromPlan(effectiveEntrance, output.plan) : null;
  }, [effectiveEntrance, roadEnd, road, output]);

  // The engine's designs for this land, kept while the user tries them out or drags one about.
  const landKey = useMemo(() => {
    const land: EngineInputs = { ...liveInputs, roadEnd: undefined, roadBend: undefined, sideRoads: undefined };
    return JSON.stringify([boundary, effectiveEntrance, land]);
  }, [boundary, effectiveEntrance, liveInputs]);
  const [designs, setDesigns] = useState<{ key: string; options: DesignOption[] } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (output?.options && !liveLayout.isComputing && !isDragging) setDesigns({ key: landKey, options: output.options });
  }, [output, landKey, liveLayout.isComputing, isDragging]);
  const shownDesigns = designs?.key === landKey ? designs.options : [];
  const unusedPercent = useMemo(
    () => (output && output.metrics.totalUnits > 0 ? unusedLandPercent(output.layout, boundary) : null),
    [output, boundary]
  );
  const roadProblem = roadEnd && metrics?.zeroHomesCause === "road-breaks-rule" ? metrics.zeroHomesReason : null;

  const jurisdiction = useMemo(() => resolveJurisdiction("pembrokeshire"), []);
  const schemeSizeBand = metrics ? schemeSizeBandForUnits(metrics.totalUnits) : "1";
  const appraisalEntries = useMemo(
    () => appraisalProvenance(jurisdiction, schemeSizeBand, marketBand),
    [jurisdiction, schemeSizeBand, marketBand]
  );
  const planningEntries = useMemo(() => planningProvenance(jurisdiction), [jurisdiction]);

  const canFinishBoundary = mode === "boundary" && boundary.length >= 3;
  const canFinishRestriction = mode === "restriction" && draftRestriction.length >= 3;

  // Every point is snapped to the share link's 0.1m grid as it's placed
  // or dragged (see quantizePoint) — so what the sender sees is exactly
  // what a recipient of their link decodes.
  const handleBoundaryChange = useCallback((b: BNGPolygon) => setBoundary(b.map(quantizePoint)), []);
  const handleEntranceDrag = useCallback((p: BNGPoint) => setEntrance(quantizePoint(p)), []);
  // Any edit fixes every road: the parts that aren't being held must stay
  // exactly where the user can see them.
  const handleRoadsChange = useCallback((r: HandRoads) => {
    setEntrance(r.entrance);
    setRoad({ roadEnd: r.end, roadBend: r.bend, sideRoads: r.sideRoads });
  }, []);
  const handleSideRoadAdded = useCallback((roads: HandRoads) => {
    handleRoadsChange(roads);
    setSelectedRoad(roads.sideRoads.length);
    setAddingSideRoad(false);
  }, [handleRoadsChange]);
  // A tap, not a drag: the longest side road that fits, square to its road.
  const handleSideRoadTap = useCallback(
    (roads: HandRoads, from: number, at: number) => {
      const options = squareEnds(roads, from, at).map((end) => addSideRoad(roads, from, at, end));
      const fits = options.find((r) => !checkRoads(handRoadPaths(r), r.sideRoads, boundary, nothingHere).fault);
      handleSideRoadAdded(fits ?? options[options.length - 4]);
    },
    [boundary, nothingHere, handleSideRoadAdded]
  );
  const chooseDesign = (d: DesignOption) => {
    if (effectiveEntrance) handleRoadsChange(fromPlan(effectiveEntrance, d.plan));
    setSelectedRoad(null);
  };
  const clearRoads = useCallback(() => {
    setRoad(NO_ROAD);
    setSelectedRoad(null);
    setAddingSideRoad(false);
  }, []);

  const handleReset = useCallback(() => {
    setBoundary([]);
    setEntrance(null);
    clearRoads();
    setMode("boundary");
    setRestrictions([]);
    setDraftRestriction([]);
    setFloodOverrides({});
  }, [clearRoads]);

  const handleStartRestrictionZone = useCallback(() => {
    setDraftRestriction([]);
    setMode("restriction");
  }, []);

  // "No homes here" (bars: "buildings", the default choice — right for a
  // sewer/drain, where only the building itself must stay off) vs
  // "Nothing here" (bars: "everything" — right for trees, ecology, a
  // flood zone, where the land itself is excluded, not just its
  // buildings). See Restriction.bars' own doc comment in engine/types.ts.
  const handleFinishRestrictionZone = useCallback(
    (bars: RestrictionBars) => {
      if (draftRestriction.length < 3) return;
      const label = bars === "buildings" ? "No homes here" : "Nothing here";
      setRestrictions((rs) => [...rs, { polygon: draftRestriction, label, hardness: "hard", reason: "choice", bars }]);
      setDraftRestriction([]);
      setMode("done");
    },
    [draftRestriction]
  );

  const handleRemoveRestriction = useCallback((index: number) => {
    setRestrictions((rs) => rs.filter((_, i) => i !== index));
  }, []);

  const [shareCopied, setShareCopied] = useState(false);
  const shareCopiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleShare = useCallback(() => {
    // effectiveEntrance, not entrance: pins a suggested entrance into the
    // link so the recipient doesn't re-run the time-budgeted search. The
    // roads go in too, so they see this design and not one of their own.
    const shown = roadEnd ? road : output?.plan ? { roadEnd: output.plan.roadEnd, roadBend: output.plan.roadBend ?? null, sideRoads: output.plan.sideRoads ?? [] } : NO_ROAD;
    const state: SiteState = { boundary, entrance: effectiveEntrance, mixMode: mix.mode, sizeMix: mix.sizeMix, includeBungalows: mix.includeBungalows, restrictions, floodOverrides, ...shown };
    // Always sync the address bar to the current state — a visible,
    // copy-able fallback if the clipboard write below fails (no
    // permission, insecure context) or isn't available at all.
    writeHashSiteState(state);
    navigator.clipboard
      ?.writeText(buildShareUrl(state))
      .then(() => {
        setShareCopied(true);
        if (shareCopiedTimeoutRef.current) clearTimeout(shareCopiedTimeoutRef.current);
        shareCopiedTimeoutRef.current = setTimeout(() => setShareCopied(false), 1500);
      })
      .catch(() => {});
  }, [boundary, effectiveEntrance, mix.mode, mix.sizeMix, mix.includeBungalows, restrictions, floodOverrides, road, roadEnd, output]);

  const handlePostcodeFound = useCallback(
    (center: BNGPoint) => {
      flyToKeyRef.current += 1;
      setFlyTo({ center, resolution: 2, key: flyToKeyRef.current });
    },
    [flyToKeyRef]
  );

  const handleRunOptimizer = useCallback(() => {
    if (!effectiveEntrance || boundary.length < 3) return;
    const inputs: EngineInputs = { localAuthority: "pembrokeshire", marketBand, sideGapTier: FIXED_SIDE_GAP_TIER, quality: "full", restrictions: engineRestrictions, ...(roadEnd ? handRoadInputs(road) : output?.plan) };
    optimizer.run(boundary, effectiveEntrance, inputs);
  }, [boundary, effectiveEntrance, marketBand, optimizer, engineRestrictions, road, roadEnd, output]);

  // The "best mix" card's numbers belong to one road, so search again when
  // the user lets go of a moved road (or resets it).
  const roadKey = roadEnd && entrance ? JSON.stringify([entrance, road]) : "";
  const optimizedRoadKeyRef = useRef("");
  useEffect(() => {
    if (isDragging || optimizedRoadKeyRef.current === roadKey) return;
    optimizedRoadKeyRef.current = roadKey;
    if (mix.mode === "auto" && optimizer.result) handleRunOptimizer();
  }, [isDragging, roadKey, mix.mode, optimizer.result, handleRunOptimizer]);

  const handleToggleAuto = useCallback(() => {
    const turningOn = mix.mode !== "auto";
    mix.setMode(turningOn ? "auto" : "manual");
    if (turningOn) handleRunOptimizer();
  }, [mix, handleRunOptimizer]);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-ink">
      {/*
        2D and 3D are mutually exclusive, never both mounted — each owns
        a real GPU context (OpenLayers' tile/vector canvases vs three's
        WebGL context), and running both at once on a phone is wasted
        work at best and a WebGL-context-limit risk at worst. Toggling
        away from 3D and back does lose camera position (no "preserve it
        across the toggle" requirement in the brief — only "live updates
        while viewing 3D", which this still gives in full), but drawing/
        dragging stays 2D-only either way, so nothing is lost by
        remounting on re-entry.
      */}
      {view3D ? (
        <Scene3D
          boundary={boundary}
          entrance={effectiveEntrance}
          layout={output?.layout ?? null}
          tightPlotIds={tightPlotIds}
          dark={mapDark}
          restrictionZones={restrictions.map((r) => r.polygon)}
        />
      ) : (
        <SiteCanvas
          boundary={boundary}
          entrance={effectiveEntrance}
          layout={output?.layout ?? null}
          mode={mode}
          onAddBoundaryPoint={(p) => setBoundary((b) => [...b, quantizePoint(p)])}
          onSetEntrance={(p) => {
            setEntrance(quantizePoint(p));
            setMode("done");
          }}
          restrictions={restrictions.map((r) => r.polygon)}
          draftRestriction={draftRestriction}
          onAddRestrictionPoint={(p) => setDraftRestriction((d) => [...d, quantizePoint(p)])}
          onBoundaryChange={handleBoundaryChange}
          onEntranceChange={handleEntranceDrag}
          roads={mode === "done" ? shownRoads : null}
          onRoadsChange={handleRoadsChange}
          selectedRoad={selectedRoad}
          onSelectRoad={setSelectedRoad}
          addingSideRoad={addingSideRoad}
          onSideRoadAdded={handleSideRoadAdded}
          onSideRoadTap={handleSideRoadTap}
          roadProblem={roadProblem}
          onDragStateChange={handleDragStateChange}
          onMapInteraction={handleMapInteraction}
          flyTo={flyTo}
          tightPlotIds={tightPlotIds}
          dark={mapDark}
          floodZones={mapFloodZones}
          fill
        />
      )}

      {/*
        Refining glow: see the pendingRefineRef effect above. Inset by a
        few px rather than inset-0 — .grid-refining's box-shadow ring
        grows OUTWARD from this div's edges, so with edges flush against
        the viewport (inset-0) the whole ring would render off-screen and
        never actually be visible. Caught via a real browser screenshot
        right after a drag release, which showed no glow at all.
      */}
      <div
        className={`pointer-events-none absolute inset-3 z-[5] rounded-[20px] ${refining ? "grid-refining" : ""}`}
        aria-hidden
      />

      <div className="pointer-events-none absolute inset-0 z-10">
        {/* Top floating pill */}
        <div className="pointer-events-auto absolute inset-x-3 top-3 z-20 flex items-center gap-2 rounded-full border border-grid-border bg-sheet px-3 py-2 shadow-[0_0_20px_rgba(25,246,255,0.08)] md:left-1/2 md:right-auto md:w-[460px] md:-translate-x-1/2">
          <span className="shrink-0 text-xs font-bold tracking-[0.2em] text-grid-cyan">ARNOR</span>
          <PostcodeSearch
            onFound={handlePostcodeFound}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            inputClassName="min-w-0 flex-1 rounded-full border border-grid-border bg-ink/60 px-2.5 py-1 text-xs text-grid-text placeholder:text-grid-muted focus:border-grid-cyan focus:outline-none"
            buttonClassName="shrink-0 rounded-full bg-grid-cyan/90 px-2.5 py-1 text-xs font-semibold text-ink"
          />
          <span className="grid-live-dot h-2 w-2 shrink-0 rounded-full" aria-hidden title="Live" />
        </div>

        {/*
          Site Layers loading chip — visible on the map itself, since the
          sheet usually sits at "peek" where the card is half off-screen.
          Left, under the map hint and clear of the right-hand button column.
        */}
        {siteLayers.status === "loading" && (
          <div
            role="status"
            className="pointer-events-none absolute left-3 top-28 z-20 flex items-center gap-2 rounded-full border border-[#3d8bff]/60 bg-sheet px-3 py-1.5 text-xs text-grid-text"
          >
            <span className="grid-live-dot h-2 w-2 shrink-0 rounded-full" style={{ background: "#3d8bff" }} aria-hidden />
            Checking slope &amp; flood…
          </div>
        )}

        {/* Draw-flow action buttons */}
        <div className="pointer-events-auto absolute right-3 top-16 z-20 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setView3D((v) => !v)}
            aria-pressed={view3D}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold shadow-[0_0_16px_rgba(139,92,255,0.35)] ${
              view3D ? "border-grid-violet bg-grid-violet text-ink" : "border-grid-border bg-sheet text-grid-text"
            }`}
          >
            {view3D ? "2D" : "3D"}
          </button>
          <button
            type="button"
            onClick={handleToggleMapTheme}
            aria-pressed={mapDark}
            className="rounded-full border border-grid-border bg-sheet px-3 py-1.5 text-xs font-medium text-grid-text"
          >
            Map: {mapDark ? "Dark" : "Light"}
          </button>
          {mode === "done" && roadEnd && (
            <button
              type="button"
              onClick={clearRoads}
              className="rounded-full border border-grid-cyan bg-sheet px-3 py-1.5 text-xs font-semibold text-grid-cyan"
              title="Design the roads again, from the same entrance"
            >
              Redesign
            </button>
          )}
          {mode === "done" && !view3D && shownRoads && road.sideRoads.length < MAX_SIDE_ROADS && (
            <button
              type="button"
              aria-pressed={addingSideRoad}
              onClick={() => {
                setSelectedRoad(null);
                setAddingSideRoad((v) => !v);
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                addingSideRoad ? "border-grid-cyan bg-grid-cyan text-ink" : "border-grid-border bg-sheet text-grid-text"
              }`}
              title="Add a side road: tap a road, then drag it out"
            >
              {addingSideRoad ? "Cancel" : "+ Side road"}
            </button>
          )}
          {mode === "done" && !view3D && selectedRoad !== null && shownRoads?.sideRoads[selectedRoad - 1] && (
            <button
              type="button"
              onClick={() => {
                handleRoadsChange(removeSideRoad(shownRoads, selectedRoad));
                setSelectedRoad(null);
              }}
              className="rounded-full border border-[#ff3b5c] bg-sheet px-3 py-1.5 text-xs font-semibold text-[#ff8095]"
              title="Remove the highlighted side road, and any that leave it"
            >
              Remove side road
            </button>
          )}
          {canFinishBoundary && (
            <button
              type="button"
              onClick={() => setMode("done")}
              className="rounded-full bg-grid-cyan px-3 py-1.5 text-xs font-semibold text-ink shadow-[0_0_16px_rgba(25,246,255,0.5)]"
            >
              Finish boundary
            </button>
          )}
          {mode === "done" && boundary.length >= 3 && (
            <button
              type="button"
              onClick={handleStartRestrictionZone}
              className="rounded-full border border-grid-border bg-sheet px-3 py-1.5 text-xs font-medium text-grid-text"
              title="Mark land to keep clear — sewer, trees, buffers"
            >
              + Keep clear
            </button>
          )}
          {mode === "restriction" && (
            <>
              {canFinishRestriction && (
                <>
                  <button
                    type="button"
                    onClick={() => handleFinishRestrictionZone("buildings")}
                    style={{ backgroundColor: GRID_KEEPCLEAR, boxShadow: "0 0 16px rgba(111,168,184,0.5)" }}
                    className="rounded-full px-3 py-1.5 text-xs font-semibold text-ink"
                    title="Only the house itself must stay off this land — a road, driveway or garden may cross or run along it. Right for a sewer or drain."
                  >
                    No homes here
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFinishRestrictionZone("everything")}
                    className="rounded-full border px-3 py-1.5 text-xs font-semibold text-ink"
                    style={{ borderColor: GRID_KEEPCLEAR, backgroundColor: "transparent", color: GRID_KEEPCLEAR }}
                    title="Nothing at all may be built or placed on this land — not even a road or a garden. Right for trees, an ecology buffer, or a flood zone."
                  >
                    Nothing here
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setDraftRestriction([]);
                  setMode("done");
                }}
                className="rounded-full border border-grid-border bg-sheet px-3 py-1.5 text-xs font-medium text-grid-muted"
              >
                Cancel
              </button>
            </>
          )}
          {boundary.length > 0 && (
            <button
              type="button"
              onClick={handleShare}
              className="rounded-full border border-grid-border bg-sheet px-3 py-1.5 text-xs font-medium text-grid-text"
            >
              {shareCopied ? "Copied!" : "Share"}
            </button>
          )}
          {boundary.length > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="rounded-full border border-grid-border bg-sheet px-3 py-1.5 text-xs font-medium text-grid-muted"
            >
              Reset
            </button>
          )}
        </div>

        <BottomSheet snap={sheetSnap} onSnapChange={setSheetSnap}>
          <div className="flex gap-2">
            <StatTile
              label="Homes"
              value={metrics ? String(metrics.totalUnits) : "—"}
              colorClass="text-grid-cyan"
              explain="How many homes this layout fits on the site, after every planning rule check."
            />
            <StatTile
              label="Most you can pay for the land"
              value={metrics ? gbp(metrics.residualLandValue) : "—"}
              colorClass="text-grid-lime"
              explain="The residual land value: what's left for the land once build costs and developer profit are taken out of the sales value. A simplified, single-point estimate, not a full cash-flow appraisal."
            />
            <StatTile
              label="Total sales value"
              value={metrics ? gbp(metrics.gdv) : "—"}
              colorClass="text-grid-magenta"
              explain="The gross development value: the total open-market sales value of every home in this layout."
            />
          </div>

          {shownDesigns.length > 1 && (
            <div className="mt-3 flex gap-2" role="group" aria-label="Designs">
              {shownDesigns.map((d) => {
                const showing = JSON.stringify(roadEnd ? { roadEnd: road.roadEnd, ...(road.roadBend && { roadBend: road.roadBend }), ...(road.sideRoads.length > 0 && { sideRoads: road.sideRoads }) } : output?.plan) === JSON.stringify(d.plan);
                return (
                  <button
                    key={d.label}
                    type="button"
                    aria-pressed={showing}
                    onClick={() => chooseDesign(d)}
                    className={`flex-1 rounded-xl border px-2 py-1.5 text-left ${showing ? "border-grid-cyan bg-grid-cyan/15" : "border-grid-border"}`}
                  >
                    <span className="block text-[11px] text-grid-muted">{d.label}</span>
                    <span className="block text-xs font-semibold text-grid-text">{d.homes} homes</span>
                    <span className="block text-[10px] text-grid-muted">{Math.round(d.roadM)}m road, {Math.round(d.openPercent)}% open</span>
                  </button>
                );
              })}
            </div>
          )}
          {liveLayout.isImproving && (
            <p role="status" className="mt-1.5 text-[11px] leading-snug text-grid-cyan">Trying more layouts to beat this one…</p>
          )}

          {unusedPercent !== null && (
            <p className="mt-1.5 text-[11px] leading-snug text-grid-muted" title="Land with no plot, road, pavement or turning circle on it, including greens and land kept clear.">
              Open land: <span className="font-semibold text-grid-text">{Math.round(unusedPercent)}%</span>
            </p>
          )}

          {metrics?.totalUnits === 0 && zeroHomesMessage && (
            <p className={`mt-1.5 text-[11px] leading-snug ${roadProblem ? "text-[#ff8095]" : "text-grid-amber"}`}>{zeroHomesMessage}</p>
          )}

          {metrics && metrics.totalUnits > 0 && metrics.mixNote && (
            <p className="mt-1.5 text-[11px] leading-snug text-grid-amber">{metrics.mixNote}</p>
          )}

          <SiteLayersCard state={siteLayers} overrides={floodOverrides} onToggleZone={handleToggleFloodZone} />

          {entranceIsSuggested && (
            <p className="mt-1.5 text-[11px] leading-snug text-grid-muted">
              Entrance suggested — drag it on the map if the real access point is somewhere else.
            </p>
          )}

          <div className="mt-4">
            <div className="mb-1.5 text-xs font-medium text-grid-text">Home sizes</div>
            <div className="flex gap-2">
              {SIZE_TIERS.map((tier) => {
                const selected = (mix.sizeMix[tier] ?? 0) > 0;
                return (
                  <button
                    key={tier}
                    type="button"
                    disabled={mix.mode === "auto"}
                    aria-pressed={selected}
                    onClick={() => mix.setTierWeight(tier, selected ? 0 : 1)}
                    className={`flex-1 rounded-full border px-2 py-1.5 text-xs transition-colors ${
                      selected ? "border-grid-cyan bg-grid-cyan/15 font-bold text-grid-cyan" : "border-grid-border text-grid-muted"
                    } ${mix.mode === "auto" ? "opacity-50" : ""}`}
                  >
                    {tier}
                  </button>
                );
              })}
            </div>
            {mix.mode !== "auto" && SIZE_TIERS.every((t) => (mix.sizeMix[t] ?? 0) <= 0) && (
              <p className="mt-1.5 text-[11px] leading-snug text-grid-amber">No sizes picked, so this uses the council-policy mix.</p>
            )}
            {(mix.sizeMix.Medium ?? 0) > 0 && mix.mode !== "auto" && (
              <div className="mt-1.5">
                <button
                  type="button"
                  onClick={() => mix.setIncludeBungalows(!mix.includeBungalows)}
                  className="text-[11px] text-grid-muted underline"
                >
                  {mix.includeBungalows ? "✓ " : ""}Include bungalows
                </button>
                <p className="mt-0.5 text-[10px] leading-snug text-grid-muted/70">{BUNGALOW_TOGGLE_HELP}</p>
              </div>
            )}
          </div>

          {/*
            Named for what this toggle actually does: when on, the live
            headline mix is the jurisdiction's own flat policy-evidence
            split (generateLayout.ts's "Auto" fallback), not the
            optimiser's best-value search below. It was named "Let Plot
            Line pick the best mix" at one point, which overpromised —
            making the headline track the optimiser's search live would
            need the optimiser to re-run on every boundary edit, and it
            measured 1-3.7s on this app's own largest real fixtures
            (Pond Bridge, Slade Lane) at full uncapped quality
            (scripts/optimizer-timing.ts), nowhere near the ~300ms a
            drag can tolerate before feeling laggy — so the toggle name
            was fixed instead of forcing that live link.
          */}
          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs font-medium text-grid-text">Use the council-policy mix</span>
            <button
              type="button"
              role="switch"
              aria-checked={mix.mode === "auto"}
              onClick={handleToggleAuto}
              className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                mix.mode === "auto" ? "border-grid-violet bg-grid-violet/80" : "border-grid-border bg-panel"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-grid-text transition-transform ${
                  mix.mode === "auto" ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          {mix.mode === "auto" && (
            <div className="mt-2 space-y-2">
              {optimizer.isRunning && <p className="text-[11px] text-grid-muted">Searching mixes…</p>}
              {optimizer.error && <p className="text-[11px] text-grid-amber">{optimizer.error}</p>}
              {optimizer.result?.failureExplanation && (
                <p className="text-[11px] text-grid-amber">{optimizer.result.failureExplanation}</p>
              )}
              {optimizer.result?.best && !(isDragging && roadEnd) && (
                <button
                  type="button"
                  onClick={() => mix.applyMixCandidate(optimizer.result!.best!.candidate)}
                  className="flex w-full items-center justify-between rounded-xl border border-grid-border bg-panel/60 px-3 py-2 text-left hover:border-grid-violet"
                >
                  <span>
                    <span className="block text-xs font-semibold text-grid-text">{MIX_CARD_COPY.best.title}</span>
                    <span className="block text-[11px] text-grid-muted">
                      {describeSizeMix(optimizer.result.best.candidate.sizeMix, optimizer.result.best.candidate.includeBungalows)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-bold text-grid-cyan">{optimizer.result.best.output.metrics.totalUnits} homes</span>
                    <span className="block text-[11px] text-grid-lime">{gbp(optimizer.result.best.output.metrics.residualLandValue)}</span>
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="mt-4 flex items-center gap-2 text-xs">
            <Dot kind={complianceStatus.dot} />
            <span className="text-grid-text">{complianceStatus.text}</span>
            {liveLayout.isComputing && <span className="text-[10px] text-grid-cyan">Updating…</span>}
          </div>

          {isLargeSite && (
            <p className="mt-2 text-[11px] leading-snug text-grid-amber">
              Indicative layout: we haven’t tested sites this big against approved plans yet.
            </p>
          )}

          {metrics?.affordableValueOverstated && (
            <div className="mt-2 rounded-xl border border-grid-amber/40 bg-grid-amber/10 px-3 py-2 text-[11px] leading-snug text-grid-amber">
              <strong className="font-semibold">Affordable homes value is approximated</strong> — likely overstated, so
              treat the £ figures with caution.
            </div>
          )}

          {metrics && metrics.nonHousingReservePercent > 0 && (
            <div className="mt-2 rounded-xl border border-grid-border bg-panel/40 px-3 py-2 text-[11px] leading-snug text-grid-muted">
              At least <strong className="font-semibold text-grid-text">{metrics.nonHousingReservePercent}% of this site</strong> stays
              open for play space, drainage and planting, as a real scheme would need.
            </div>
          )}

          {restrictions.length > 0 && (
            <div className="mt-2 rounded-xl border border-grid-border bg-panel/40 px-3 py-2 text-[11px] leading-snug">
              <div className="mb-1 font-semibold text-grid-text">
                {restrictions.length} keep-clear zone{restrictions.length === 1 ? "" : "s"} — land set aside, never built on
              </div>
              <ul className="space-y-1">
                {restrictions.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 text-grid-muted">
                    <span>{r.label || "Keep clear"}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRestriction(i)}
                      className="shrink-0 rounded-full border border-grid-border px-2 py-0.5 text-[10px] text-grid-muted hover:text-grid-text"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {output && (
            <div className="mt-4 rounded-xl border border-grid-border">
              <button
                type="button"
                onClick={() => setShowDetail((v) => !v)}
                aria-expanded={showDetail}
                className="w-full px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-grid-muted"
              >
                {showDetail ? "Hide" : "Show"} technical detail
              </button>
              {showDetail && (
                <div className="rounded-b-xl bg-white p-3 text-zinc-900">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Yield &amp; viability</h3>
                  <MetricsPanel metrics={output.metrics} />
                  <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Compliance (technical)
                  </h3>
                  <ComplianceList checks={output.compliance} proView />
                  <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500">Figure sources</h3>
                  <ProvenanceSummary entries={[...planningEntries, ...appraisalEntries]} />
                </div>
              )}
            </div>
          )}
        </BottomSheet>
      </div>
    </div>
  );
}

function StatTile({ label, value, colorClass, explain }: { label: string; value: string; colorClass: string; explain: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      className="flex-1 rounded-2xl border border-grid-border bg-panel/60 px-3 py-3 text-left"
    >
      <div className={`grid-glow-text text-2xl font-bold ${colorClass}`}>{value}</div>
      <div className="mt-0.5 text-[11px] leading-snug text-grid-muted">{label}</div>
      {open && <p className="mt-2 text-[11px] leading-snug text-grid-muted">{explain}</p>}
    </button>
  );
}

const DOT_CLASS: Record<"green" | "amber" | "red" | "none", string> = {
  green: "bg-grid-green",
  amber: "bg-grid-amber",
  red: "bg-[#ff3b5c]",
  none: "bg-grid-border",
};

function Dot({ kind }: { kind: "green" | "amber" | "red" | "none" }) {
  return <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT_CLASS[kind]}`} aria-hidden />;
}
