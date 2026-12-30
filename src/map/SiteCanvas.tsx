"use client";

// The map: the OS base with the site drawn on top in the same OpenLayers
// map, so there is one coordinate system. Everything the user can take hold
// of (corners, the entrance, any part of a road) is handled here; what the
// drag means is decided by the parent.

import { useCallback, useEffect, useRef, useState } from "react";
import { nearestOnPath, pathAt, pathLength, SECOND_ENTRANCE } from "@/engine/roadPath";
import { PAST_JUNCTION_M } from "@/engine/rules";
import type { BNGPoint, BNGPolygon, LayoutResult, RestrictionBars } from "@/engine/types";
import { holdRoad, type Dragged } from "@/lib/dragRoad";
import { handRoadPaths, JOIN_WITHIN_M, type HandRoads, type RoadHandle } from "@/lib/handRoads";
import { sameLand } from "@/lib/land";
import type { Pipe } from "@/lib/pipes";
import { lessMotion } from "@/ui/motion";
import { createAnswerLayer, type Answer, type AnswerLayer } from "./answerLayer";
import { arrivalOf, changeOf } from "./drawing/arrival";
import { drawSite } from "./drawing/siteDrawing";
import { styleFor, type Look } from "./drawing/styles";
import { OsMapBasemap } from "./OsMapBasemap";
import type { GroundPicture } from "./groundPicture";
import { LEVELS_INK, mapPalette } from "./palette";
import { createPlanLayer, type PlanLayer } from "./planLayer";

type OlMap = import("ol/Map").default;
type OlVectorSource = import("ol/source/Vector").default;
type OlVectorLayer = import("ol/layer/Vector").default;

/** What clicks on the map are placing, if anything. */
export type Drawing = "boundary" | "zone" | "pipe" | null;

export interface MapZone {
  polygon: BNGPolygon;
  bars: RestrictionBars;
  /** One of several pieces making up one shape, so its own outline would only confuse. */
  quiet?: boolean;
}

/** A flood zone to draw: polygons with holes, clipped to the site. */
export interface MapFloodZone {
  polygons: BNGPolygon[][];
  zone: 2 | 3;
  noHomes: boolean;
}

/** Somewhere to move the map to. A new `key` moves it even if the place is the same. */
export type MapView = { key: number } & ({ center: BNGPoint; resolution: number } | { fit: BNGPolygon });

/** Slanted lines for land kept clear, the other slant for flooding, so the two never look alike. Denser means stricter. */
const hatches = new Map<string, CanvasPattern | null>();
function hatch(colour: string, slant: 1 | -1, gapPx: number): CanvasPattern | string {
  const key = `${colour}${slant}${gapPx}`;
  if (!hatches.has(key)) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = gapPx;
    const ctx = tile.getContext("2d");
    if (ctx) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const shift of [-gapPx, 0, gapPx]) {
        ctx.moveTo(shift, slant > 0 ? gapPx : 0);
        ctx.lineTo(shift + gapPx, slant > 0 ? 0 : gapPx);
      }
      ctx.stroke();
    }
    hatches.set(key, ctx?.createPattern(tile, "repeat") ?? null);
  }
  return hatches.get(key) ?? "transparent";
}

/** Where the map opens before there is a site: England and Wales, with every piece of land there is to choose from as a dot. */
const OPENING: [number, number, number, number] = [150_000, 15_000, 660_000, 655_000];
/** How near a point being drawn has to be to the edge under it to land on that instead, in pixels. */
const ONTO_CORNER_PX = 14;
const ONTO_EDGE_PX = 10;

/** Nearest point to `click` on any edge of `boundary`, for snapping the entrance onto the boundary the user actually drew. */
function nearestPointOnPolygon(click: BNGPoint, boundary: BNGPolygon): BNGPoint {
  let best: BNGPoint = boundary[0];
  let bestDist = Infinity;
  for (let i = 0; i < boundary.length; i++) {
    const a = boundary[i];
    const b = boundary[(i + 1) % boundary.length];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const lenSq = abx * abx + aby * aby;
    let t = lenSq > 0 ? ((click[0] - a[0]) * abx + (click[1] - a[1]) * aby) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a[0] + t * abx;
    const py = a[1] + t * aby;
    const d = (click[0] - px) ** 2 + (click[1] - py) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = [px, py];
    }
  }
  return best;
}

interface SiteCanvasProps {
  boundary: BNGPolygon;
  entrance: BNGPoint | null;
  layout: LayoutResult | null;
  /** The layout is only a first idea, so it's sketched in faintly. */
  rough: boolean;
  drawing: Drawing;
  /** Points placed so far for whatever is being drawn. */
  draft: BNGPolygon;
  /** Room for whatever is over the map when it first opens. */
  openingPadding: [number, number, number, number];
  /** An edge to draw along: a point placed near it lands on it. */
  guide: BNGPolygon[] | null;
  onDraftPoint: (p: BNGPoint) => void;
  /** The first point was clicked again, or the last one twice. */
  onDraftFinish: () => void;
  /** Corners, entrance and roads can be dragged. */
  editable: boolean;
  zones: MapZone[];
  floodZones: MapFloodZone[];
  pipes: Pipe[];
  /** Set to show the ground: contours, floors, slopes and walls. */
  ground: GroundPicture | null;
  onBoundaryChange: (boundary: BNGPolygon) => void;
  /** The entrance was dragged; already on the edge of the site. */
  onEntranceChange: (entrance: BNGPoint) => void;
  /** The site's roads, when there are any to drag. null = only the entrance can move. */
  roads: HandRoads | null;
  onRoadsChange: (roads: HandRoads) => void;
  /** The roads are fixed: dragging the entrance bends them. Otherwise it only moves the entrance. */
  roadsAreSet: boolean;
  /** The highlighted side road (1 = the first), or null. */
  selectedRoad: number | null;
  onSelectRoad: (road: number | null) => void;
  /** The next press on a road starts a side road there. */
  addingSideRoad: boolean;
  /** A new side road was dragged out and let go. */
  onSideRoadAdded: (roads: HandRoads) => void;
  /** A road was tapped, not dragged, while adding: the parent picks where the side road goes. */
  onSideRoadTap: (roads: HandRoads, from: number, at: number) => void;
  /** Land roads can't cross. */
  noRoads: BNGPolygon[];
  /** Why the road being dragged won't follow the finger any further, or null when it does. */
  onRoadStop: (reason: string | null) => void;
  /** Why the road can't be where it is. Turns that road red. */
  roadProblem: string | null;
  /** True from the moment a drag starts until it is let go. */
  onDragStateChange: (dragging: boolean) => void;
  /** Something the drawing has been asked to show. Handles wait until it's put away. */
  answer: Answer | null;
  view: MapView | null;
  /** Space to leave when fitting the site to the map: top, right, bottom, left. */
  padding: [number, number, number, number];
  /** Homes that break a rule for their own plot. */
  tightPlotIds: ReadonlySet<string>;
  theme: "light" | "dark";
  /** In colour, or in black and white like a planning drawing. */
  look: Look;
  /** The site's shape is being worked on, so its corners stand out. */
  shape: boolean;
  /** Land is being looked for, and a press on the map picks it. */
  finding: boolean;
  onMap: (map: OlMap | null) => void;
  /** Any tap on the map, before anything else it does. */
  onTap: () => void;
}

/** Touch target around each road handle, px from its centre: a 56px circle, comfortably a thumb. */
const HANDLE_HIT_PX = 28;
/** A thumb resting on the glass moves this far without meaning to, px. Any less isn't a drag. */
const MEANT_PX = 6;
/** An end let go this near the middle of another road joins it: a fingertip off its edge, px. Never more than this on the ground, m. */
const JOIN_PX = 40;
const MOST_JOIN_M = 20;
/** How close (px) a press must be to a boundary corner to grab it — OpenLayers' own Modify default. */
const CORNER_HIT_PX = 10;
/** How far Shift and an arrow move the map, px: small enough to put a point where it's meant. */
const NUDGE_PX = 8;
const NUDGE: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/** Where a road comes onto the site: the entrance, or a second way in. */
const isWayIn = (roads: HandRoads, { road, part }: RoadHandle) => part === "start" && (road === 0 || roads.sideRoads[road - 1].from === SECOND_ENTRANCE);

/**
 * The handles to show and grab at this zoom, never one on top of another. A short road drops its middle, then its start.
 * Where a road leaves or meets another right at its end, the one handle there moves them both.
 */
function shownHandles(roads: HandRoads, resolution: number): { handle: RoadHandle; pos: BNGPoint }[] {
  const paths = handRoadPaths(roads);
  const atItsEnd = (road: number, at: number) => (1 - at) * pathLength(paths[road]) < PAST_JUNCTION_M;
  return paths.flatMap((path, road) => {
    const lengthPx = pathLength(path) / resolution;
    const side = roads.sideRoads[road - 1];
    return [
      ...(isWayIn(roads, { road, part: "start" }) || (lengthPx > 2 * HANDLE_HIT_PX && !atItsEnd(side.from, side.at)) ? [{ handle: { road, part: "start" as const }, pos: path[0] }] : []),
      ...(lengthPx > 3.5 * HANDLE_HIT_PX
        ? [{ handle: { road, part: "middle" as const }, pos: path.length > 2 ? bendPoint(roads, road) : pathAt(path, pathLength(path) / 2).point }]
        : []),
      ...(side?.joins && atItsEnd(side.joins.road, side.joins.at) ? [] : [{ handle: { road, part: "end" as const }, pos: path[path.length - 1] }]),
    ];
  });
}
const bendPoint = (roads: HandRoads, road: number): BNGPoint => (road === 0 ? roads.bend! : roads.sideRoads[road - 1].bend!);


/** Whether the design on screen has already made its entrance. It gets one, when it's the first for this land. */
let hasArrived = false;

export function SiteCanvas(props: SiteCanvasProps) {
  const { boundary, entrance, layout, rough, drawing, draft, editable, zones, floodZones, pipes, ground, roads, selectedRoad, addingSideRoad, roadProblem, tightPlotIds, theme, look, shape, answer, view, padding, openingPadding, finding, onMap } = props;
  const [map, setMap] = useState<OlMap | null>(null);
  const redrawRef = useRef<(() => void) | null>(null);
  // While a drag is on, the drawing follows the finger and must not be
  // overwritten by an older position coming back from the parent.
  const isDraggingRef = useRef(false);
  // The map's own listeners are set up once and read the latest props here.
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  const handleMapChange = useCallback(
    (m: OlMap | null) => {
      setMap(m);
      onMap(m);
    },
    [onMap]
  );

  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    let plan: PlanLayer | undefined;
    let answers: AnswerLayer | undefined;
    let layer: OlVectorLayer | undefined;
    let rubberLayer: OlVectorLayer | undefined;
    let boundaryEditLayer: OlVectorLayer | undefined;
    let modify: import("ol/interaction/Modify").default | undefined;
    let roadHandles: import("ol/interaction/Pointer").default | undefined;
    const listeners: import("ol/events").EventsKey[] = [];
    let onKey: ((e: KeyboardEvent) => void) | undefined;
    const target = map.getTargetElement();

    (async () => {
      const [
        { default: VectorSource },
        { default: VectorLayer },
        { default: Feature },
        { default: Polygon },
        { default: LineString },
        { default: MultiLineString },
        { default: Text },
        { default: Point },
        { default: Style },
        { default: Fill },
        { default: Stroke },
        { default: CircleStyle },
        { default: Modify },
        { default: PointerInteraction },
      ] = await Promise.all([
        import("ol/source/Vector"),
        import("ol/layer/Vector"),
        import("ol/Feature"),
        import("ol/geom/Polygon"),
        import("ol/geom/LineString"),
        import("ol/geom/MultiLineString"),
        import("ol/style/Text"),
        import("ol/geom/Point"),
        import("ol/style/Style"),
        import("ol/style/Fill"),
        import("ol/style/Stroke"),
        import("ol/style/Circle"),
        import("ol/interaction/Modify"),
        import("ol/interaction/Pointer"),
      ]);
      if (cancelled) return;

      [plan, answers] = await Promise.all([createPlanLayer(9), createAnswerLayer(10.5)]);
      if (cancelled) return;
      map.addLayer(plan.layer);
      map.addLayer(answers.layer);

      const source: OlVectorSource = new VectorSource();
      layer = new VectorLayer({ source, zIndex: 10 });
      map.addLayer(layer);

      // The line from the last point to the pointer, so the next side of a
      // shape can be seen before it is placed.
      const rubberSource: OlVectorSource = new VectorSource();
      rubberLayer = new VectorLayer({ source: rubberSource, zIndex: 12 });
      map.addLayer(rubberLayer);

      // Corners are dragged on an invisible copy of the boundary: Modify
      // needs one lasting feature, and the drawing above is rebuilt on
      // every change.
      const invisible = new Style({});
      const boundaryEditSource = new VectorSource();
      const boundaryEditFeature = new Feature();
      boundaryEditFeature.setStyle(invisible);
      boundaryEditSource.addFeature(boundaryEditFeature);
      boundaryEditLayer = new VectorLayer({ source: boundaryEditSource, zIndex: 11 });
      map.addLayer(boundaryEditLayer);
      // A drag belongs to the finger that started it. OpenLayers sends every
      // finger's moves, and pinches the map with the second one, so another
      // finger landing would take what's held with it.
      const oneFinger = (i: import("ol/interaction/Pointer").default) => {
        const handle = i.handleEvent.bind(i);
        i.handleEvent = (evt) => {
          const isHolding = i["handlingDownUpSequence"];
          const another = evt.activePointers !== undefined && evt.activePointers[0]?.pointerId !== (evt.originalEvent as PointerEvent).pointerId;
          if (isHolding && another && evt.type === "pointerdrag") return false;
          return handle(evt) && !isHolding;
        };
      };
      modify = new Modify({ source: boundaryEditSource, style: invisible, insertVertexCondition: () => false });
      modify.setActive(false);
      oneFinger(modify);
      map.addInteraction(modify);

      // rAF-coalesced live updates while dragging — OL fires a geometry
      // change on every pointermove, which is far more often than a
      // React state update (and a worker request) needs to run.
      let rafId: number | null = null;
      function scheduleBoundaryChange() {
        // Feedback-loop guard: redraw() below sets this SAME feature's
        // geometry to sync it FROM props whenever boundary/entrance/
        // layout/mode change — and Feature#setGeometry itself fires a
        // 'change' event, which is what this listener is attached to.
        // Without this guard, that prop-sync write would itself trigger
        // this handler, which calls onBoundaryChange, which updates
        // React state, which re-triggers redraw()'s sync, forever. Only
        // forward changes outward while an actual user drag is the
        // source of them.
        if (!isDraggingRef.current) return;
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          const ring = (boundaryEditFeature.getGeometry() as InstanceType<typeof Polygon> | undefined)?.getCoordinates()[0];
          if (!ring) return;
          // Drop the closing duplicate vertex Polygon geometries carry.
          const pts: BNGPolygon = ring.slice(0, -1) as BNGPolygon;
          propsRef.current.onBoundaryChange?.(pts);
        });
      }

      modify.on("modifystart", () => {
        isDraggingRef.current = true;
        propsRef.current.onDragStateChange?.(true);
      });
      listeners.push(boundaryEditFeature.on("change", scheduleBoundaryChange));
      modify.on("modifyend", () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        const ring = (boundaryEditFeature.getGeometry() as InstanceType<typeof Polygon> | undefined)?.getCoordinates()[0];
        if (ring) propsRef.current.onBoundaryChange?.(ring.slice(0, -1) as BNGPolygon);
        isDraggingRef.current = false;
        propsRef.current.onDragStateChange?.(false);
      });

      // --- Road handles: the entrance alone, or every part of roads that
      // can be edited by hand, plus dragging out a new side
      // road. Our own pointer interaction, so the press area is thumb-sized
      // and claiming the press stops the map panning underneath it.
      type Held =
        | { kind: "entrance"; grabOffset: BNGPoint }
        | { kind: "road"; handle: RoadHandle; base: HandRoads; grabOffset: BNGPoint }
        | { kind: "new"; from: number; at: number; base: HandRoads };
      let held: Held | null = null;
      /** Works out where the held road goes for each place the finger goes. */
      let follow: ((p: BNGPoint) => Dragged) | null = null;
      let latest: BNGPoint | null = null;
      let pressedPx: number[] = [0, 0];
      let handleRafId: number | null = null;
      // A press on a handle also ends in a click, which must not then be
      // read as a tap on the road underneath.
      let ignoreNextClick = false;

      const pxBetween = (p: BNGPoint, pixel: number[]) => {
        const q = map!.getPixelFromCoordinate(p);
        return q ? Math.hypot(q[0] - pixel[0], q[1] - pixel[1]) : Infinity;
      };
      /** Nobody can follow a boundary to the metre with a thumb, so a point near the edge of the title goes on it. */
      function ontoGuide(p: BNGPoint, pixel: number[]): BNGPoint {
        const { guide, drawing } = propsRef.current;
        if (!guide || drawing !== "boundary") return p;
        const nearest = (spots: BNGPoint[], within: number) => spots.map((q) => ({ q, d: pxBetween(q, pixel) })).filter(({ d }) => d <= within).sort((a, b) => a.d - b.d)[0]?.q;
        return nearest(guide.flat(), ONTO_CORNER_PX) ?? nearest(guide.map((ring) => nearestPointOnPolygon(p, ring)), ONTO_EDGE_PX) ?? p;
      }
      /** What a press at `pixel` would take hold of, if anything. */
      function holdAt(pixel: number[]): (Exclude<Held, { kind: "new" }> & { pos: BNGPoint }) | null {
        const { drawing, editable, entrance: e, roads, boundary: b, selectedRoad: selected } = propsRef.current;
        if (drawing || !editable) return null;
        const resolution = map!.getView().getResolution() ?? 1;
        const options = roads
          ? shownHandles(roads, resolution).map(({ handle, pos }) => ({ kind: "road" as const, handle, base: roads, pos }))
          : e
            ? [{ kind: "entrance" as const, pos: e }]
            : [];
        const nearest = options
          .map((o) => ({ ...o, grabOffset: [0, 0] as BNGPoint, px: pxBetween(o.pos, pixel) }))
          .filter((o) => o.px <= HANDLE_HIT_PX)
          // Where two handles sit close together, the highlighted road's wins.
          .sort((p, q) => rank(p) - rank(q))[0];
        if (!nearest) return null;
        const corner = Math.min(...b.map((p) => pxBetween(p, pixel)));
        if (corner <= CORNER_HIT_PX && corner < nearest.px) return null; // a boundary corner is nearer the finger
        return nearest;
        function rank(o: { kind: string; px: number; handle?: RoadHandle }) {
          return o.px - (o.handle && o.handle.road === selected ? 12 : 0);
        }
      }
      /** The road under a press, and how far along it. */
      function roadAt(pixel: number[]): { from: number; at: number } | null {
        const { roads } = propsRef.current;
        const p = map!.getCoordinateFromPixel(pixel);
        if (!roads || !p) return null;
        const reachM = HANDLE_HIT_PX * (map!.getView().getResolution() ?? 1);
        const nearest = handRoadPaths(roads)
          .map((path, from) => ({ from, ...nearestOnPath(path, p as BNGPoint) }))
          .sort((a, b) => a.distanceM - b.distanceM)[0];
        if (nearest.distanceM > reachM) return null;
        // A press near the end of a road means its end: the new one carries on from there.
        const beyondM = (1 - nearest.at) * pathLength(handRoadPaths(roads)[nearest.from]);
        return beyondM < Math.max(PAST_JUNCTION_M, reachM / 2) ? { ...nearest, at: 1 } : nearest;
      }
      function sendHandle() {
        if (!held || !latest) return;
        const { boundary: b, noRoads, onEntranceChange: moveEntrance, onRoadsChange: moveRoads, onRoadStop, roadsAreSet } = propsRef.current;
        if (held.kind === "entrance" || (held.kind === "road" && held.handle.road === 0 && held.handle.part === "start" && !roadsAreSet)) {
          if (b.length >= 3) moveEntrance(nearestPointOnPolygon(latest, b));
          return;
        }
        follow ??= holdRoad(held.base, held.kind === "new" ? { from: held.from, at: held.at } : held.handle, { boundary: b, nothingHere: noRoads }, Math.max(JOIN_WITHIN_M, Math.min(MOST_JOIN_M, JOIN_PX * (map!.getView().getResolution() ?? 1))));
        const { roads, stop } = follow(latest);
        if (roads !== held.base) moveRoads(roads);
        // A finger a little off the handle is just a finger.
        onRoadStop(stop && stop.shortM > HANDLE_HIT_PX * (map!.getView().getResolution() ?? 1) ? stop.reason : null);
        return roads;
      }
      roadHandles = new PointerInteraction({
        handleDownEvent: (evt) => {
          latest = follow = null;
          pressedPx = evt.pixel;
          ignoreNextClick = false;
          const { addingSideRoad: adding, roads, drawing } = propsRef.current;
          if (drawing) return false;
          if (adding) {
            const hit = roadAt(evt.pixel);
            if (!hit || !roads) return false;
            held = { kind: "new", from: hit.from, at: hit.at, base: roads };
            ignoreNextClick = true;
            return true;
          }
          const hit = holdAt(evt.pixel);
          if (!hit) return false;
          // Keep the gap between finger and handle, so it doesn't jump on touch.
          held = { ...hit, grabOffset: [hit.pos[0] - evt.coordinate[0], hit.pos[1] - evt.coordinate[1]] };
          if (hit.kind === "road") {
            propsRef.current.onSelectRoad?.(hit.handle.road || null);
            ignoreNextClick = true;
          }
          return true;
        },
        handleDragEvent: (evt) => {
          if (!held) return;
          if (!isDraggingRef.current) {
            if (Math.hypot(evt.pixel[0] - pressedPx[0], evt.pixel[1] - pressedPx[1]) < MEANT_PX) return;
            isDraggingRef.current = true;
            propsRef.current.onDragStateChange?.(true);
          }
          const grab = held.kind === "new" ? [0, 0] : held.grabOffset;
          latest = [evt.coordinate[0] + grab[0], evt.coordinate[1] + grab[1]];
          if (handleRafId !== null) return;
          handleRafId = requestAnimationFrame(() => {
            handleRafId = null;
            sendHandle();
          });
        },
        handleUpEvent: (evt) => {
          if (handleRafId !== null) {
            cancelAnimationFrame(handleRafId);
            handleRafId = null;
          }
          if (held?.kind === "new") {
            const { onSideRoadAdded: added, onSideRoadTap: tapped } = propsRef.current;
            const movedPx = Math.hypot(evt.pixel[0] - pressedPx[0], evt.pixel[1] - pressedPx[1]);
            const dragged = movedPx < HANDLE_HIT_PX ? null : sendHandle();
            propsRef.current.onRoadStop(null);
            if (!dragged) tapped(held.base, held.from, held.at);
            else if (dragged !== held.base) added(dragged);
          } else {
            sendHandle();
            propsRef.current.onRoadStop(null);
          }
          held = follow = null;
          if (isDraggingRef.current) {
            isDraggingRef.current = false;
            propsRef.current.onDragStateChange?.(false);
          }
          return false;
        },
        handleMoveEvent: (evt) => {
          const target = map?.getTargetElement();
          if (!target || propsRef.current.drawing) return;
          if (propsRef.current.addingSideRoad) target.style.cursor = roadAt(evt.pixel) ? "crosshair" : "";
          else target.style.cursor = holdAt(evt.pixel) ? "grab" : "";
        },
      });
      oneFinger(roadHandles);
      map.addInteraction(roadHandles);

      // OpenLayers needs the first point repeated at the end; without it
      // the last corner is dropped and a rectangle fills as a triangle.
      const closed = (ring: BNGPolygon) => [...ring, ring[0]];
      const dot = (radius: number, fill: string, rim: string, width: number, zIndex: number) =>
        new Style({ image: new CircleStyle({ radius, fill: new Fill({ color: fill }), stroke: new Stroke({ color: rim, width }) }), zIndex });

      /** The design drawing itself just now. Handles and warnings wait for it. */
      let arriving: LayoutResult | null = null;
      /** One design settling into another. Everything stays usable while it does. */
      let settling: LayoutResult | null = null;
      /** The last design drawn, and the land it was for. */
      let seen: { layout: LayoutResult; boundary: BNGPolygon } | null = null;
      let answering: Answer | null = null;

      function redraw() {
        source.clear();
        rubberSource.clear();
        const { boundary: b, entrance: e, layout: l, rough, drawing, draft, editable, tightPlotIds: tight, zones, floodZones: floods, pipes, ground: picture, roads, selectedRoad: selected, addingSideRoad: adding, roadProblem: problem, theme, look, shape, answer } = propsRef.current;
        const c = mapPalette(theme);
        const broken = problem ? Math.max(0, l?.roads.findIndex((r) => r.broken) ?? 0) : -1;

        modify?.setActive(!drawing && editable);
        if (!isDraggingRef.current) {
          // Only when it has really changed: a corner can be held but not moved yet
          // when a better design turns up, and swapping the shape would drop it.
          const held = (boundaryEditFeature.getGeometry() as InstanceType<typeof Polygon> | undefined)?.getCoordinates()[0].slice(0, -1);
          const canEdit = !drawing && editable && b.length >= 3;
          if (canEdit ? String(held) !== String(b) : held) boundaryEditFeature.setGeometry(canEdit ? new Polygon([closed(b)]) : undefined);
        }

        if (answer !== answering) answers?.show((answering = answer));

        const paint = (rings: BNGPolygon[] | null, style: InstanceType<typeof Style> | InstanceType<typeof Style>[]) => {
          if (!rings || rings[0].length < 3) return;
          const f = new Feature(new Polygon(rings.map(closed)));
          f.setStyle(style);
          source.addFeature(f);
        };
        const fill = (color: string | CanvasPattern) => new Style({ fill: new Fill({ color }) });

        // The drawing itself is a layer of its own underneath; everything
        // from here on lies over it.
        const hasSite = b.length >= 3;
        if (hasSite && !l) paint([b], fill(c.siteWash));
        // The held road, and the one it's about to join.
        const joining = isDraggingRef.current && roads ? roads.sideRoads[(adding ? roads.sideRoads.length : (selected ?? 0)) - 1]?.joins?.road : undefined;
        // The main road can't run into another, so there it's the other that runs into its end.
        const mainEnd = isDraggingRef.current && held?.kind === "road" && held.handle.road === 0 && held.handle.part === "end";
        const isLit = (i: number) => i !== broken && (i === selected || i === joining || (mainEnd && (i === 0 || (roads?.sideRoads[i - 1]?.joins?.road === 0 && roads.sideRoads[i - 1].joins!.at === 1))) || (adding && !isDraggingRef.current) || (adding && i === roads?.sideRoads.length));
        const origin = b[0] ?? [0, 0];
        const style = styleFor(rough ? "lines" : look, theme);
        if (!l || rough) hasArrived = false;
        else if (!hasArrived) {
          hasArrived = true;
          if (!isDraggingRef.current && broken < 0 && l.plots.length > 0 && !lessMotion()) {
            arriving = l;
            plan?.arrive(arrivalOf({ boundary: b, layout: l, zones }, e), style, origin, () => {
              arriving = null;
              if (!cancelled) redraw();
            });
          }
        }
        const site = { boundary: l ? b : [], layout: l, zones, roadLines: roads ? handRoadPaths(roads) : null, lit: isLit, broken };
        if (l && !rough && !arriving && seen && seen.layout !== l && sameLand(seen.boundary, b) && !isDraggingRef.current && broken < 0 && !lessMotion()) {
          const change = changeOf(seen.layout, { ...site, layout: l }, e);
          if (change) {
            settling = l;
            plan?.arrive(change, style, origin, () => {
              settling = null;
              if (!cancelled) redraw();
            });
          }
        }
        seen = l && !rough ? { layout: l, boundary: b } : null;
        // Anything the user does ends it: the finished design is there at once.
        const onItsWay = l !== null && (arriving === l || settling === l);
        if (!onItsWay || isDraggingRef.current) {
          arriving = settling = null;
          plan?.show(drawSite({ ...site, quick: isDraggingRef.current || rough }), style, origin, rough);
        }
        if (tight.size > 0 && !arriving) {
          const amber = new Style({ stroke: new Stroke({ color: c.tight, width: 3 }) });
          for (const p of l?.plots ?? []) if (tight.has(p.id)) paint([p.footprintBng], amber);
        }

        // Over the homes, so what floods reads as one area rather than scraps between them.
        for (const fz of floods) {
          const edge = new Stroke({ color: c.flood, width: fz.noHomes ? 1.5 : 1, lineDash: fz.noHomes ? undefined : [4, 4] });
          for (const rings of fz.polygons) paint(rings, new Style({ fill: new Fill({ color: hatch(c.flood, -1, fz.zone === 3 ? 6 : 10) }), stroke: edge }));
        }

        // Land kept clear: open hatching for "no homes", close for "nothing".
        const zoneStyle = ({ bars, quiet }: MapZone) =>
          new Style({ fill: new Fill({ color: hatch(c.keepClear, 1, bars === "buildings" ? 10 : 6) }), stroke: quiet ? undefined : new Stroke({ color: c.keepClear, width: 1.5, lineDash: [6, 4] }) });
        for (const z of zones) paint([z.polygon], zoneStyle(z));
        const stroke = (points: BNGPoint[], style: InstanceType<typeof Style>) => {
          const f = new Feature(new LineString(points));
          f.setStyle(style);
          source.addFeature(f);
        };
        // A sewer is dashes and dots, a water main a plain line, as on a utility plan.
        for (const p of pipes) stroke(p.line, new Style({ stroke: new Stroke({ color: c.keepClear, width: 2.5, lineDash: p.kind === "sewer" ? [10, 4, 2, 4] : undefined }) }));

        if (picture && !drawing && !isDraggingRef.current && !arriving && !answer) {
          const words = (p: BNGPoint, text: string, strong: boolean, most = Infinity, rotation = 0) => {
            const f = new Feature(new Point(p));
            const style = new Style({ text: new Text({ text, rotation, font: `${strong ? 600 : 500} 10.5px "Mona Sans", sans-serif`, fill: new Fill({ color: strong ? LEVELS_INK.floor : LEVELS_INK.line }), stroke: new Stroke({ color: LEVELS_INK.paper, width: 3 }) }), zIndex: strong ? 5 : 4 });
            f.setStyle((_, resolution) => (resolution <= most ? style : undefined));
            source.addFeature(f);
          };
          for (const line of picture.contours) {
            const f = new Feature(new MultiLineString(line.lines));
            f.setStyle(new Style({ stroke: new Stroke({ color: LEVELS_INK.line, width: line.bold ? 1.5 : 0.7 }) }));
            source.addFeature(f);
            if (line.label) words(line.label, `${line.z} m`, false);
          }
          for (const w of picture.walls) stroke([w.a, w.b], new Style({ stroke: new Stroke({ color: LEVELS_INK.wall, width: Math.min(5, 1.5 + w.heightM * 1.2) }) }));
          for (const { p, text, turn } of picture.floors) words(p, text, true, 0.3, turn);
          for (const { p, text } of picture.slopes) words(p, text, true, 0.8);
        }

        const redLine = [new Style({ stroke: new Stroke({ color: c.handleRim, width: 5 }) }), new Style({ stroke: new Stroke({ color: c.siteLine, width: 2.5 }) })];
        if (hasSite && drawing !== "boundary") paint([b], redLine);
        // Always there to drag, but only stand out while the site itself is being worked on.
        const corner = shape ? dot(4.5, c.handleRim, c.siteLine, 2, 1) : dot(2.5, c.handleRim, c.siteLine, 1.25, 1);
        if (hasSite && !drawing && editable && !answer) {
          for (const p of b) {
            const f = new Feature(new Point(p));
            f.setStyle(corner);
            source.addFeature(f);
          }
        }

        if (drawing && draft.length > 0) {
          const colour = drawing === "boundary" ? c.siteLine : c.keepClear;
          if (draft.length >= 3 && drawing !== "pipe") paint([draft], fill(drawing === "boundary" ? c.siteWash : (hatch(c.keepClear, 1, 10) as string)));
          const f = new Feature(new LineString(draft));
          f.setStyle(new Style({ stroke: new Stroke({ color: colour, width: 2.5 }) }));
          source.addFeature(f);
          draft.forEach((p, i) => {
            const first = i === 0 && draft.length >= 3 && drawing !== "pipe";
            const point = new Feature(new Point(p));
            // The first point grows once clicking it would close the shape.
            point.setStyle(first ? dot(8, c.handleRim, colour, 3, 2) : dot(4.5, colour, c.handleRim, 1.5, 1));
            source.addFeature(point);
          });
        }

        if (drawing || !editable || arriving || answer) return;
        const entranceDot = dot(9, c.handle, c.handleRim, 2.5, 3);
        if (e && !roads) {
          const f = new Feature(new Point(e));
          f.setStyle(entranceDot);
          source.addFeature(f);
        }
        // Road handles: solid for the ways in, ringed for the other ends,
        // small for the middle. Restyled on zoom, as a short road hides some.
        if (roads && !adding) {
          for (const { handle, pos } of shownHandles(roads, 1e-9)) {
            const { road, part } = handle;
            const colour = road === broken ? c.fault : c.handle;
            const style = isWayIn(roads, handle) ? dot(9, colour, c.handleRim, 2.5, 3) : dot(part === "end" ? 7 : 4.5, c.handleRim, colour, part === "end" ? 3 : 2, 3);
            const f = new Feature(new Point(pos));
            f.setStyle((_, resolution) => (shownHandles(roads, resolution).some((h) => h.handle.road === road && h.handle.part === part) ? style : undefined));
            source.addFeature(f);
          }
        }
      }
      redrawRef.current = redraw;
      redraw();

      // Drawing listens to every click, so points land at once. Outside
      // drawing, "singleclick" waits to be sure it isn't a double-click zoom.
      const place = (at: number[], pixel: number[]) => {
        const { drawing, draft, onDraftPoint, onDraftFinish } = propsRef.current;
        if (!drawing) return;
        const near = (p: BNGPoint | undefined, px: number) => p !== undefined && pxBetween(p, pixel) <= px;
        const pipe = drawing === "pipe";
        if (draft.length >= (pipe ? 2 : 3) && ((!pipe && near(draft[0], 14)) || near(draft[draft.length - 1], 6))) onDraftFinish();
        else if (!near(draft[draft.length - 1], 6)) onDraftPoint(ontoGuide([at[0], at[1]], pixel));
      };
      /** The next side of the shape, before it's placed. */
      const stretch = (to: number[], pixel: number[]) => {
        const { drawing, draft, theme } = propsRef.current;
        rubberSource.clear();
        if (!drawing || draft.length === 0) return;
        const c = mapPalette(theme);
        const closing = drawing !== "pipe" && draft.length >= 3 && pxBetween(draft[0], pixel) <= 14;
        const f = new Feature(new LineString([draft[draft.length - 1], closing ? draft[0] : to]));
        f.setStyle(new Style({ stroke: new Stroke({ color: drawing === "boundary" ? c.siteLine : c.keepClear, width: 1.5, lineDash: [6, 5] }) }));
        rubberSource.addFeature(f);
      };
      // With the keyboard, the middle of the map is the pointer. Space places a point there. Enter still finishes.
      const middle = () => {
        const at = map!.getView().getCenter();
        const pixel = at && map!.getPixelFromCoordinate(at);
        return at && pixel ? { at, pixel } : null;
      };
      onKey = (e) => {
        if (e.target !== target || e.altKey || e.ctrlKey || e.metaKey) return;
        const way = NUDGE[e.key];
        if (way && e.shiftKey) {
          e.preventDefault();
          const view = map!.getView();
          const [at, by] = [view.getCenter(), NUDGE_PX * (view.getResolution() ?? 1)];
          if (at) view.setCenter([at[0] + way[0] * by, at[1] + way[1] * by]);
        } else if (e.key === " " && propsRef.current.drawing) {
          e.preventDefault();
          const m = !e.repeat && middle();
          if (m) place(m.at, m.pixel);
        }
      };
      target?.addEventListener("keydown", onKey);
      listeners.push(
        map.on("moveend", () => {
          const m = target?.matches(":focus-visible") && middle();
          if (m) stretch(m.at, m.pixel);
        }),
        map.on("click", (evt) => {
          propsRef.current.onTap();
          place(evt.coordinate, evt.pixel);
        }),
        map.on("singleclick", (evt) => {
          // Tap a side road to highlight it; anywhere else to let go.
          if (!propsRef.current.drawing && !ignoreNextClick) propsRef.current.onSelectRoad(roadAt(evt.pixel)?.from || null);
          ignoreNextClick = false;
        }),
        map.on("pointermove", (evt) => {
          if (evt.dragging) rubberSource.clear();
          else stretch(evt.coordinate, evt.pixel);
        })
      );
    })();

    return () => {
      cancelled = true;
      if (onKey) target?.removeEventListener("keydown", onKey);
      import("ol/Observable").then(({ unByKey }) => unByKey(listeners));
      for (const l of [plan?.layer, answers?.layer, layer, rubberLayer, boundaryEditLayer]) if (l) map.removeLayer(l);
      for (const i of [modify, roadHandles]) if (i) map.removeInteraction(i);
      redrawRef.current = null;
    };
  }, [map]);

  // A quick second click while drawing places a point rather than zooming.
  useEffect(() => {
    if (!map) return;
    let live = true;
    import("ol/interaction/DoubleClickZoom").then(({ default: DoubleClickZoom }) => {
      if (live) map.getInteractions().forEach((i) => i instanceof DoubleClickZoom && i.setActive(!drawing));
    });
    map.getTargetElement()?.style.setProperty("cursor", drawing ? "crosshair" : "");
    return () => {
      live = false;
    };
  }, [map, drawing]);

  // The button that started it has gone, so the keys go to where the drawing is done.
  useEffect(() => {
    if (map && drawing) map.getTargetElement()?.focus({ preventScroll: true });
  }, [map, drawing]);

  useEffect(() => {
    redrawRef.current?.();
  }, [boundary, entrance, layout, rough, drawing, draft, editable, zones, floodZones, pipes, ground, roads, selectedRoad, addingSideRoad, roadProblem, tightPlotIds, theme, look, shape, answer]);

  useEffect(() => {
    if (!map || !view) return;
    if ("center" in view) {
      map.getView().animate({ center: view.center, resolution: view.resolution, duration: 500 });
      return;
    }
    const xs = view.fit.map((p) => p[0]);
    const ys = view.fit.map((p) => p[1]);
    // The map may only just have changed shape.
    map.updateSize();
    map.getView().fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding, duration: 500, minResolution: 0.1 });
    // Only a new request moves the map, never a change of padding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, view?.key]);

  return <OsMapBasemap opening={OPENING} openingPadding={openingPadding} dark={theme === "dark"} keys={drawing ? "Space adds a point" : finding ? "Enter picks this land" : ""} onMapChange={handleMapChange} />;
}
