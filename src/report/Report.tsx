"use client";

// The report: A4 sheets for a partner, an agent or a lender, with the money
// in it. The planning pack (PlanningPack.tsx) is the one for a council, and
// has none.

import { homeName } from "@/copy/homes";
import { homesSaid } from "@/lib/find/land";
import { getComplianceCopy } from "@/copy/labels";
import { LIGHT_MAP, homeColour } from "@/map/palette";
import { OS_CREDIT } from "@/map/baseMap/layers";
import { extentOf, PlanSvg } from "@/map/PlanSvg";
import { useBaseMap } from "@/map/useBaseMap";
import { VerdictMark } from "@/ui/controls";
import { acres, gbp, gbpShort, hectares, plural } from "@/ui/format";
import { workedOut } from "@/workspace/costs";
import { sourceKey, useSources } from "@/workspace/sources";
import { oneIn } from "@/lib/ground/slope";
import { TITLES } from "@/lib/siteChecks/what";
import { viabilityOf } from "@/lib/viability";
import { scheduleOf, Swatch } from "@/workspace/DesignPanel";
import type { Site } from "@/workspace/useSite";
import { Cell, H, NorthAndScale, PaperView, Sheet } from "./paper";

/** The plan's frame on page one, mm. */
const PLAN = { width: 186, height: 196 };
const SCALES = [200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 10000];
/** How fine the plan's detail goes. Beyond this it is too small to see on A4. */
const PRINT_DPI = 200;

export function Report({ s, title, preparedBy, onClose }: { s: Site; title: string; preparedBy: string; onClose: () => void }) {
  const { boundary } = s.site;
  const layout = s.output!.layout;
  const zones = s.mapZones;
  const e = extentOf(boundary);
  const scale = SCALES.find((n) => (e.width * 1000) / n <= PLAN.width - 14 && (e.height * 1000) / n <= PLAN.height - 14) ?? SCALES[SCALES.length - 1];
  const frameM = { width: (PLAN.width * scale) / 1000, height: (PLAN.height * scale) / 1000 };
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const ground = useBaseMap(boundary, Math.max(frameM.width, frameM.height), 1400, 2);

  const m = s.metrics!;
  const pages = s.needs ? 4 : 6;
  const foot = (n: number) => ({ title, date, pages, n });
  const viability = viabilityOf(m);
  // As many as the page holds. Anything that could stop it comes first.
  const worst = s.found.slice(0, 7);

  return (
    <PaperView title={`Report: ${title}`} saveAs={`${title} feasibility`} onClose={onClose}>
      <Sheet foot={foot(1)}>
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
          <Cell label="Land value">{s.needs ? "Not worked out" : gbpShort(m.residualLandValue)}</Cell>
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

      <Sheet foot={foot(2)}>
        <H>The homes</H>
        <Homes s={s} />
        {s.setAside?.homes && (
          <p className="mt-3">
            The council has set this land aside for about {homesSaid(s.setAside.homes)} in the {s.setAside.plan.plan}, {s.setAside.plan.draft ? "still a draft" : s.setAside.plan.year}. This layout shows {s.homes}.
          </p>
        )}
        {!s.setAside?.homes && s.usualRange && s.usualRange.low < s.usualRange.high && (
          <p className="mt-3">
            {s.elsewhere ? `New homes in ${s.councilName} usually go in at` : "Approved schemes nearby run at"} {s.usualRange.low} to {s.usualRange.high} homes per hectare, which would be {s.usualRange.homesLow} to {s.usualRange.homesHigh} homes here. This layout shows {s.homes}.
          </p>
        )}
        <H>The land</H>
        <Land s={s} />
        <H>What could hold it up</H>
        {s.landChecks.status !== "ok" ? (
          <p>The open maps didn’t answer, so this land hasn’t been checked against them. Don’t take it that it’s clear.</p>
        ) : (
          <>
            {s.found.length === 0 && <p>Nothing on the open maps we read. Sewers, wildlife and the ground itself still need checking.</p>}
            <ul>
              {worst.map((f) => (
                <li key={f.id} className="flex gap-2 border-b border-rule py-1.5 text-[8.5pt] leading-snug">
                  <VerdictMark verdict={f.couldStop ? "fail" : f.needs ? "warn" : "pass"} />
                  <span>
                    <strong className="font-semibold">{f.title}.</strong> {f.needs ?? f.means} {f.cost && <span className="text-ink-2">{f.cost}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {s.found.length > worst.length && <p className="mt-2">And {s.found.length - worst.length} more, all in the planning pack.</p>}
            {s.landChecks.failed.length > 0 && <p className="mt-2">Some maps didn’t answer: {s.landChecks.failed.map((id) => TITLES[id].toLowerCase()).join(", ")}.</p>}
          </>
        )}
      </Sheet>

      <Sheet foot={foot(3)}>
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
        {s.needs && <Limits s={s} />}
      </Sheet>

      {!s.needs && (
        <Sheet foot={foot(4)}>
          <H>The money</H>
          {viability && (
            <p className="mb-4 flex gap-2">
              <VerdictMark verdict={viability.verdict} />
              <span>
                <strong className="font-semibold">{viability.says}</strong> {viability.why}
              </span>
            </p>
          )}
          {s.range && <Range s={s} />}
          <Limits s={s} />
        </Sheet>
      )}
      {!s.needs && (
        <Sheet foot={foot(5)}>
          <H>From sales to land</H>
          <div className="text-[9.5pt] leading-snug [&_td]:py-[1.3mm]!">
            <Statement s={s} />
          </div>
        </Sheet>
      )}

      <Sheet foot={foot(pages)}>
        <H>Where the figures come from</H>
        <SourceTable s={s} />
      </Sheet>
    </PaperView>
  );
}

function Limits({ s }: { s: Site }) {
  return (
    <>
      <H>What this doesn’t tell you</H>
      <ul className="list-disc space-y-1 pl-4">
        <li>Whether planning permission would be given. That is the council’s decision.</li>
        <li>What the land is worth on the market. This is an estimate from general figures, not a valuation.</li>
        <li>What’s in the ground. Trees, sewers, soil and ecology all need surveys, and can cut the number of homes.</li>
        <li>The real cash flow. Finance is one year’s interest on the costs. Land tax isn’t included.</li>
        {s.homes < 10 && s.nation === "W" && <li>Any payment towards affordable homes elsewhere, which small sites are usually asked for.</li>}
        {s.elsewhere && <li>{s.councilName}’s own rules on parking, gardens and roads. The layout follows the usual ones.</li>}
        {s.levyMissing && <li>The Community Infrastructure Levy, which many councils charge on new homes.</li>}
      </ul>
    </>
  );
}

/** What the land could be worth at the ends of what's likely, and why it's that wide. */
function Range({ s }: { s: Site }) {
  const { low, high, movers } = s.range!;
  const mid = s.metrics!.residualLandValue;
  return (
    <div className="border-y border-ink py-3">
      <p className="wide text-[13pt] font-bold">{high <= 0 ? "Not likely to be worth anything as drawn" : low <= 0 ? `Anything from nothing to ${gbpShort(high)}` : `Likely to be between ${gbpShort(low)} and ${gbpShort(high)}`}</p>
      <p className="mt-1 mb-2 text-ink-2">The middle estimate is {gbpShort(mid)}. Land is what’s left after everything else, so a small miss elsewhere is a big one here. This is what each figure could do to it by itself:</p>
      <table className="w-full text-[9pt]">
        <tbody>
          {movers.map((v) => (
            <tr key={v.what} className="border-t border-rule align-top [&>td]:py-1.5 [&>td]:pr-3">
              <td className="w-[34mm] font-medium">{v.what}</td>
              <td className="w-[42mm]">
                {gbpShort(v.low - mid)} to +{gbpShort(v.high - mid)}
              </td>
              <td className="text-ink-2">{v.why}.</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Statement({ s }: { s: Site }) {
  const m = s.metrics!;
  const market = m.totalUnits - m.affordableUnits;
  return (
    <table className="w-full">
      <tbody>
        <Row label="Sales" note={plural(market, "home for sale", "homes for sale")} amount={m.gdv - m.affordableValue} />
        {m.affordableUnits > 0 && <Row label="Affordable homes" note={plural(m.affordableUnits, "home")} amount={m.affordableValue} />}
        <tr className="border-y border-edge font-semibold [&>td]:py-2">
          <td colSpan={2}>Money in</td>
          <td className="text-right">{gbp(m.gdv)}</td>
        </tr>
        {m.costLines
          .filter((l) => l.amount !== 0)
          .map((l) => (
            <Row key={l.id} label={l.id === "extra" ? s.extras : l.label} note={workedOut(l)} amount={-l.amount} />
          ))}
        <tr className="border-t-2 border-ink font-semibold [&>td]:py-2">
          <td colSpan={2}>Land value</td>
          <td className="text-right">{gbp(m.residualLandValue)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Row({ label, note, amount }: { label: string; note: string; amount: number }) {
  return (
    <tr className="border-b border-rule align-top last:border-0 [&>td]:py-2">
      <td className="pr-3 font-medium">{label}</td>
      <td className="pr-3 text-ink-2">{note}</td>
      <td className="text-right font-medium">{gbp(amount)}</td>
    </tr>
  );
}

function Homes({ s }: { s: Site }) {
  const rows = scheduleOf(s);
  return (
    <table className="w-full">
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
    ...(s.slope ? [["Fall across the site", `${(s.slope.high.z - s.slope.low.z).toFixed(1)} m`] as [string, string], ["Typical slope", oneIn(s.slope.typical)] as [string, string]] : [["Ground heights", "Not measured"] as [string, string]]),
    ["In a flood zone", l.status !== "ok" ? "Not checked" : l.flood.anyPct < 0.5 ? "None mapped" : `${Math.round(l.flood.anyPct)}% of the site`],
    ["Kept clear by hand", s.site.restrictions.length + s.site.pipes.length === 0 ? "Nothing marked" : `${s.site.restrictions.length + s.site.pipes.length} marked`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-8">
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
        {sourceKey(s)} A figure you changed yourself is shown on the money page as you set it.
      </p>
      <table className="w-full text-[7.5pt] leading-snug">
        <tbody>
          {useSources(s).map((e) => (
            <tr key={e.id} className="border-b border-rule align-top [&>td]:py-[0.6mm]">
              <td className="w-[46mm] pr-2 font-medium">{e.label}</td>
              <td className="w-[36mm] pr-2">{e.valueDisplay}</td>
              <td className="text-ink-2">{e.classification === "unsourced" ? "Our assumption" : shortSource(e.source)}{e.updated && `. ${e.updated}`}</td>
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
