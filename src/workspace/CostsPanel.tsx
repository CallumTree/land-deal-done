"use client";

import { useMemo } from "react";
import { resolveJurisdiction } from "@/rules/jurisdictions";
import { appraisalProvenance, planningProvenance, type ProvenanceEntry } from "@/rules/jurisdictions/provenance";
import { areaSalesPerSqm } from "@/rules/jurisdictions/priceAreas";
import { schemeSizeBandForUnits, type MarketBand } from "@/rules/jurisdictions/types";
import { SALES_TO } from "@/rules/salePrices";
import type { SoldPrices } from "@/rules/soldPrices";
import { COUNCIL_PACK } from "@/lib/siteEngineInputs";
import { Block, Note, NumberField, VerdictMark } from "@/ui/controls";
import { gbp, gbpShort, plural } from "@/ui/format";
import { Icon } from "@/ui/icons";
import { SiteFigure } from "./SiteFigure";
import type { Site } from "./useSite";

export function CostsPanel({ s }: { s: Site }) {
  if (!s.metrics || !s.moneyDefaults) return <Block><p className="working text-ink-2">Costs appear once homes are placed</p></Block>;
  if (s.homes === 0) return <Block><Note kind="warn">{s.noHomesReason}</Note></Block>;
  return (
    <>
      {s.needs === null && (
        <Block>
          <LandValue s={s} />
        </Block>
      )}
      {s.needs === "price" && (
        <Block title={`What do new homes sell for in ${s.place!.council}?`}>
          <p className="text-ink-2">We don’t hold prices there yet. Put in a sales price and the share of affordable homes below, and the land value follows.</p>
        </Block>
      )}
      {s.needs === "affordable" && (
        <Block title={`How many must be affordable in ${s.place!.council}?`}>
          <p className="mb-2 text-ink-2">The council’s local plan says. It moves the land value a long way, so that waits until you put it in. If the plan asks for none, put 0.</p>
          <Affordable s={s} />
        </Block>
      )}
      {s.local.sold && (
        <Block title={`What new homes sell for in ${s.place!.council}`}>
          <Sold s={s} sold={s.local.sold} />
        </Block>
      )}
      <Block title="Your numbers">
        <Numbers s={s} />
      </Block>
      {s.needs === null && (
        <Block title="From sales to land">
          <Statement s={s} />
        </Block>
      )}
      <Block title="Worth knowing">
        <ul className="list-disc space-y-1.5 pl-4 text-ink-2 marker:text-edge">
          <li>This is an estimate, not a valuation. Nobody should lend or buy on it alone.</li>
          {s.elsewhere && <li>Building costs here are Pembrokeshire’s, so put in your own. London and the south east cost a good deal more.</li>}
          {s.elsewhere && <li>Charges some councils put on new homes, such as the Community Infrastructure Levy, aren’t in here.</li>}
          {s.local.sold ? <li>Sale prices are the middle of what sold across the whole council. A sought-after street will beat them, a poor one won’t reach them.</li> : <li>All houses sell at one price per m². Bungalows sell for 20% more.</li>}
          <li>Finance is one year’s interest on the costs, not a month-by-month cash flow.</li>
          {s.homes < 10 && <li>Small sites usually pay towards affordable homes elsewhere. That payment isn’t in here.</li>}
          {s.metrics.affordableValueOverstated && <li>Affordable homes are valued off market prices, which is probably too high.</li>}
          <li>Land tax isn’t included.</li>
        </ul>
      </Block>
      <Block>
        <Sources s={s} />
      </Block>
    </>
  );
}

function LandValue({ s }: { s: Site }) {
  const m = s.metrics!;
  return (
    <>
      <p className="text-ink-2">What the land could be worth</p>
      <p className="wide mt-1 text-4xl leading-none font-bold"><SiteFigure s={s} value={m.residualLandValue} format={gbpShort} /></p>
      <p className="mt-2 text-ink-2">
        {gbpShort(m.residualLandValue / s.homes)} a home, {gbpShort(m.residualLandValue / (s.areaM2 / 4046.856))} an acre
      </p>
      {m.viable !== null && m.landValueNeeded !== null && !s.elsewhere && (
        <div className="mt-4 flex gap-2.5 border-t border-rule pt-3">
          <span className="mt-0.5">
            <VerdictMark verdict={m.viable ? "pass" : "fail"} />
          </span>
          <p>
            <strong className="font-semibold">{m.viable ? "Passes the council’s viability test." : "Doesn’t pass the council’s viability test."}</strong>{" "}
            <span className="text-ink-2">
              You’d make {m.assumptions.profitPercent}%, and the council reckons the owner needs about {gbpShort(m.landValueNeeded)} to sell.
              {m.viable ? "" : ` This leaves ${gbpShort(m.residualLandValue)}.`}
            </span>
          </p>
        </div>
      )}
    </>
  );
}

const AREAS: Record<MarketBand, string> = { 1: "Lowest", 2: "Lower middle", 3: "Upper middle", 4: "Highest" };
const BANDS = ([1, 2, 3, 4] as const).map((band) => ({ band, label: `${AREAS[band]}, £${areaSalesPerSqm(resolveJurisdiction(COUNCIL_PACK).localAppraisal!.byMarketBand[band]).toLocaleString("en-GB")}` }));

const KINDS = [
  { form: "detached", label: "Detached" },
  { form: "semi", label: "Semi-detached" },
  { form: "terrace", label: "Terraced" },
] as const;

/** What the Office for National Statistics says new homes there sold for. */
function Sold({ s, sold }: { s: Site; sold: SoldPrices }) {
  const thin = KINDS.filter((k) => sold.regional.includes(k.form)).map((k) => k.label.toLowerCase());
  return (
    <>
      <dl className="divide-y divide-rule">
        {KINDS.map(({ form, label }) => (
          <div key={form} className="flex justify-between gap-4 py-2">
            <dt>{label}</dt>
            <dd className="font-medium">{gbp(sold.price[form])}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-rule pt-2 text-ink-2">
        The middle price, up to {SALES_TO}. {thin.length > 0 && `Too few new ${listed(thin)} homes sold in ${s.place!.council} to say, so ${thin.length === 1 ? "that is" : "those are"} for the ${sold.region} as a whole.`}
      </p>
    </>
  );
}

const listed = (words: string[]) => (words.length < 2 ? words.join() : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`);

function Affordable({ s }: { s: Site }) {
  return <NumberField label="Affordable homes" note="Share of the scheme" suffix="%" value={s.site.money.affordablePercent} fallback={s.elsewhere ? null : s.moneyDefaults!.affordablePercent} min={0} max={100} onCommit={(affordablePercent) => s.setMoney({ affordablePercent })} />;
}

function Numbers({ s }: { s: Site }) {
  const { money } = s.site;
  const d = s.moneyDefaults!;
  return (
    <div className="divide-y divide-rule">
      {!s.elsewhere && (
        <div className="flex items-center justify-between gap-3 py-2">
          <label htmlFor="band">
            <span className="block font-medium">Price area</span>
            <span className="block text-ink-2">{money.band === null && s.place?.parish ? `The council’s, for ${s.place.parish}` : "The council’s four"}</span>
          </label>
          <select id="band" value={money.band ?? s.local.band} onChange={(e) => s.setMoney({ band: Number(e.target.value) === s.local.band ? null : (Number(e.target.value) as MarketBand) })} className="h-9 w-48 shrink-0 rounded-md border border-edge bg-sheet px-2 font-medium pointer-coarse:h-11">
            {BANDS.map((b) => (
              <option key={b.band} value={b.band}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <NumberField label="Homes sell for" note={s.local.sold ? "Average per m² of floor" : "Per m² of floor"} prefix="£" suffix="/m²" value={money.salesPerSqm} fallback={s.needs === "price" ? null : d.salesPerSqm} min={500} max={20000} onCommit={(salesPerSqm) => s.setMoney({ salesPerSqm })} />
      <NumberField label="Building costs" note="The homes alone" prefix="£" suffix="/m²" value={money.buildPerSqm} fallback={d.buildPerSqm} min={300} max={10000} onCommit={(buildPerSqm) => s.setMoney({ buildPerSqm })} />
      <NumberField label="New roads" note="Per metre, pavements included" prefix="£" suffix="/m" value={money.roadPerM} fallback={d.roadPerM} min={0} max={20000} onCommit={(roadPerM) => s.setMoney({ roadPerM })} />
      {s.needs !== "affordable" && <Affordable s={s} />}
      {s.levels && (
        <>
          <NumberField label="Retaining walls" note="Per m² of wall you’d see" prefix="£" suffix="/m²" value={money.wallPerSqm} fallback={d.wallPerSqm} min={0} max={5000} onCommit={(wallPerSqm) => s.setMoney({ wallPerSqm })} />
          <NumberField label="Moving earth" note="Dug and placed on the site" prefix="£" suffix="/m³" value={money.earthPerM3} fallback={d.earthPerM3} min={0} max={500} onCommit={(earthPerM3) => s.setMoney({ earthPerM3 })} />
          <NumberField label="Earth in or out" note="Taken away, or brought in" prefix="£" suffix="/m³" value={money.awayPerM3} fallback={d.awayPerM3} min={0} max={500} onCommit={(awayPerM3) => s.setMoney({ awayPerM3 })} />
        </>
      )}
      <NumberField label="Anything else" note="Per home: credits, a pump, a survey" prefix="£" value={money.extraPerHome} fallback={0} min={0} max={200000} onCommit={(extraPerHome) => s.setMoney({ extraPerHome })} />
      <NumberField label="Your profit" note="Share of sales" suffix="%" value={money.profitPercent} fallback={d.profitPercent} min={0} max={60} onCommit={(profitPercent) => s.setMoney({ profitPercent })} />
    </div>
  );
}

export function Statement({ s }: { s: Site }) {
  const m = s.metrics!;
  const width = (n: number) => `${Math.max(0, Math.min(100, (n / m.gdv) * 100))}%`;
  const market = m.totalUnits - m.affordableUnits;
  return (
    <table className="w-full">
      <tbody>
        <Row label="Sales" note={plural(market, "home for sale", "homes for sale")} amount={m.gdv - m.affordableValue} />
        {m.affordableUnits > 0 && <Row label="Affordable homes" note={plural(m.affordableUnits, "home", "homes")} amount={m.affordableValue} />}
        <tr className="border-y border-edge font-semibold [&>td]:py-2">
          <td>Money in</td>
          <td className="text-right">{gbp(m.gdv)}</td>
        </tr>
        {m.costLines.map((l) => (
          <Row key={l.id} label={l.label} note={l.basis} amount={-l.amount} bar={width(l.amount)} />
        ))}
        <tr className="border-t-2 border-ink font-semibold [&>td]:py-2">
          <td>Left for the land</td>
          <td className="text-right">{gbp(m.residualLandValue)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Row({ label, note, amount, bar }: { label: string; note: string; amount: number; bar?: string }) {
  return (
    <tr className="border-b border-rule align-top last:border-0 [&>td]:py-2">
      <td className="pr-3">
        <span className="block font-medium">{label}</span>
        <span className="block text-ink-2">{note}</span>
        {bar && (
          <span className="mt-1 block h-1 w-full max-w-44 rounded-full bg-well" aria-hidden>
            <span className="block h-full rounded-full bg-edge" style={{ width: bar }} />
          </span>
        )}
      </td>
      <td className="text-right font-medium">{gbp(amount)}</td>
    </tr>
  );
}

/** Figures we hold but don’t use, and notes too long for a table. */
const SKIP = /^(density-emerging|ndss-status|plan-status|lifetime-homes)/;

export const SOURCE_KEY = "FVR is the Financial Viability Report for Pembrokeshire’s draft local plan (Burrows-Hutchinson, July 2024). LDP2 is that draft plan. ONS is the Office for National Statistics.";

export function useSources(s: Site): ProvenanceEntry[] {
  const homes = s.homes;
  const { sold } = s.local;
  const band = s.site.money.band ?? s.local.band;
  return useMemo(() => {
    const j = resolveJurisdiction(COUNCIL_PACK);
    return [...appraisalProvenance(j, schemeSizeBandForUnits(homes), band, sold), ...planningProvenance(j).filter((e) => !SKIP.test(e.id))];
  }, [homes, band, sold]);
}

function Sources({ s }: { s: Site }) {
  const entries = useSources(s);
  return (
    <details className="group">
      <summary className="flex min-h-9 list-none items-center gap-2.5 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex-1">Where every figure comes from</span>
        <Icon name="chevron" className="text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <p className="border-t border-rule py-2 text-ink-2">{SOURCE_KEY}</p>
      <dl className="divide-y divide-rule border-t border-rule">
        {entries.map((e) => (
          <div key={e.id} className="py-2">
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{e.label}</dt>
              <dd className="shrink-0 text-right">{e.valueDisplay}</dd>
            </div>
            <dd className="text-xs text-ink-2">
              {e.classification !== "sourced" && <strong className="font-semibold text-warn">{e.classification === "approximated" ? "Approximate. " : "Our assumption. "}</strong>}
              {e.source}
              {e.updated && `. ${e.updated}`}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
