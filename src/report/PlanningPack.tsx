"use client";

// The planning pack: the drawings and lists a planner, a highways officer
// and an architect ask for first, each on a sheet of the right size at a
// true scale. It carries no prices: what the land is worth is nobody's
// business at the council, and that's in the report instead.

import { useMemo, type ReactNode } from "react";
import { homeName } from "@/copy/homes";
import { onDay } from "@/ui/when";
import * as geo from "@/engine/geometry";
import { heightAt } from "@/engine/ground";
import { LEAST_WALL_M } from "@/engine/levels";
import { pathAt } from "@/engine/roadPath";
import { GARAGE_INSIDE_WIDTH_M } from "@/engine/rules";
import type { BNGPoint } from "@/engine/types";
import { oneIn } from "@/lib/ground/slope";
import { useLorry } from "@/lib/lorry/ask";
import type { Round } from "@/lib/lorry/drive";
import { bodyAt, groundCovered, LORRY, SWING_M, wheelAt, WHEELS } from "@/lib/lorry/lorry";
import { lorryResult } from "@/lib/lorry/result";
import { needsOf, type Need } from "@/lib/pack/needs";
import { plotRows, typeCode, type PlotRow } from "@/lib/pack/schedule";
import { gradesOf, ROOF_M, sectionsOf, STOREY_M, type Section } from "@/lib/pack/sections";
import { standardsOf, type Standard } from "@/lib/pack/standards";
import { notChecked, TITLES, type Finding } from "@/lib/siteChecks/what";
import { contoursIn, contourStep, labelAt } from "@/map/contours";
import { frameOf } from "@/map/drawing/homes";
import { joinUp } from "@/lib/pack/dxf";
import { LIGHT_MAP } from "@/map/palette";
import { OS_CREDIT } from "@/map/baseMap/layers";
import { extentOf, PlanSvg } from "@/map/PlanSvg";
import { useBaseMap } from "@/map/useBaseMap";
import { resolveJurisdiction } from "@/rules/jurisdictions";
import { VerdictMark } from "@/ui/controls";
import { hectares, plural } from "@/ui/format";
import type { Site } from "@/workspace/useSite";
import { Cell, H, NorthAndScale, PAPER, paperName, PaperView, Sheet, type Paper } from "./paper";

const MARGINS = 24;
/** Room under a drawing for its title block and the foot of the sheet, mm. */
const BELOW = 46;
/** Land shown round the site, m. */
const ROUND = 8;
/** How fine a drawing's detail goes. */
const PRINT_DPI = 200;
const ROWS_A_PAGE = 40;

const INK = "#15191c";
const LEVEL_INK = "#8a5a2b";
const WALL_INK = "#b3431e";
const CUT_INK = "#1553e0";
const RED = LIGHT_MAP.siteLine;

/** The smallest sheet, at the best scale, that the site fits on. Councils ask for 1:500 where it will go. */
function sheetFor(widthM: number, heightM: number): { size: Paper; scale: number } {
  for (const scale of [500, 1000, 1250, 2500])
    for (const size of ["a3", "a2", "a1"] as const) {
      const [w, h] = PAPER[size];
      if (((widthM + 2 * ROUND) * 1000) / scale <= w - MARGINS && ((heightM + 2 * ROUND) * 1000) / scale <= h - MARGINS / 2 - BELOW) return { size, scale };
    }
  return { size: "a1", scale: 5000 };
}

export function PlanningPack({ s, title, preparedBy, onClose }: { s: Site; title: string; preparedBy: string; onClose: () => void }) {
  const { boundary } = s.site;
  const layout = s.output!.layout;
  const { ground, levels } = s;
  const e = extentOf(boundary);
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const rows = useMemo(() => plotRows(layout, levels), [layout, levels]);
  const sections = useMemo(() => (ground && levels ? sectionsOf(boundary, layout, (p) => heightAt(ground, p), levels) : []), [boundary, layout, ground, levels]);
  const { rounds, failed } = useLorry(layout.roads.length > 0 ? layout : null);
  const lorry = useMemo(() => (rounds ? lorryResult(rounds) : null), [rounds]);
  // Roads short enough to back out of have nothing to draw.
  const drawLorry = layout.roads.length > 0 && !failed && (rounds === null || rounds.some((r) => r.stops.length > 0));
  const rules = useMemo(
    () => standardsOf({ layout, site: boundary, rows, levels, lorry, view: s.viewOut, openPercent: s.openPercent, garageInsideM: resolveJurisdiction(s.localAuthority).localPlanning?.garageInsideWidthM?.value ?? GARAGE_INSIDE_WIDTH_M }),
    [layout, boundary, rows, levels, lorry, s.viewOut, s.openPercent, s.localAuthority]
  );
  const needs = needsOf({ nation: s.nation, homes: rows.length, areaHa: s.areaHa, found: s.found, newRoad: layout.roads.length > 0, levels: levels !== null });

  // The location plan is A4 at the scale every council asks for, or the next one up for a big site.
  const location = { width: 186, height: 222 };
  const locationScale = [1250, 2500, 5000].find((n) => ((e.width + 40) * 1000) / n <= location.width && ((e.height + 40) * 1000) / n <= location.height) ?? 10000;
  const { size, scale } = sheetFor(e.width, e.height);
  const drawing = { width: PAPER[size][0] - MARGINS, height: PAPER[size][1] - MARGINS / 2 - BELOW };
  const roundMap = useBaseMap(boundary, (Math.max(location.width, location.height) * locationScale) / 1000, 1800, 2);
  const underMap = useBaseMap(boundary, (Math.max(drawing.width, drawing.height) * scale) / 1000, 2200);

  const pagesOfHomes = Math.ceil(rows.length / ROWS_A_PAGE);
  // Who owns it is the buyer's business, not the council's.
  const foundOn = sheetsOf(s.found.filter((f) => f.id !== "titles"));
  const contents = ["Location plan", "Proposed layout", ...(drawLorry ? ["Bin lorry"] : []), ...(levels ? ["Levels", "Sections"] : []), "Homes and parking", "Rules, and what this does", "Found on the land", "Still to get"];
  const after = (name: string, than: string) => contents.indexOf(name) > contents.indexOf(than);
  const firstOf = (name: string) => 2 + contents.indexOf(name) + (after(name, "Homes and parking") ? pagesOfHomes - 1 : 0) + (after(name, "Found on the land") ? foundOn.length - 1 : 0);
  const pages = 1 + contents.length + pagesOfHomes - 1 + foundOn.length - 1;
  const foot = (n: number) => ({ title, date, pages, n });
  const block = { title, date, preparedBy };

  const coverScale = [250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000].find((n) => (e.width * 1000) / n <= 172 && (e.height * 1000) / n <= 118) ?? 10000;
  const mix = [...new Set(rows.map((r) => r.type))].sort().map((t) => ({ t, n: rows.filter((r) => r.type === t).length }));

  return (
    <PaperView title={`Planning pack: ${title}`} saveAs={`${title} planning pack`} onClose={onClose}>
      <Sheet foot={foot(1)}>
        <h1 className="wide text-[25pt] leading-[1.1] font-bold">{title}</h1>
        <p className="mt-1 text-ink-2">
          Planning pack, {date}
          {preparedBy && `, prepared by ${preparedBy}`}
        </p>
        <div className="mt-5 overflow-hidden border border-ink" style={{ width: "186mm", height: "130mm" }}>
          <PlanSvg boundary={boundary} layout={layout} zones={s.mapZones} mPerPx={(coverScale * 25.4) / 1000 / PRINT_DPI} lineM={(0.6 * coverScale) / 1000} frameM={{ width: (186 * coverScale) / 1000, height: (130 * coverScale) / 1000 }} className="size-full" label={`The scheme: ${plural(s.homes, "home")}`} />
        </div>
        <div className="grid grid-cols-4 border-x border-b border-ink">
          <Cell label="Homes">{s.homes}</Cell>
          <Cell label="Site">{hectares(s.areaM2)} ha</Cell>
          <Cell label="Homes per hectare">{Math.round(s.homes / s.areaHa)}</Cell>
          <Cell label="Parking spaces">{rows.reduce((n, r) => n + r.spaces, 0)}</Cell>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-x-10 text-[9pt]">
          <div>
            <h2 className="mb-1.5 font-semibold">In this pack</h2>
            <ol>
              {contents.map((c) => (
                <li key={c} className="flex justify-between border-b border-rule py-[0.7mm]">
                  <span>{c}</span>
                  <span className="text-ink-2">{firstOf(c)}</span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h2 className="mb-1.5 font-semibold">The homes</h2>
            <ul>
              {mix.map(({ t, n }) => (
                <li key={t} className="flex justify-between border-b border-rule py-[0.7mm]">
                  <span>{homeName(t)}</span>
                  <span className="font-medium">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-auto pt-3 text-[8pt] text-ink-2">
          Drawn by computer from open maps and heights, to start a conversation with a council and give an architect a head start. It isn’t a survey or a design to build from. Planting, sheds, cars and roof shapes only show how it could look.
        </p>
      </Sheet>

      <Sheet foot={foot(firstOf("Location plan"))}>
        <Drawn width={location.width} height={location.height} scale={locationScale}>
          <PlanSvg boundary={boundary} layout={null} mPerPx={1} lineM={(0.8 * locationScale) / 1000} frameM={{ width: (location.width * locationScale) / 1000, height: (location.height * locationScale) / 1000 }} ground={roundMap} className="size-full" label="Location plan" />
          {!roundMap && <p className="absolute top-3 right-3 max-w-[60mm] bg-sheet text-right text-[8pt] text-ink-2">The Ordnance Survey map hasn’t loaded, so only the red line is shown.</p>}
        </Drawn>
        <TitleBlock {...block} n={firstOf("Location plan")} name="Location plan" scale={locationScale} size="a4" extra={["Grid reference", `${Math.round(e.centre[0])}, ${Math.round(e.centre[1])}`]} />
        <p className="mt-2 text-[8pt] text-ink-2">
          Site edged red, {hectares(s.areaM2)} hectares. {roundMap && `${OS_CREDIT}. `}The copy that goes in with an application has to be on a licensed Ordnance Survey plan.
        </p>
      </Sheet>

      <Sheet size={size} foot={foot(firstOf("Proposed layout"))}>
        <Drawn {...drawing} scale={scale}>
          <PlanSvg boundary={boundary} layout={layout} zones={s.mapZones} look="lines" mPerPx={(scale * 25.4) / 1000 / PRINT_DPI} lineM={(0.6 * scale) / 1000} frameM={{ width: (drawing.width * scale) / 1000, height: (drawing.height * scale) / 1000 }} ground={underMap} unlabelled className="size-full" label="Proposed layout">
            {(xy) => <LayoutNotes s={s} rows={rows} xy={xy} mm={scale / 1000} />}
          </PlanSvg>
          <Key>
            <KeyLine colour={RED} wide>Site boundary</KeyLine>
            <p>12 3S is plot 12, a 3-bed semi</p>
            <p>S semi, T terraced, D detached, B bungalow</p>
            {s.viewOut && <KeyLine colour={CUT_INK} dashed>View needed when pulling out</KeyLine>}
            {s.mapZones.length > 0 && <KeyLine colour={LIGHT_MAP.keepClear} dashed>Kept clear</KeyLine>}
          </Key>
        </Drawn>
        <TitleBlock {...block} n={firstOf("Proposed layout")} name="Proposed layout" scale={scale} size={size} extra={["Roads", `${layout.roads[0]?.widthM ?? 5.5} m wide, ${layout.roads[0]?.pavementWidthM ?? 2} m pavements`]} />
      </Sheet>

      {drawLorry && (
        <Sheet size={size} foot={foot(firstOf("Bin lorry"))}>
          <Drawn {...drawing} scale={scale}>
            <PlanSvg boundary={boundary} layout={layout} look="bare" mPerPx={(scale * 25.4) / 1000 / PRINT_DPI} lineM={(0.5 * scale) / 1000} frameM={{ width: (drawing.width * scale) / 1000, height: (drawing.height * scale) / 1000 }} unlabelled className="size-full" label="Bin lorry">
              {(xy) => <LorryNotes s={s} rounds={rounds ?? []} xy={xy} mm={scale / 1000} />}
            </PlanSvg>
            {!rounds && <p className="working absolute top-3 right-3 bg-sheet text-[8pt]">Working out every turn</p>}
            <Key>
              <KeyLine colour="#c9cdd0" wide>Ground the lorry covers</KeyLine>
              <KeyLine colour={CUT_INK}>Its wheels</KeyLine>
              <p>
                {LORRY.lengthM} m long, {LORRY.widthM} m wide, turns in {LORRY.kerbToKerbM} m kerb to kerb
              </p>
            </Key>
          </Drawn>
          <TitleBlock {...block} n={firstOf("Bin lorry")} name="Bin lorry" scale={scale} size={size} extra={["Lorry", "Phoenix 2 Duo, 3 axles"]} />
          <p className="mt-2 text-[8pt] text-ink-2">
            {lorry && `${lorry.say}. `}Worked out by computer: every wheel stays on the road, and the body goes no more than {SWING_M} m over the pavement. It doesn’t allow for how long the steering takes to turn, so a highways engineer’s own drawing is still needed.
          </p>
        </Sheet>
      )}

      {ground && levels && (
        <>
          <Sheet size={size} foot={foot(firstOf("Levels"))}>
            <Drawn {...drawing} scale={scale}>
              <PlanSvg boundary={boundary} layout={layout} look="bare" mPerPx={(scale * 25.4) / 1000 / PRINT_DPI} lineM={(0.5 * scale) / 1000} frameM={{ width: (drawing.width * scale) / 1000, height: (drawing.height * scale) / 1000 }} unlabelled className="size-full" label="Levels">
                {(xy) => <LevelNotes s={s} rows={rows} sections={sections} xy={xy} mm={scale / 1000} />}
              </PlanSvg>
              <Key>
                <KeyLine colour={LEVEL_INK}>Ground as it is now, m</KeyLine>
                <p>
                  <strong>42.65</strong> on a home is its floor
                </p>
                <KeyLine colour={WALL_INK} wide>Retaining wall, and its height</KeyLine>
                <KeyLine colour={CUT_INK} dashed>Where the sections are cut</KeyLine>
              </Key>
            </Drawn>
            <TitleBlock {...block} n={firstOf("Levels")} name="Levels" scale={scale} size={size} extra={["Heights", "Metres above sea level (Ordnance Datum)"]} />
          </Sheet>
          <SectionSheet s={s} sections={sections} foot={foot(firstOf("Sections"))} block={block} n={firstOf("Sections")} />
        </>
      )}

      {Array.from({ length: pagesOfHomes }, (_, i) => (
        <Sheet key={i} foot={foot(firstOf("Homes and parking") + i)}>
          <H>{i === 0 ? "Homes and parking" : "Homes and parking, continued"}</H>
          <Homes rows={rows.slice(i * ROWS_A_PAGE, (i + 1) * ROWS_A_PAGE)} levels={levels !== null} />
          {i === pagesOfHomes - 1 && (
            <p className="mt-3 text-[8.5pt] text-ink-2">
              In all: {plural(rows.length, "home")}, {Math.round(rows.reduce((n, r) => n + r.giaM2, 0)).toLocaleString("en-GB")} m² of floor, {rows.reduce((n, r) => n + r.spaces, 0)} parking spaces
              {rows.some((r) => r.garage) && ` and ${plural(rows.filter((r) => r.garage).length, "garage")}`}. Floor is what’s inside the walls. Every plot number matches the drawings.
            </p>
          )}
        </Sheet>
      ))}

      <Sheet foot={foot(firstOf("Rules, and what this does"))}>
        <H>Rules, and what this does</H>
        <p className="mb-3 text-ink-2">Measured off the finished layout, not off what it set out to do.</p>
        <Standards rules={rules} />
        {s.elsewhere && <p className="mt-3 text-[8.5pt] text-ink-2">{s.councilName}’s own standards may differ: these are the usual ones.</p>}
      </Sheet>

      {foundOn.map((found, i) => (
        <Sheet key={i} foot={foot(firstOf("Found on the land") + i)}>
          <H>{i === 0 ? "Found on the land" : "Found on the land, continued"}</H>
          <OnTheLand s={s} found={found} last={i === foundOn.length - 1} />
        </Sheet>
      ))}

      <Sheet foot={foot(firstOf("Still to get"))}>
        <H>Still to get before you apply</H>
        <p className="mb-3 text-ink-2">What a council will ask for that a computer can’t supply. Ask yours for its own list too: every council adds to this.</p>
        <Needs list={needs} />
        {s.found.some((f) => f.needs) && <p className="mt-3 text-[8.5pt] text-ink-2">What this particular land calls for is on sheet {firstOf("Found on the land")}.</p>}
      </Sheet>
    </PaperView>
  );
}

// ------------------------------------------------------------ the sheets' furniture

function Drawn({ width, height, scale, children }: { width: number; height: number; scale: number; children: ReactNode }) {
  return (
    <div className="relative overflow-hidden border border-ink" style={{ width: `${width}mm`, height: `${height}mm` }}>
      {children}
      <NorthAndScale scale={scale} />
    </div>
  );
}

function TitleBlock({ title, date, preparedBy, n, name, scale, size, extra }: { title: string; date: string; preparedBy: string; n: number; name: string; scale: number; size: Paper; extra: [string, string] }) {
  return (
    <div className="grid grid-cols-6 border-x border-b border-ink">
      <Cell small label="Site">{title}</Cell>
      <Cell small label="Drawing">{name}</Cell>
      <Cell small label="Scale">
        1:{scale.toLocaleString("en-GB")} at {paperName(size)}
      </Cell>
      <Cell small label={extra[0]}>{extra[1]}</Cell>
      <Cell small label="Number and date">
        {String(n).padStart(2, "0")}, {date}
      </Cell>
      <Cell small label="Prepared by">{preparedBy || "Not given"}</Cell>
    </div>
  );
}

const Key = ({ children }: { children: ReactNode }) => <div className="absolute right-0 bottom-0 space-y-1 border-t border-l border-ink bg-sheet px-3 py-2 text-[7.5pt] leading-tight">{children}</div>;

const KeyLine = ({ colour, wide, dashed, children }: { colour: string; wide?: boolean; dashed?: boolean; children: ReactNode }) => (
  <p className="flex items-center gap-2">
    <svg viewBox="0 0 24 4" className="h-1 w-6" aria-hidden>
      <path d="M0 2H24" stroke={colour} strokeWidth={wide ? 3 : 1.5} strokeDasharray={dashed ? "4 2.5" : undefined} />
    </svg>
    {children}
  </p>
);

// ------------------------------------------------------------ on the drawings

type Xy = (p: BNGPoint) => [number, number];
const pathOf = (xy: Xy, points: BNGPoint[], closed = false) => `M${points.map((p) => xy(p).map((v) => v.toFixed(2)).join(" ")).join("L")}${closed ? "Z" : ""}`;

/** Words on a drawing, `size` mm tall on the paper, turned to run along `along`, never upside down. */
function Words({ at, xy, mm, size, along, bold, colour = INK, children }: { at: BNGPoint; xy: Xy; mm: number; size: number; along?: BNGPoint; bold?: boolean; colour?: string; children: ReactNode }) {
  const [x, y] = xy(at);
  let turn = along ? (Math.atan2(-along[1], along[0]) * 180) / Math.PI : 0;
  if (turn > 90) turn -= 180;
  if (turn <= -90) turn += 180;
  return (
    <text x={x.toFixed(2)} y={y.toFixed(2)} transform={along && `rotate(${turn.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})`} fontSize={(size * mm).toFixed(3)} fontWeight={bold ? 650 : 500} textAnchor="middle" dominantBaseline="central" fill={colour} stroke="#fff" strokeWidth={(size * 0.28 * mm).toFixed(3)} paintOrder="stroke">
      {children}
    </text>
  );
}

/** Where a home's two lines of words go: one each side of the middle of the house, the first one on top. */
function twoLines(p: Parameters<typeof frameOf>[0], gapM: number): { top: BNGPoint; low: BNGPoint; along: BNGPoint } {
  const f = frameOf(p);
  const mid = (f.houseFrontM + f.houseBackM) / 2;
  // Up the page once turned the right way up.
  const flat = Math.abs(f.u[0]) < 1e-6 ? f.u[1] > 0 : f.u[0] > 0;
  const up: BNGPoint = flat ? [-f.u[1], f.u[0]] : [f.u[1], -f.u[0]];
  const c = f.at(f.widthM / 2, mid);
  return { top: geo.add(c, geo.scale(up, gapM / 2)), low: geo.sub(c, geo.scale(up, gapM / 2)), along: f.u };
}

function LayoutNotes({ s, rows, xy, mm }: { s: Site; rows: PlotRow[]; xy: Xy; mm: number }) {
  const layout = s.output!.layout;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const main = layout.roads[0];
  const green = layout.greensBng?.[0];
  return (
    <>
      {layout.plots.map((p) => {
        const r = byId.get(p.id)!;
        const { top, low, along } = twoLines(p, 3 * mm);
        return (
          <g key={p.id}>
            <Words at={top} {...{ xy, mm, along }} size={2.6} bold>
              {r.no}
            </Words>
            <Words at={low} {...{ xy, mm, along }} size={2.1}>
              {typeCode(p.houseType)}
            </Words>
          </g>
        );
      })}
      {green && geo.area(green) > 100 && (
        <Words at={geo.scale(green.reduce((a, b) => geo.add(a, b)), 1 / green.length)} {...{ xy, mm }} size={2.6} bold>
          Green, {Math.round(geo.area(green)).toLocaleString("en-GB")} m²
        </Words>
      )}
      {main && <RoadWidth road={main} xy={xy} mm={mm} />}
      {s.viewOut && (
        <g fill="none" stroke={CUT_INK} strokeWidth={0.25 * mm} strokeDasharray={`${1.6 * mm} ${mm}`}>
          <path d={pathOf(xy, [s.viewOut.left, s.viewOut.eye, s.viewOut.right])} />
        </g>
      )}
    </>
  );
}

/** The road's width, measured across it part way up. */
function RoadWidth({ road, xy, mm }: { road: NonNullable<Site["output"]>["layout"]["roads"][number]; xy: Xy; mm: number }) {
  const { point, dir } = pathAt(road.centerlineBng, 14);
  const n: BNGPoint = [-dir[1], dir[0]];
  const half = road.widthM / 2;
  const [a, b] = [geo.add(point, geo.scale(n, half)), geo.sub(point, geo.scale(n, half))];
  const tick = geo.scale(geo.normalize(geo.add(n, dir)), 0.8 * mm);
  return (
    <g>
      <path d={[pathOf(xy, [a, b]), pathOf(xy, [geo.add(a, tick), geo.sub(a, tick)]), pathOf(xy, [geo.add(b, tick), geo.sub(b, tick)])].join("")} fill="none" stroke={INK} strokeWidth={0.2 * mm} />
      <Words at={geo.add(point, geo.scale(dir, 1.6 * mm))} {...{ xy, mm }} along={n} size={2.2}>
        {road.widthM.toFixed(1)} m
      </Words>
    </g>
  );
}

/** What a highways officer looks for: all the ground the lorry covers, and the line of each wheel. */
function LorryNotes({ s, rounds, xy, mm }: { s: Site; rounds: Round[]; xy: Xy; mm: number }) {
  const { plots } = s.output!.layout;
  return (
    <>
      <path d={plots.map((p) => pathOf(xy, p.plotBng, true)).join("")} fill="none" stroke={INK} strokeOpacity={0.4} strokeWidth={0.15 * mm} />
      <path d={plots.flatMap((p) => [p.footprintBng, ...(p.garageBng ? [p.garageBng] : [])]).map((r) => pathOf(xy, geo.ensureCCW(r), true)).join("")} fill="#f1efeb" stroke={INK} strokeOpacity={0.6} strokeWidth={0.2 * mm} />
      {rounds.map(({ poses, stops }, i) => (
        <g key={i} fill="none" strokeLinejoin="round">
          <path d={groundCovered(poses).map(({ ring }) => pathOf(xy, geo.ensureCCW(ring), true)).join("")} fill="#15191c" fillOpacity={0.16} />
          <path d={WHEELS.map((w) => pathOf(xy, poses.map((p) => wheelAt(p, w)))).join("")} stroke={CUT_INK} strokeWidth={0.13 * mm} />
          {stops.map((stop, k) => (
            <g key={k}>
              {/* The lorry itself, everywhere it stops to change direction. */}
              <path d={poses.slice(stop.from, stop.to).filter((p, n, all) => n > 0 && p.back !== all[n - 1].back).map((p) => pathOf(xy, bodyAt(p), true)).join("")} stroke={INK} strokeWidth={0.2 * mm} />
              <Words at={stop.at} {...{ xy, mm }} size={2.6} bold colour={stop.moves === null ? WALL_INK : INK}>
                {stop.moves === null ? "Can’t turn" : plural(stop.moves, "move")}
              </Words>
            </g>
          ))}
        </g>
      ))}
    </>
  );
}

function LevelNotes({ s, rows, sections, xy, mm }: { s: Site; rows: PlotRow[]; sections: Section[]; xy: Xy; mm: number }) {
  const { ground, levels, slope } = s;
  const layout = s.output!.layout;
  const site = s.site.boundary;
  const contours = useMemo(() => (ground && slope ? contoursIn(ground, site, contourStep(slope.high.z - slope.low.z)) : []), [ground, slope, site]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const walls = levels!.walls.filter((w) => w.tallestM >= LEAST_WALL_M && geo.length(geo.sub(w.b, w.a)) > 1.5);
  const steps = gradesOf(levels!, 25);
  return (
    <>
      <path d={layout.plots.map((p) => pathOf(xy, p.plotBng, true)).join("")} fill="none" stroke={INK} strokeOpacity={0.55} strokeWidth={0.15 * mm} />
      <g fill="none" stroke={LEVEL_INK} strokeWidth={0.18 * mm}>
        {contours.map((c) => (
          <path key={c.z} d={joinUp(c.lines).map((l) => pathOf(xy, l)).join("")} />
        ))}
      </g>
      <path d={layout.plots.flatMap((p) => [p.footprintBng, ...(p.garageBng ? [p.garageBng] : [])]).map((r) => pathOf(xy, geo.ensureCCW(r), true)).join("")} fill="#f1efeb" stroke={INK} strokeWidth={0.35 * mm} />
      {slope &&
        contours.map((c) => (
          <Words key={c.z} at={labelAt(c, slope.low.p, slope.high.p)} {...{ xy, mm }} size={2} colour={LEVEL_INK}>
            {c.z}
          </Words>
        ))}
      <path d={walls.map((w) => pathOf(xy, [w.a, w.b])).join("")} fill="none" stroke={WALL_INK} strokeWidth={0.6 * mm} strokeLinecap="butt" />
      {walls
        .filter((w) => geo.length(geo.sub(w.b, w.a)) > 6 * mm && w.tallestM >= 0.6)
        .map((w, i) => {
          const along = geo.normalize(geo.sub(w.b, w.a));
          const mid = geo.scale(geo.add(w.a, w.b), 0.5);
          return (
            <Words key={i} at={geo.add(mid, geo.scale([-along[1], along[0]], 1.4 * mm))} {...{ xy, mm, along }} size={1.8} colour={WALL_INK}>
              {w.tallestM.toFixed(1)} m
            </Words>
          );
        })}
      {layout.plots.map((p) => {
        const r = byId.get(p.id)!;
        const { top, low, along } = twoLines(p, 2.9 * mm);
        return (
          <g key={p.id}>
            <Words at={top} {...{ xy, mm, along }} size={2.3} bold>
              {r.floorM!.toFixed(2)}
            </Words>
            <Words at={low} {...{ xy, mm, along }} size={2}>
              {r.no}
            </Words>
          </g>
        );
      })}
      {steps.map((g) => {
        const path = layout.roads[g.road].centerlineBng;
        const { point, dir } = pathAt(path, (g.from + g.to) / 2);
        const down = g.rise > 0 ? geo.scale(dir, -1) : dir;
        const tail = geo.sub(point, geo.scale(down, 5 * mm));
        const head = geo.add(point, geo.scale(down, 5 * mm));
        const side: BNGPoint = [-down[1], down[0]];
        const barb = (k: number) => geo.sub(head, geo.sub(geo.scale(down, 1.4 * mm), geo.scale(side, k * 0.7 * mm)));
        const z = levels!.roads[g.road].stations.reduce((a, b) => (Math.abs(b.at - (g.from + g.to) / 2) < Math.abs(a.at - (g.from + g.to) / 2) ? b : a)).z;
        return (
          <g key={`${g.road}-${g.from}`}>
            {Math.abs(g.rise) >= 0.01 && <path d={`${pathOf(xy, [tail, head])}${pathOf(xy, [barb(1), head, barb(-1)])}`} fill="none" stroke={INK} strokeWidth={0.2 * mm} />}
            <Words at={geo.add(point, geo.scale(side, 1.5 * mm))} {...{ xy, mm }} along={dir} size={2}>
              {oneIn(Math.abs(g.rise))}
            </Words>
            <Words at={geo.sub(point, geo.scale(side, 1.6 * mm))} {...{ xy, mm }} along={dir} size={2.1} bold>
              {z.toFixed(2)}
            </Words>
          </g>
        );
      })}
      {sections.map((c) => {
        const u = geo.normalize(geo.sub(c.to, c.from));
        return (
          <g key={c.name}>
            <path d={pathOf(xy, [c.from, c.to])} fill="none" stroke={CUT_INK} strokeWidth={0.3 * mm} strokeDasharray={`${4 * mm} ${1.2 * mm} ${0.6 * mm} ${1.2 * mm}`} />
            {[geo.sub(c.from, geo.scale(u, 2 * mm)), geo.add(c.to, geo.scale(u, 2 * mm))].map((p, i) => (
              <Words key={i} at={p} {...{ xy, mm }} size={3.4} bold colour={CUT_INK}>
                {c.name}
              </Words>
            ))}
          </g>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------ sections

/** How many times taller than life the road is drawn. At true scale you can't see a road's slope. */
const TALLER = 5;

function SectionSheet({ s, sections, foot, block, n }: { s: Site; sections: Section[]; foot: Parameters<typeof Sheet>[0]["foot"]; block: { title: string; date: string; preparedBy: string }; n: number }) {
  const main = s.levels!.roads.reduce<(typeof s.levels & object)["roads"][number] | null>((a, b) => (a === null || b.stations[b.stations.length - 1].at > a.stations[a.stations.length - 1].at ? b : a), null);
  const roadLong = main ? main.stations[main.stations.length - 1].at : 0;
  const longest = Math.max(...sections.map((c) => c.points[c.points.length - 1].at), roadLong);
  const sheet = (["a3", "a2", "a1"] as const).flatMap((size) => ([250, 500] as const).map((scale) => ({ size, scale }))).find(({ size, scale }) => (longest * 1000) / scale <= PAPER[size][0] - MARGINS - 22) ?? { size: "a1" as const, scale: 1000 };
  const wide = PAPER[sheet.size][0] - MARGINS;
  return (
    <Sheet size={sheet.size} foot={foot}>
      <div className="flex flex-1 flex-col justify-evenly border border-ink px-[2mm] py-[4mm]">
        {sections.map((c) => (
          <Slice key={c.name} c={c} scale={sheet.scale} wideMm={wide - 6} />
        ))}
        {main && <RoadSlice road={main} scale={sheet.scale} wideMm={wide - 6} />}
      </div>
      <TitleBlock {...block} n={n} name="Sections" scale={sheet.scale} size={sheet.size} extra={["Heights", "Metres above sea level (Ordnance Datum)"]} />
    </Sheet>
  );
}

/** Lines across at round heights, with the figure at the left. `k` is how much taller than life, and everything is in mm on the paper. */
function Rungs({ low, high, wideMm, y, left }: { low: number; high: number; wideMm: number; y: (z: number) => number; left: number }) {
  const step = [0.5, 1, 2, 5, 10].find((t) => Math.abs(y(0) - y(t)) >= 6) ?? 20;
  const out = [];
  for (let z = Math.ceil(low / step) * step; z <= high; z += step) out.push(z);
  return (
    <>
      {out.map((z) => (
        <g key={z}>
          <path d={`M${left} ${y(z)}H${wideMm}`} stroke={INK} strokeOpacity={0.14} strokeWidth={0.15} />
          <text x={left - 1.5} y={y(z)} fontSize={2.3} textAnchor="end" dominantBaseline="central" fill={INK}>
            {z % 1 === 0 ? z : z.toFixed(1)}
          </text>
        </g>
      ))}
    </>
  );
}

const LEFT = 12;

function Slice({ c, scale, wideMm }: { c: Section; scale: number; wideMm: number }) {
  const mm = 1000 / scale;
  const low = c.low - 1.5;
  const tall = (c.high - low) * mm + 4;
  const x = (at: number) => LEFT + at * mm;
  const y = (z: number) => tall - (z - low) * mm;
  const run = (k: "was" | "now") => c.points.map((p) => `${x(p.at).toFixed(2)} ${y(p[k]).toFixed(2)}`).join("L");
  const end = x(c.points[c.points.length - 1].at);
  return (
    <figure>
      <svg viewBox={`0 0 ${wideMm} ${tall + 1}`} style={{ width: `${wideMm}mm`, height: `${tall + 1}mm` }} role="img" aria-label={`Section ${c.name}`}>
        <Rungs low={low} high={c.high} wideMm={end} y={y} left={LEFT} />
        <path d={`M${run("now")}L${end} ${tall}L${LEFT} ${tall}Z`} fill="#e9e6df" />
        {c.homes.map((h) => {
          const [a, b] = [x(h.from), x(h.to)];
          const eaves = h.floor + h.storeys * STOREY_M;
          // Clipping a corner says nothing about the roof.
          const sliver = h.to - h.from < 3;
          return (
            <g key={h.no}>
              <path d={`M${a} ${y(h.pad)}V${y(eaves)}${sliver ? "" : `L${(a + b) / 2} ${y(eaves + ROOF_M)}`}L${b} ${y(eaves)}V${y(h.pad)}Z`} fill="#fff" stroke={INK} strokeWidth={0.3} strokeLinejoin="round" />
              <path d={`M${a} ${y(h.floor)}H${b}`} stroke={INK} strokeWidth={0.2} />
              {!sliver && (
                <text x={(a + b) / 2} y={y(h.floor + 2.9)} fontSize={2.6} fontWeight={650} textAnchor="middle" fill={INK}>
                  {h.no}
                </text>
              )}
              {b - a > 9 && (
                <text x={(a + b) / 2} y={y(h.floor + 0.7)} fontSize={2.1} textAnchor="middle" fill={INK}>
                  {h.floor.toFixed(2)}
                </text>
              )}
            </g>
          );
        })}
        <path d={`M${run("was")}`} fill="none" stroke={LEVEL_INK} strokeWidth={0.3} strokeDasharray="1.6 1" />
        <path d={`M${run("now")}`} fill="none" stroke={INK} strokeWidth={0.4} strokeLinejoin="round" />
        {c.roads.map((r) => (
          <g key={r.from}>
            <path d={`M${c.points.filter((p) => p.at >= r.from && p.at <= r.to).map((p) => `${x(p.at)} ${y(p.now)}`).join("L")}`} fill="none" stroke={INK} strokeWidth={0.9} />
            <text x={(x(r.from) + x(r.to)) / 2} y={y(c.points.reduce((a, b) => (Math.abs(b.at - (r.from + r.to) / 2) < Math.abs(a.at - (r.from + r.to) / 2) ? b : a)).now) - 1.6} fontSize={2.1} textAnchor="middle" fill={INK}>
              Road
            </text>
          </g>
        ))}
        {c.edges.map((at) => {
          const p = c.points.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a));
          return <path key={at} d={`M${x(at)} ${y(p.was) + 3}V${y(p.was) - 9}`} stroke={RED} strokeWidth={0.5} />;
        })}
      </svg>
      <figcaption className="mt-1 ml-[12mm] text-[8.5pt]">
        <strong className="font-semibold">Section {c.name}.</strong>{" "}
        <span className="text-ink-2">
          {c.name === "A" ? "Down the slope" : "Across the slope"}, same scale both ways. Dashed is the ground now, solid is the ground as built, red is the site boundary. Homes are outlines at a usual height, not a design.
        </span>
      </figcaption>
    </figure>
  );
}

function RoadSlice({ road, scale, wideMm }: { road: NonNullable<Site["levels"]>["roads"][number]; scale: number; wideMm: number }) {
  const mm = 1000 / scale;
  const all = road.stations.flatMap((p) => [p.ground, p.z]);
  const [low, high] = [Math.min(...all) - 0.5, Math.max(...all) + 0.3];
  const tall = (high - low) * mm * TALLER;
  const x = (at: number) => LEFT + at * mm;
  const y = (z: number) => tall - (z - low) * mm * TALLER;
  const run = (k: "ground" | "z") => road.stations.map((p) => `${x(p.at).toFixed(2)} ${y(p[k]).toFixed(2)}`).join("L");
  const long = road.stations[road.stations.length - 1].at;
  const every = [10, 20, 25, 50].find((m) => m * mm >= 16) ?? 100;
  return (
    <figure>
      <svg viewBox={`0 0 ${wideMm} ${tall + 7}`} style={{ width: `${wideMm}mm`, height: `${tall + 7}mm` }} role="img" aria-label="Along the longest road">
        <Rungs low={low} high={high} wideMm={x(long)} y={y} left={LEFT} />
        <path d={`M${run("z")}L${x(long)} ${tall}L${LEFT} ${tall}Z`} fill="#e9e6df" />
        <path d={`M${run("ground")}`} fill="none" stroke={LEVEL_INK} strokeWidth={0.3} strokeDasharray="1.6 1" />
        <path d={`M${run("z")}`} fill="none" stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
        {Array.from({ length: Math.floor(long / every) + 1 }, (_, i) => i * every).map((at) => (
          <g key={at}>
            <path d={`M${x(at)} ${tall}v1.2`} stroke={INK} strokeWidth={0.2} />
            <text x={x(at)} y={tall + 4} fontSize={2.3} textAnchor="middle" fill={INK}>
              {at} m
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 ml-[12mm] text-[8.5pt]">
        <strong className="font-semibold">Along the longest road, from its start.</strong>{" "}
        <span className="text-ink-2">
          Heights are {TALLER} times bigger than life so the slope shows. Steepest is {oneIn(road.steepest)}. Dashed is the ground now.
        </span>
      </figcaption>
    </figure>
  );
}

// ------------------------------------------------------------ the lists

function Homes({ rows, levels }: { rows: PlotRow[]; levels: boolean }) {
  return (
    <table className="w-full text-[8.5pt]">
      <thead className="text-left text-ink-2">
        <tr className="border-b border-ink [&>th]:pb-1 [&>th]:font-normal [&>th:nth-child(n+3)]:text-right">
          <th>Plot</th>
          <th>Home</th>
          <th>Floor area</th>
          <th>Least allowed</th>
          <th>Garden</th>
          <th>Garden length</th>
          <th>Parking</th>
          {levels && <th>Floor level</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-rule [&>td]:py-[0.7mm] [&>td:nth-child(n+3)]:text-right">
            <td className="font-semibold">{r.no}</td>
            <td>{homeName(r.type)}</td>
            <td>{Math.round(r.giaM2)} m²</td>
            <td>{r.leastM2} m²</td>
            <td>{Math.round(r.gardenM2)} m²</td>
            <td>{r.gardenDeepM.toFixed(1)} m</td>
            <td>
              {r.spaces}
              {r.garage && " and a garage"}
            </td>
            {levels && <td>{r.floorM!.toFixed(2)} m</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Standards({ rules }: { rules: Standard[] }) {
  return (
    <table className="w-full text-[8.5pt] leading-snug">
      <thead className="text-left text-ink-2">
        <tr className="border-b border-ink [&>th]:pb-1 [&>th]:font-normal">
          <th className="w-[6mm]" />
          <th className="w-[38mm]">Rule</th>
          <th className="w-[62mm]">What’s asked</th>
          <th>What this does</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.what} className="border-b border-rule align-top [&>td]:py-1.5 [&>td]:pr-3">
            <td>
              <VerdictMark verdict={r.met === null ? "warn" : r.met ? "pass" : "fail"} />
            </td>
            <td className="font-semibold">{r.what}</td>
            <td>
              {r.asked}
              <span className="block text-[7.5pt] text-ink-2">{r.source}</span>
            </td>
            <td>{r.here}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** How many findings fill a sheet, and how many leave room under them for what the maps can't say. */
const FOUND_A_SHEET = 10;
const FOUND_ON_THE_LAST = 7;

function sheetsOf(found: Finding[]): Finding[][] {
  const sheets: Finding[][] = [];
  let rest = found;
  for (; rest.length > FOUND_ON_THE_LAST; rest = rest.slice(FOUND_A_SHEET)) sheets.push(rest.slice(0, FOUND_A_SHEET));
  return [...sheets, rest];
}

function OnTheLand({ s, found, last }: { s: Site; found: Finding[]; last: boolean }) {
  const c = s.landChecks;
  return (
    <>
      {c.status !== "ok" ? (
        <p>The open maps didn’t answer, so nothing here has been checked against them. Don’t take it that the land is clear.</p>
      ) : (
        <>
          {s.found.length === 0 && <p>Nothing on the maps we read.</p>}
          <ul>
            {found.map((f) => (
              <li key={f.id} className="flex gap-2.5 border-b border-rule py-2 text-[9pt] leading-snug">
                <VerdictMark verdict={f.couldStop ? "fail" : f.needs ? "warn" : "pass"} />
                <span>
                  <strong className="font-semibold">{f.title}.</strong> {f.means}
                  {f.needs && (
                    <span className="mt-0.5 block">
                      <span className="font-medium">You’ll need:</span> {f.needs}
                    </span>
                  )}
                  <span className="block text-[7.5pt] text-ink-2">{f.source.name}</span>
                </span>
              </li>
            ))}
          </ul>
          {last && c.failed.length > 0 && <p className="mt-3">These maps didn’t answer, so they still need checking: {c.failed.map((id) => TITLES[id].toLowerCase()).join(", ")}.</p>}
          {last && c.clear.length > 0 && <p className="mt-3 text-[9pt] text-ink-2">Checked and clear: {c.clear.map((id) => TITLES[id].toLowerCase()).join(", ")}.</p>}
          {last && c.copied && <p className="mt-2 text-[9pt] text-ink-2">England’s planning maps are as they stood on {onDay(c.copied)}.</p>}
        </>
      )}
      {last && s.nation && (
        <>
          <H>What no open map can say</H>
          <ul className="grid grid-cols-2 gap-x-8 text-[9pt] leading-snug">
            {notChecked(s.nation).filter((n) => !n.private).map((n) => (
              <li key={n.what} className="border-b border-rule py-1.5">
                <strong className="font-semibold">{n.what}.</strong> <span className="text-ink-2">{n.ask}{n.url && ` ${n.url.replace(/^https:\/\/(www\.)?/, "")}`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Needs({ list }: { list: Need[] }) {
  return (
    <table className="w-full text-[8.5pt] leading-snug">
      <thead className="text-left text-ink-2">
        <tr className="border-b border-ink [&>th]:pb-1 [&>th]:font-normal">
          <th className="w-[46mm]">What</th>
          <th>Why</th>
          <th className="w-[42mm]">Who from</th>
        </tr>
      </thead>
      <tbody>
        {list.map((x) => (
          <tr key={x.what} className="border-b border-rule align-top [&>td]:py-1.5 [&>td]:pr-3">
            <td className="font-semibold">{x.what}</td>
            <td>{x.why}</td>
            <td className="text-ink-2">{x.who}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
