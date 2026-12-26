"use client";

// The report: A4 sheets laid out like a planning drawing, with the plan
// drawn to a true scale. Shown on screen as it prints; "Save as PDF" is the
// browser's own print, so there is nothing to install and nothing leaves
// the user's computer.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { homeName } from "@/copy/homes";
import { getComplianceCopy } from "@/copy/labels";
import { LIGHT_MAP, homeColour } from "@/map/palette";
import { OS_CREDIT } from "@/map/osTiles";
import { extentOf, PlanSvg } from "@/map/PlanSvg";
import { captureGroundTexture } from "@/map/scene3d/captureGroundTexture";
import { Button, IconButton, VerdictMark } from "@/ui/controls";
import { acres, gbpShort, hectares } from "@/ui/format";
import { Mark } from "@/ui/icons";
import { SOURCE_KEY, Statement, useSources } from "@/workspace/CostsPanel";
import { scheduleOf, Swatch } from "@/workspace/DesignPanel";
import type { Site } from "@/workspace/useSite";

/** The plan's frame on page one, mm. */
const PLAN = { width: 186, height: 196 };
const SCALES = [200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 10000];
const MM_TO_PX = 96 / 25.4;
/** How fine the plan's detail goes. Beyond this it is too small to see on A4. */
const PRINT_DPI = 200;

export function Report({ s, title, preparedBy, onClose }: { s: Site; title: string; preparedBy: string; onClose: () => void }) {
  const { boundary, restrictions } = s.site;
  const layout = s.output!.layout;
  const zones = useMemo(() => restrictions.map((z) => ({ polygon: z.polygon, bars: z.bars ?? ("everything" as const) })), [restrictions]);
  const e = extentOf(boundary);
  const scale = SCALES.find((n) => (e.width * 1000) / n <= PLAN.width - 14 && (e.height * 1000) / n <= PLAN.height - 14) ?? SCALES[SCALES.length - 1];
  const frameM = { width: (PLAN.width * scale) / 1000, height: (PLAN.height * scale) / 1000 };
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const [ground, setGround] = useState<{ src: string; sizeM: number } | null>(null);
  useEffect(() => {
    let live = true;
    const spanM = Math.max(frameM.width, frameM.height);
    captureGroundTexture(boundary, false, { spanM, px: 1400 }).then((g) => {
      if (live && g?.canvas) setGround({ src: g.canvas.toDataURL("image/jpeg", 0.9), sizeM: spanM });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundary, scale]);

  // A4 is wider than a phone, so shrink the sheets to fit the screen.
  const holder = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => setZoom(Math.min(1, ((holder.current?.clientWidth ?? 9999) - 16) / (210 * MM_TO_PX)));
    fit();
    window.addEventListener("resize", fit);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // The browser names the PDF after the page.
  const print = () => {
    const was = document.title;
    document.title = `${title.replace(/[^\p{L}\p{N} .,-]/gu, "")} feasibility`;
    window.print();
    document.title = was;
  };

  const m = s.metrics!;
  const pages = s.needs ? 4 : 5;
  const footer = { title, date, pages };
  return createPortal(
    <div data-report role="dialog" aria-modal="true" aria-label={`Report: ${title}`} className="fixed inset-0 z-50 flex flex-col bg-board print:static print:block print:bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b border-rule bg-sheet px-3 py-2 print:hidden">
        <IconButton icon="close" label="Close the report" onClick={onClose} />
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <Button kind="primary" icon="print" onClick={print}>
          Save as PDF
        </Button>
      </div>
      <div ref={holder} className="flex-1 overflow-auto py-4 print:overflow-visible print:py-0">
        <div className="paper mx-auto w-[210mm] text-[10pt] leading-[1.42] text-ink print:[zoom:1]!" style={{ zoom }}>
          <Sheet n={1} {...footer}>
            <h1 className="wide text-[25pt] leading-[1.1] font-bold">{title}</h1>
            <p className="mt-1 text-ink-2">Housing feasibility report, {date}</p>
            <div className="relative mt-5 overflow-hidden border border-ink" style={{ width: `${PLAN.width}mm`, height: `${PLAN.height}mm` }}>
              <PlanSvg boundary={boundary} layout={layout} zones={zones} mPerPx={(scale * 25.4) / 1000 / PRINT_DPI} lineM={(0.6 * scale) / 1000} frameM={frameM} ground={ground} className="size-full" label={`Plan of ${s.homes} homes`} />
              <NorthAndScale scale={scale} />
            </div>
            <div className="grid grid-cols-4 border-x border-b border-ink">
              <Cell label="Homes">{s.homes}</Cell>
              <Cell label="Site">{hectares(s.areaM2)} ha</Cell>
              <Cell label="Homes per hectare">{Math.round(s.homes / s.areaHa)}</Cell>
              <Cell label="Left for the land">{s.needs ? "Not worked out" : gbpShort(m.residualLandValue)}</Cell>
            </div>
            <div className="grid grid-cols-4 border-x border-b border-ink">
              <Cell small label="Drawing">Feasibility layout</Cell>
              <Cell small label="Scale">1:{scale.toLocaleString("en-GB")} at A4</Cell>
              <Cell small label="Grid reference">
                {Math.round(e.centre[0])}, {Math.round(e.centre[1])}
              </Cell>
              <Cell small label="Prepared by">{preparedBy || "Not given"}</Cell>
            </div>
            <p className="mt-3 text-[8pt] text-ink-2">
              A first look at what the land could hold, drawn by computer. It isn’t a survey, a design to build from or a planning view. Trees, planting, cars, sheds and roof shapes are only there to show how it could look.
              {ground && ` ${OS_CREDIT}.`}
            </p>
          </Sheet>

          <Sheet n={2} {...footer}>
            <H>The homes</H>
            <Homes s={s} />
            {s.approvedRange && !s.elsewhere && (
              <p className="mt-3">
                Approved schemes nearby run at {s.approvedRange.low} to {s.approvedRange.high} homes per hectare, which would be {s.approvedRange.homesLow} to {s.approvedRange.homesHigh} homes here. This layout shows {s.homes}.
              </p>
            )}
            <H>The land</H>
            <Land s={s} />
          </Sheet>

          <Sheet n={3} {...footer}>
            <H>Rules checked</H>
            <ul className="grid grid-cols-2 gap-x-8">
              {s.checks.map((c) => {
                const { title, detail } = getComplianceCopy(c);
                return (
                  <li key={c.id} className="flex gap-2 border-b border-rule py-1.5 text-[8.5pt] leading-snug">
                    <VerdictMark verdict={c.status} />
                    <span>
                      <span className="font-semibold">{title}.</span> <span className="text-ink-2">{detail}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <H>What this doesn’t tell you</H>
            <ul className="list-disc space-y-1 pl-4">
              <li>Whether planning permission would be given. That is the council’s decision.</li>
              <li>What the land is worth on the market. This is an estimate from general figures, not a valuation.</li>
              <li>What’s in the ground. Trees, sewers, soil, ecology and levels all need surveys, and can cut the number of homes.</li>
              <li>The real cash flow. Finance is one year’s interest on the costs. Land tax isn’t included.</li>
              {s.homes < 10 && <li>Any payment towards affordable homes elsewhere, which small sites are usually asked for.</li>}
              {s.elsewhere && <li>{s.place!.council}’s own rules, building costs and charges on new homes. Unless changed, the figures here are Pembrokeshire’s.</li>}
            </ul>
          </Sheet>

          {!s.needs && (
            <Sheet n={4} {...footer}>
              <H>The money</H>
              {m.viable !== null && m.landValueNeeded !== null && !s.elsewhere && (
                <p className="mb-4 flex gap-2">
                  <VerdictMark verdict={m.viable ? "pass" : "fail"} />
                  <span>
                    <strong className="font-semibold">{m.viable ? "Passes" : "Doesn’t pass"} the council’s viability test.</strong> It leaves {gbpShort(m.residualLandValue)} for the land after a {m.assumptions.profitPercent}% profit. The council’s evidence
                    is that an owner here needs about {gbpShort(m.landValueNeeded)} to sell.
                  </span>
                </p>
              )}
              <Statement s={s} />
            </Sheet>
          )}

          <Sheet n={pages} {...footer}>
            <H>Where the figures come from</H>
            <SourceTable s={s} />
          </Sheet>
        </div>
      </div>
    </div>,
    document.body
  );
}

function Sheet({ n, title, date, pages, children }: { n: number; title: string; date: string; pages: number; children: ReactNode }) {
  return (
    <section className="relative mb-4 flex min-h-[297mm] break-after-page flex-col bg-sheet px-[12mm] pt-[12mm] pb-[20mm] shadow-lift last:mb-0 last:break-after-auto print:mb-0 print:shadow-none">
      {children}
      <footer className="absolute inset-x-[12mm] bottom-[8mm] flex items-center gap-2 border-t border-rule pt-2 text-[8pt] text-ink-2">
        <Mark className="size-3.5" />
        <span className="flex-1">
          {title}, {date}
        </span>
        <span className="num">
          {n} of {pages}
        </span>
      </footer>
    </section>
  );
}

const H = ({ children }: { children: ReactNode }) => <h2 className="wide mt-7 mb-2.5 text-[14pt] font-bold first:mt-0">{children}</h2>;

function Cell({ label, small, children }: { label: string; small?: boolean; children: ReactNode }) {
  return (
    <div className="border-l border-ink px-2.5 py-2 first:border-l-0">
      <p className="text-[7.5pt] text-ink-2">{label}</p>
      <p className={`${small ? "text-[9pt] font-medium" : "wide text-[15pt] leading-tight font-bold"}`}>{children}</p>
    </div>
  );
}

function NorthAndScale({ scale }: { scale: number }) {
  // A bar of a round length, close to 40mm.
  const barM = [5, 10, 20, 25, 50, 100, 200, 250, 500].reduce((best, m) => (Math.abs((m * 1000) / scale - 40) < Math.abs((best * 1000) / scale - 40) ? m : best));
  return (
    <div className="absolute bottom-0 left-0 flex items-end gap-3 border-t border-r border-ink bg-sheet px-2.5 py-2 text-[7.5pt]">
      <svg viewBox="0 0 14 22" className="h-6 w-4" aria-hidden>
        <path d="M7 1 12 21 7 17.5 2 21Z" fill="none" stroke="currentColor" strokeLinejoin="round" />
        <path d="M7 1 7 17.5 2 21Z" fill="currentColor" />
      </svg>
      <div>
        <div className="mb-0.5 flex justify-between">
          <span>0</span>
          <span>{barM} m</span>
        </div>
        <div className="flex h-1.5 border border-ink" style={{ width: `${(barM * 1000) / scale}mm` }}>
          <span className="w-1/2 bg-ink" />
        </div>
      </div>
    </div>
  );
}

function Homes({ s }: { s: Site }) {
  const rows = scheduleOf(s);
  return (
    <table className="num w-full">
      <thead className="text-left text-ink-2">
        <tr className="border-b border-ink [&>th]:pb-1 [&>th]:font-normal">
          <th>Type</th>
          <th className="text-right">Homes</th>
          <th className="text-right">Share</th>
          <th className="text-right">Size</th>
          <th className="text-right">All</th>
          {s.needs !== "price" && <th className="text-right">Sells for</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.type} className="border-b border-rule [&>td]:py-1">
            <td>
              <span className="flex items-center gap-2">
                <Swatch colour={homeColour(LIGHT_MAP, r.type)} />
                {homeName(r.type)}
                {r.garages > 0 && <span className="text-ink-2">({r.garages} with a garage)</span>}
              </span>
            </td>
            <td className="text-right">{r.count}</td>
            <td className="text-right">{Math.round((r.count / s.homes) * 100)}%</td>
            <td className="text-right">{Math.round(r.size)} m²</td>
            <td className="text-right">{Math.round(r.size * r.count).toLocaleString("en-GB")} m²</td>
            {s.needs !== "price" && <td className="text-right">{gbpShort(s.metrics!.priceEach[r.type] ?? 0)}</td>}
          </tr>
        ))}
        <tr className="border-t border-ink font-semibold [&>td]:pt-1.5">
          <td>Total</td>
          <td className="text-right">{s.homes}</td>
          <td />
          <td />
          <td className="text-right">{Math.round(s.metrics!.totalGiaM2).toLocaleString("en-GB")} m²</td>
          {s.needs !== "price" && <td />}
        </tr>
      </tbody>
    </table>
  );
}

function Land({ s }: { s: Site }) {
  const l = s.siteLayers;
  const facts: [string, string][] = [
    ["Size", `${hectares(s.areaM2)} ha (${acres(s.areaM2)} acres)`],
    ...(s.place ? [["Council", s.place.council] as [string, string]] : []),
    ...(s.openPercent !== null ? [["Left open", `${Math.round(s.openPercent)}% of the site`] as [string, string]] : []),
    ...(l.status === "ok"
      ? ([
          ["Fall across the site", `${Math.round(l.elevation.maxM - l.elevation.minM)} m`],
          ["Steeper than 1 in 15", `${Math.round(l.slope.steeperThan1in15Pct)}% of the site`],
          ["In a flood zone", l.flood.anyPct < 0.5 ? "None mapped" : `${Math.round(l.flood.anyPct)}% of the site`],
        ] as [string, string][])
      : [["Slope and flooding", "Not checked"] as [string, string]]),
    ["Kept clear by hand", s.site.restrictions.length === 0 ? "Nothing marked" : `${s.site.restrictions.length} marked`],
  ];
  return (
    <dl className="num grid grid-cols-2 gap-x-8">
      {facts.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-rule py-1">
          <dt className="text-ink-2">{k}</dt>
          <dd className="font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function SourceTable({ s }: { s: Site }) {
  return (
    <>
      <p className="mb-2 text-[8.5pt] text-ink-2">
        {SOURCE_KEY} A figure you changed yourself is shown on the money page as you set it.
      </p>
      <table className="num w-full text-[7.5pt] leading-snug">
        <tbody>
          {useSources(s).map((e) => (
            <tr key={e.id} className="border-b border-rule align-top [&>td]:py-1">
              <td className="w-[46mm] pr-2 font-medium">{e.label}</td>
              <td className="w-[36mm] pr-2">{e.valueDisplay}</td>
              <td className="text-ink-2">{shortSource(e.source)}{e.updated && `. ${e.updated}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** The citation without the quote or our working notes: enough to look it up. */
function shortSource(source: string) {
  const first = source.split(/\. (?=[A-Z£])| NOTE:|: '/)[0];
  return first.length > 150 ? `${first.slice(0, 147).trimEnd()}…` : first;
}
