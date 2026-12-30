"use client";

// The whole tool on one screen: map, one panel with five tabs, and the
// title block that keeps the answers in view whichever tab is open. On a
// phone the panel becomes a sheet that pulls up over the map.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { GridRulers, ScaleAndNorth } from "@/map/MapFrame";
import { OS_CREDIT } from "@/map/baseMap/layers";
import type { PlanView } from "@/map/Scene3D";
import { SiteCanvas } from "@/map/SiteCanvas";
import { CLEAR_M, PIPE_NAME } from "@/lib/pipes";
import { chooseByArrows } from "@/ui/arrowKeys";
import { asks, BESIDE, SHORT } from "@/ui/beside";
import { Button, IconButton, Segments, VerdictMark } from "@/ui/controls";
import { gbpShort, hectares, plural } from "@/ui/format";
import { Icon, Mark, type IconName } from "@/ui/icons";
import { setTheme, useTheme } from "@/ui/theme";
import { CostsPanel } from "./CostsPanel";
import { DesignPanel } from "./DesignPanel";
import { FindCard } from "./FindCard";
import { PlanningPanel } from "./PlanningPanel";
import { ReportPanel } from "./ReportPanel";
import { SaveButton, SaveDialogs } from "./SaveControls";
import { SiteFigure } from "./SiteFigure";
import { SitePanel } from "./SitePanel";
import { signed } from "./costs";
import { useChange } from "./useChange";
import { useFind } from "./useFind";
import { useSaving, type Saving } from "./useSaving";
import { useShowing, type Showing } from "./useShowing";
import { useSite, type Site } from "./useSite";

const Scene3D = dynamic(() => import("@/map/Scene3D").then((m) => m.Scene3D), { ssr: false });

const TABS = [
  { id: "site", label: "Site" },
  { id: "design", label: "Design" },
  { id: "planning", label: "Planning" },
  { id: "costs", label: "Costs" },
  { id: "report", label: "Report" },
] as const satisfies { id: IconName; label: string }[];
type Tab = (typeof TABS)[number]["id"];

/** The flood map’s own hatching makes way while the water comes up over it. */
const NO_ZONES: Site["mapFloodZones"] = [];

type SheetAt = "low" | "half" | "tall";
/** Phone sheet heights. Low shows the title block and nothing else. */
const LOW_PX = 118;
const SHEET: Record<SheetAt, string> = { low: "var(--sheet-low)", half: "54dvh", tall: "calc(100dvh - 9rem)" };

/**
 * A clean start each time it's opened. Next keeps the last page alive but
 * hidden, and would otherwise bring back the site that was open before.
 */
export function Workspace() {
  const [visit, setVisit] = useState(0);
  useEffect(() => () => setVisit((n) => n + 1), []);
  return <Tool key={visit} />;
}

function Tool() {
  const s = useSite();
  const saving = useSaving(s);
  const theme = useTheme();
  const [tab, setTab] = useState<Tab>("site");
  const [sheet, setSheet] = useState<SheetAt>("half");
  const [low, setLow] = useState(LOW_PX);
  const [view, setView] = useState<"plan" | "outline" | "levels" | "3D">("plan");
  const in3D = view === "3D";
  const [map, setMap] = useState<import("ol/Map").default | null>(null);
  /** What the plan was showing when 3D was opened, and whether 3D is up over it yet. */
  const [from, setFrom] = useState<PlanView | null>(null);
  const [covered, setCovered] = useState(false);
  const cover = useCallback(() => setTimeout(() => setCovered(true), 250), []);
  const { hasSite, draw } = s;

  // A finished site goes straight to its design.
  const hadSite = useRef(false);
  useEffect(() => {
    if (!s.ready) return;
    if (hasSite && !hadSite.current) {
      setTab("design");
      // On a phone the drawing comes first. The panel is a tap away.
      setSheet("low");
    }
    if (!hasSite) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTab("site");
      setView("plan");
    }
    hadSite.current = hasSite;
  }, [hasSite, s.ready]);

  /** Get the phone sheet out of the way, for anything done on the map. */
  const showMap = useCallback(() => setSheet("low"), []);
  const toMap = useCallback(() => {
    setSheet("low");
    setView((v) => (v === "3D" ? "plan" : v));
  }, []);

  const find = useFind(s, map, theme);
  const editable = hasSite && !draw.kind && !s.finding;
  const flat = !in3D || !hasSite;
  const outlined = view === "outline" || view === "levels";
  /** Where the phone sheet was before the drawing was asked something, to go back to. */
  const sheetWas = useRef<SheetAt>("half");
  const showing = useShowing(s, theme === "dark" && !outlined, editable && flat, () => {
    if (sheet !== "low") sheetWas.current = sheet;
    toMap();
  });
  const putAway = () => {
    showing.stop();
    setSheet(sheetWas.current);
  };
  useKeys(s, showing.on ? putAway : null);

  // Turning a phone round changes the map's shape altogether, so the site is fitted to it again.
  const refit = useRef(() => {});
  useEffect(() => {
    refit.current = () => editable && flat && s.show({ fit: s.site.boundary });
  });
  useEffect(() => {
    const beside = window.matchMedia(BESIDE);
    const turned = () => refit.current();
    beside.addEventListener("change", turned);
    return () => beside.removeEventListener("change", turned);
  }, []);

  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ "--sheet-low": `${low}px` } as React.CSSProperties}>
      <TopBar s={s} saving={saving} />
      <div className="relative flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1 overflow-hidden bg-board">
          <h1 className="sr-only">Design a site</h1>
          {/* The plan stays put under 3D, so going there and back has no gap in it. */}
          <div className={`absolute inset-0 ${covered && !flat ? "invisible" : ""}`}>
            <SiteCanvas
              boundary={s.site.boundary}
              entrance={s.entrance}
              layout={s.layout}
              rough={s.isRough}
              drawing={draw.kind}
              draft={draw.points}
              guide={find.guide}
              onDraftPoint={draw.add}
              onDraftFinish={draw.finish}
              editable={editable}
              zones={s.mapZones}
              floodZones={showing.on === "flooding" ? NO_ZONES : s.mapFloodZones}
              pipes={s.site.pipes}
              ground={view === "levels" ? s.groundPicture : null}
              onBoundaryChange={s.moveBoundary}
              onEntranceChange={s.moveEntrance}
              roads={s.roads}
              onRoadsChange={s.dragRoads}
              roadsAreSet={s.roadsAreSet}
              selectedRoad={s.selectedRoad}
              onSelectRoad={s.selectRoad}
              addingSideRoad={s.addingSideRoad}
              onSideRoadAdded={s.dropSideRoad}
              onSideRoadTap={s.sideRoadTapped}
              roadProblem={s.roadProblem}
              noRoads={s.noRoads}
              onRoadStop={s.setRoadStop}
              onDragStateChange={s.drag}
              view={s.view}
              padding={fitPadding(s.finding, low)}
              openingPadding={openingPadding()}
              tightPlotIds={s.tightPlotIds}
              theme={theme}
              look={outlined ? "lines" : "colour"}
              answer={showing.answer}
              shape={tab === "site"}
              finding={s.finding}
              onMap={setMap}
              onTap={() => {
                showMap();
                if (showing.on) showing.stop();
              }}
            />
          </div>
          {flat ? (
            <>
              <GridRulers map={map} />
              <div className={`absolute bottom-[calc(var(--sheet-low)+4.5rem)] left-3 z-10 flex flex-col items-start gap-2 beside:bottom-3 beside:left-9 short:left-[max(0.75rem,env(safe-area-inset-left))] ${find.picked ? "max-lg:hidden" : ""}`}>
                <ScaleAndNorth map={map} />
              </div>
            </>
          ) : (
            <Scene3D boundary={s.site.boundary} layout={s.output?.layout ?? null} zones={s.mapZones} ground={s.ground} levels={s.levels} theme={theme} from={from} onShown={cover} />
          )}

          <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-2 beside:top-9 short:top-3">
            {editable && (
              <div className="rounded-md shadow-lift">
                <Segments
                  label="View"
                  value={view}
                  onChange={(v) => {
                    setView(v);
                    if (v === "3D") {
                      if (in3D) return;
                      const at = map?.getView();
                      const center = at?.getCenter();
                      setFrom(at && center ? { center: [center[0], center[1]], resolution: at.getResolution() ?? 1 } : null);
                      setCovered(false);
                      showMap();
                      // Roads can only be changed on the plan, so nothing stays picked up in 3D.
                      s.selectRoad(null);
                      s.setAddingSideRoad(false);
                    } else if (in3D) s.show({ fit: s.site.boundary });
                  }}
                  options={[
                    { value: "plan", label: "Plan" },
                    { value: "outline", label: "Outline" },
                    ...(s.groundPicture ? [{ value: "levels" as const, label: "Levels" }] : []),
                    { value: "3D", label: "3D" },
                  ]}
                />
              </div>
            )}
            {flat && (
              <div className="flex flex-col divide-y divide-rule rounded-md border border-rule bg-sheet shadow-lift">
                <IconButton icon="plus" label="Zoom in" className="below:hidden" onClick={() => zoom(map, 0.5)} />
                <IconButton icon="minus" label="Zoom out" className="below:hidden" onClick={() => zoom(map, 2)} />
                {hasSite && <IconButton icon="fit" label="Show the whole site" onClick={() => s.show({ fit: s.site.boundary })} />}
              </div>
            )}
            {/* On a phone the panel is in the way of the map, so the one thing that starts on the map is on it. */}
            {flat && tab === "design" && editable && s.canAddRoad && !s.addingSideRoad && (
              <Button
                icon="plus"
                className="shadow-lift beside:hidden"
                onClick={() => {
                  s.selectRoad(null);
                  s.setAddingSideRoad(true);
                  toMap();
                }}
              >
                Add a road
              </Button>
            )}
          </div>

          {/* Always here, so what turns up in it is read out. Neither takes up any room. */}
          <div role="status">
            <FindCard find={find} />
            <Hint s={s} saving={saving} hasPicked={find.picked !== null} showing={showing} onPutAway={putAway} designing={tab === "design" && flat} />
          </div>
          <p className="absolute right-0 bottom-[calc(var(--sheet-low)+3.25rem)] z-[6] bg-sheet/80 px-1.5 text-right text-[10px] text-ink-2 beside:bottom-0">
            {OS_CREDIT}
          </p>
        </main>

        <Panel tab={tab} setTab={(t) => { if (t !== tab) showing.stop(); setTab(t); }} sheet={sheet} setSheet={setSheet} low={low} setLow={setLow} s={s}>
          {tab === "site" && <SitePanel s={s} onLeave={toMap} onFound={() => map?.getTargetElement()?.focus({ preventScroll: true })} />}
          {tab === "design" && (
            <DesignPanel
              s={s}
              onLeave={toMap}
              onLevels={() => {
                setView("levels");
                showMap();
              }}
            />
          )}
          {tab === "planning" && <PlanningPanel s={s} showing={showing} />}
          {tab === "costs" && <CostsPanel s={s} showing={showing} />}
          {tab === "report" && <ReportPanel s={s} />}
        </Panel>
      </div>
      <Spoken s={s} />
      <SaveDialogs saving={saving} opening={!s.ready} />
    </div>
  );
}

/**
 * The headline figures, read out when they settle. Always on the page: a
 * screen reader only speaks up for words that change in something it already
 * knows about. Quiet mid-drag and while a better design might turn up.
 */
function Spoken({ s }: { s: Site }) {
  const settled = s.hasSite && s.metrics !== null && !s.isWorking && !s.isImproving && !s.isDragging;
  const now = !settled ? null : s.homes === 0 ? "No homes fit" : `${plural(s.homes, "home")}${s.needs ? "" : `, land value ${gbpShort(s.metrics!.residualLandValue)}`}`;
  const [said, setSaid] = useState("");
  if (now !== null && now !== said) setSaid(now);
  return (
    <p role="status" className="sr-only">
      {s.hasSite ? said : ""}
    </p>
  );
}

/** Room round whatever the map is told to show. The card about a piece of land sits over the bottom of it. */
function fitPadding(finding: boolean, low: number): [number, number, number, number] {
  if (asks(SHORT)) return [60, 60, finding ? 180 : 50, 24];
  if (typeof window === "undefined" || asks(BESIDE)) return [60, 60, finding ? 240 : 60, 70];
  return [60, 24, low + (finding ? 270 : 90), 24];
}

/** A phone opens with the panel half way up, so the country goes above it. */
function openingPadding(): [number, number, number, number] {
  if (typeof window === "undefined" || asks(BESIDE)) return [50, 40, 90, 50];
  return [12, 12, Math.round(window.innerHeight * 0.54) + 64, 12];
}

function zoom(map: import("ol/Map").default | null, by: number) {
  const view = map?.getView();
  view?.animate({ resolution: (view.getResolution() ?? 1) * by, duration: 200 });
}

function useKeys(s: Site, putAway: (() => void) | null) {
  const latest = useRef({ ...s, putAway });
  useEffect(() => {
    latest.current = { ...s, putAway };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { draw, undo, redo, addingSideRoad, setAddingSideRoad, selectedRoad, removeSelectedRoad, selectRoad, putAway } = latest.current;
      if (e.target instanceof HTMLElement && e.target.closest("input, select, textarea, [role=dialog]")) return;
      // Whatever is open over the site has the keys, wherever in it the last press was.
      if (document.querySelector("dialog[open]")) return;
      const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z";
      const act = draw.kind
        ? e.key === "Enter"
          ? draw.finish
          : e.key === "Escape"
            ? draw.cancel
            : e.key === "Backspace" || z
              ? draw.undo
              : null
        : z
          ? e.shiftKey
            ? redo
            : undo
          : e.key === "Escape"
            ? (putAway ?? (() => (addingSideRoad ? setAddingSideRoad(false) : selectRoad(null))))
            : (e.key === "Delete" || e.key === "Backspace") && selectedRoad
              ? removeSelectedRoad
              : null;
      // Enter also presses whatever button has focus: let the button have it.
      if (!act || (e.key === "Enter" && e.target instanceof HTMLButtonElement)) return;
      e.preventDefault();
      act();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function TopBar({ s, saving }: { s: Site; saving: Saving }) {
  const theme = useTheme();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const share = async () => {
    const url = s.share();
    const ok = await navigator.clipboard?.writeText(url).then(
      () => true,
      () => false
    );
    // No clipboard here: put the link where they can copy it by hand.
    if (!ok) window.history.replaceState(null, "", url);
    setCopied(ok ? "yes" : "no");
    setTimeout(() => setCopied(null), 2500);
  };
  return (
    <header className="z-20 flex min-h-13 shrink-0 flex-wrap items-center border-b border-rule bg-sheet pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] md:pl-[max(1rem,env(safe-area-inset-left))] short:min-h-12">
      <Link href={saving.state === "off" ? "/" : "/sites"} title={saving.state === "off" ? undefined : "My sites"} className="flex items-center gap-2 self-stretch pr-3 md:pr-4">
        <Mark className="size-6" />
        <span className="wide text-base font-bold max-sm:sr-only">Arnor</span>
      </Link>
      <div className="flex min-w-16 flex-1 items-center self-stretch border-l border-rule pl-2">
        {s.hasSite && (
          <input
            value={s.name}
            maxLength={80}
            onChange={(e) => s.setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            placeholder={s.defaultName}
            aria-label="Site name"
            className="h-9 w-full max-w-96 min-w-0 truncate rounded-md bg-transparent px-2 font-medium outline-none placeholder:text-ink-2 hover:bg-well focus:bg-well focus:outline-2 focus:outline-blue"
          />
        )}
      </div>
      <div className="ml-auto flex shrink-0 items-center">
        {s.hasSite && !s.draw.kind && !s.finding && (
          <>
            <IconButton icon="undo" label="Undo" disabled={!s.undo} onClick={() => s.undo?.()} />
            <IconButton icon="redo" label="Redo" disabled={!s.redo} onClick={() => s.redo?.()} className="max-sm:hidden" />
            <SaveButton saving={saving} />
            <Button className="mx-1.5" onClick={share}>
              {copied === "yes" ? "Link copied" : copied === "no" ? "Copy it from the address bar" : "Share"}
            </Button>
          </>
        )}
        {saving.account.status !== "off" && (
          <Link href="/sites" className="inline-flex min-h-9 items-center rounded-md px-3 font-medium text-blue hover:bg-blue-soft max-md:hidden">
            {saving.account.status === "out" ? "Sign in" : "My sites"}
          </Link>
        )}
        <IconButton className={saving.state === "off" ? "" : "max-sm:hidden"} icon={theme === "dark" ? "sun" : "moon"} label={theme === "dark" ? "Use light colours" : "Use dark colours"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")} />
      </div>
    </header>
  );
}

/** What to do on the map right now, with the buttons to do it. */
function Hint({ s, saving, showing, onPutAway, designing, hasPicked }: { s: Site; saving: Saving; hasPicked: boolean; showing: Showing; onPutAway: () => void; designing: boolean }) {
  const { draw } = s;
  const n = draw.points.length;
  let text: React.ReactNode = null;
  let buttons: React.ReactNode = null;
  if (!s.ready && s.savedId) {
    if (saving.asking) return null;
    text = saving.state === "waiting" ? "We can’t reach your account. Trying again" : <span className="working">Opening your site</span>;
  } else if (draw.kind) {
    text =
      n === 0
        ? draw.kind === "boundary"
          ? "Click round your land"
          : draw.pipe
            ? `Click along the ${PIPE_NAME[draw.pipe].toLowerCase()}, right across the site`
            : `Click round the land to keep ${draw.bars === "buildings" ? "homes" : "everything"} off`
        : draw.pipe
          ? n < 2
            ? "Keep clicking along it"
            : `Homes keep ${CLEAR_M[draw.pipe]} m away`
          : n < 3
          ? "Keep clicking round the edge"
          : `${hectares(draw.areaM2)} ha. Click the first point to finish`;
    buttons = (
      <>
        {n > 0 && <Button onClick={draw.undo}>Undo point</Button>}
        {draw.canFinish && (
          <Button kind="primary" onClick={draw.finish}>
            Finish
          </Button>
        )}
        {draw.canCancel && <IconButton icon="close" label="Cancel" onClick={draw.cancel} />}
      </>
    );
  } else if (s.finding) {
    if (hasPicked) return null;
    text = "Tap any land to see its edge";
    buttons = (
      <>
        <Button onClick={draw.startBoundary}>Draw it myself</Button>
        {s.stopFinding && <IconButton icon="close" label="Back to my site" onClick={s.stopFinding} />}
      </>
    );
  } else if (s.crossed) {
    text = <span className="font-medium text-red">The red line crosses itself. Move that corner back</span>;
    buttons = s.undo && <Button onClick={() => s.undo?.()}>Undo</Button>;
  } else if (s.isDragging && s.roadStop) {
    text = `It can’t go there. ${s.roadStop}`;
  } else if (s.addingSideRoad) {
    text = s.roadStop ?? "Drag from one road to another, or into empty land";
    buttons = <IconButton icon="close" label="Cancel" onClick={() => s.setAddingSideRoad(false)} />;
  } else if (s.roadProblem) {
    text = <span className="font-medium text-red">{s.roadProblem}</span>;
    buttons = s.undo && <Button onClick={() => s.undo?.()}>Undo</Button>;
  } else if (showing.on) {
    text = <span className={showing.isWorking ? "working" : ""}>{showing.say}</span>;
    buttons = (
      <>
        {showing.again && <Button onClick={showing.again}>Again</Button>}
        <IconButton icon="close" label="Close" onClick={onPutAway} />
      </>
    );
  } else if (designing && s.finishing?.offer && !s.isDragging && (s.finishing.canStart || s.finishing.isWorking || s.finishing.note)) {
    const { joined, isWorking, canStart, note, start } = s.finishing;
    const stops = s.streets?.deadEnds ?? 0;
    text = isWorking ? <span className="working">Finishing your roads</span> : (note ?? (!joined ? "The roads don’t meet" : stops > 0 ? `${stops} dead ${stops === 1 ? "end" : "ends"}` : "Your roads"));
    buttons = !isWorking && (
      <>
        {s.selectedRoad && <IconButton icon="bin" label="Remove this road" onClick={s.removeSelectedRoad} />}
        {canStart && <Button onClick={start}>Finish it for me</Button>}
      </>
    );
  } else if (s.selectedRoad) {
    text = "Side road selected";
    buttons = (
      <Button icon="bin" onClick={s.removeSelectedRoad}>
        Remove it
      </Button>
    );
  }
  if (!text || (!s.ready && !s.savedId)) return null;
  return (
    <div role={s.roadProblem ? "alert" : undefined} className="absolute inset-x-3 bottom-[calc(var(--sheet-low)+7.75rem)] z-10 mx-auto flex w-fit max-w-lg flex-wrap items-center gap-2 rounded-lg border border-rule bg-sheet py-1.5 pr-1.5 pl-4 shadow-lift beside:bottom-8 beside:max-lg:bottom-14">
      <p className="min-h-9 flex-auto basis-24 content-center pr-1 font-medium">{text}</p>
      {buttons && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{buttons}</div>}
    </div>
  );
}

function Panel({ tab, setTab, sheet, setSheet, low, setLow, s, children }: { tab: Tab; setTab: (t: Tab) => void; sheet: SheetAt; setSheet: (a: SheetAt) => void; low: number; setLow: (px: number) => void; s: Site; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers return a promise from scrollTo, which is no use to React as a clean-up.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [tab]);

  // Down, the sheet still shows the whole title block, which is taller in large text.
  const title = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = title.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setLow(Math.max(LOW_PX, el.offsetHeight)));
    seen.observe(el);
    return () => seen.disconnect();
  }, [setLow]);

  // Pull the sheet by its title block. The content keeps its own scrolling.
  const pull = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const [pulledTo, setPulledTo] = useState<number | null>(null);
  const drop = () => {
    const p = pull.current;
    pull.current = null;
    if (!p) return;
    if (!p.moved) setSheet(sheet === "low" ? "half" : "low");
    else if (pulledTo !== null) {
      const full = window.innerHeight;
      setSheet(pulledTo < full * 0.32 ? "low" : pulledTo < full * 0.66 ? "half" : "tall");
    }
    setPulledTo(null);
  };

  return (
    <aside
      ref={ref}
      style={{ "--sheet-h": pulledTo !== null ? `${pulledTo}px` : SHEET[sheet] } as React.CSSProperties}
      className={`@container z-20 flex flex-col bg-sheet below:absolute below:inset-x-0 below:bottom-0 below:h-[calc(var(--sheet-h)+3.25rem+env(safe-area-inset-bottom))] below:rounded-t-xl below:shadow-lift beside:w-[calc(clamp(min(22.5rem,50vw),39vw,25rem)+env(safe-area-inset-right))] beside:shrink-0 beside:border-l beside:border-rule beside:pr-[env(safe-area-inset-right)] ${pulledTo === null ? "below:transition-[height] below:duration-300 below:ease-out" : ""}`}
    >
      <div
        ref={title}
        className="shrink-0 touch-none beside:order-last beside:touch-auto beside:pb-[env(safe-area-inset-bottom)]"
        onPointerDown={(e) => {
          if (asks(BESIDE)) return;
          pull.current = { y: e.clientY, h: (ref.current?.offsetHeight ?? 0) - 52, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = pull.current;
          if (!p) return;
          if (Math.abs(e.clientY - p.y) > 6) p.moved = true;
          if (p.moved) setPulledTo(Math.min(window.innerHeight - 110, Math.max(low, p.h + p.y - e.clientY)));
        }}
        onPointerUp={drop}
        onPointerCancel={drop}
      >
        <button type="button" aria-label={sheet === "low" ? "Open the panel" : "Close the panel"} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSheet(sheet === "low" ? "half" : "low")} className="-mb-2 block w-full py-2.5 beside:hidden">
          <span className="mx-auto block h-1 w-10 rounded-full bg-edge" />
        </button>
        <TitleBlock s={s} low={sheet === "low"} />
      </div>
      <div ref={scroller} id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain beside:border-t beside:border-rule below:transition-[visibility] below:duration-300 ${sheet === "low" && pulledTo === null ? "below:invisible" : ""}`}>
        {children}
      </div>
      <div role="tablist" aria-label="Steps" onKeyDown={chooseByArrows} className="grid shrink-0 grid-cols-5 divide-x divide-rule border-t border-rule bg-sheet below:pb-[env(safe-area-inset-bottom)] beside:order-first beside:border-t-0">
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              aria-controls="panel"
              disabled={!s.hasSite && t.id !== "site"}
              onClick={() => {
                setSheet(on && sheet !== "low" ? "low" : sheet === "low" ? "half" : sheet);
                setTab(t.id);
              }}
              className={`relative flex h-13 short:h-11 items-center justify-center gap-1.5 font-medium transition-colors disabled:text-ink-2 disabled:opacity-60 below:flex-col below:gap-0.5 below:text-[min(0.75rem,4.6vw)] ${on ? "text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              <Icon name={t.id} className={`beside:hidden ${on ? "text-blue" : ""}`} />
              {t.label}
              {on && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue below:top-0 below:bottom-auto" />}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

/** As on a drawing: the figures that matter, always in the same corner. */
function TitleBlock({ s, low }: { s: Site; low: boolean }) {
  const change = useChange(s);
  if (!s.hasSite) {
    if (!low) return null;
    return (
      <div className="px-5 pt-1 pb-3 beside:hidden">
        <p className="text-base font-semibold">Find your land</p>
      </div>
    );
  }
  const land = !s.metrics ? null : s.needs ? (s.needs === "price" ? "Needs a sale price" : "Needs one figure") : s.homes > 0 ? <SiteFigure s={s} value={s.metrics.residualLandValue} format={gbpShort} /> : "None";
  return (
    <div className="select-none">
      <dl className="grid grid-cols-2 divide-x divide-rule border-rule below:border-b beside:border-t">
        <Figure label="Homes" change={change && change.homes !== 0 ? signed(change.homes, String) : null} value={s.metrics ? <SiteFigure s={s} value={s.homes} /> : null} working={s.isWorking} />
        <Figure label="Land value" change={change && Math.abs(change.land) >= 500 ? signed(change.land) : null} value={land} words={s.needs !== null} working={s.isWorking} />
      </dl>
      <dl className="flex min-h-9 items-center gap-2 border-rule px-5 py-1.5 short:px-3 short:py-1 below:border-b beside:border-t">
        <dt className="sr-only">Rules</dt>
        <dd className="flex items-center gap-2">
          {/* A verdict on a design that's about to be beaten is only alarming. */}
          {s.isImproving && s.rules?.verdict !== "fail" ? (
            <span className="working font-medium">Trying for a better design</span>
          ) : (
            <>
              {s.rules && <VerdictMark verdict={s.rules.verdict} />}
              <span className="font-medium">{s.rules?.text ?? "Checking the rules"}</span>
            </>
          )}
        </dd>
      </dl>
    </div>
  );
}

/** `change` is what the last thing the user did was worth. Not coloured: fewer homes can be the better scheme. */
function Figure({ label, change, value, words = false, working }: { label: string; change: string | null; value: React.ReactNode; words?: boolean; working: boolean }) {
  return (
    <div className="px-[min(1.25rem,5cqi)] py-2 beside:py-3 short:flex short:flex-wrap short:items-baseline short:justify-between short:gap-x-2 short:px-3 short:py-1">
      <dt className="flex items-baseline justify-between gap-2 text-xs text-ink-2 beside:text-sm">
        {label}
        {change && (
          <span title="From your last change" className="arrives font-semibold text-ink">
            {change}
          </span>
        )}
      </dt>
      <dd className={`truncate ${words ? "text-base/6 font-semibold beside:text-base/7 short:text-sm" : "wide text-[min(1.25rem,8cqi)] leading-tight font-bold beside:text-[min(1.5rem,8cqi)] short:text-lg"} ${working ? "working" : ""} ${value === null ? "text-edge" : ""}`}>{value ?? "…"}</dd>
    </div>
  );
}
