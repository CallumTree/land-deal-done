"use client";

// Every line of the money, each with its quantity and its rate, and every
// rate open to change. The Costs tab is the same sums in a few titles.

import { useEffect, useRef, type ReactNode } from "react";
import type { CostLine } from "@/engine/types";
import { viabilityOf } from "@/lib/viability";
import type { MarketBand } from "@/rules/jurisdictions/types";
import type { SoldPrices } from "@/rules/soldPrices";
import { BackToOurs, IconButton, Line, Note, NumberInput, VerdictMark } from "@/ui/controls";
import { gbp, gbpShort, plural } from "@/ui/format";
import { Icon } from "@/ui/icons";
import { costGroups, quantityOf, RATES, signed, type RateKey } from "./costs";
import { LikelyRange } from "./LikelyRange";
import { SiteFigure } from "./SiteFigure";
import { SOURCE_KEY, useSources } from "./sources";
import type { Site } from "./useSite";

export function Appraisal({ s, onClose }: { s: Site; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog ref={ref} aria-label="Full appraisal" onClose={(e) => !e.currentTarget.open && onClose()} className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain bg-sheet p-0 text-ink">
      <header className="sticky top-0 z-10 flex h-16 items-center gap-2 border-b border-rule bg-sheet pr-5 pl-2 md:pr-8 md:pl-4">
        <IconButton icon="close" label="Close" onClick={() => ref.current?.close()} />
        <div className="min-w-0 flex-1">
          <h2 className="wide truncate text-base leading-tight font-bold md:text-lg">Full appraisal</h2>
          <p className="truncate text-ink-2">{s.name.trim() || s.defaultName}</p>
        </div>
        <dl className="text-right">
          <dt className="text-xs text-ink-2">Land value</dt>
          <dd className="wide text-xl leading-tight font-bold">
            <SiteFigure s={s} value={s.metrics!.residualLandValue} format={gbpShort} />
          </dd>
        </dl>
      </header>
      <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-10 px-5 py-6 md:px-8 md:py-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          {s.elsewhere && (
            <div className="mb-4">
              <Note kind="warn">Cost rates are Pembrokeshire’s</Note>
            </div>
          )}
          <Table s={s} />
        </div>
        <div className="space-y-8">
          <Beside s={s} />
        </div>
        <div className="border-t border-rule pt-4 lg:col-span-2">
          <Sources s={s} />
          <p className="mt-4 text-ink-2">An estimate, not a valuation.</p>
        </div>
      </div>
    </dialog>
  );
}

// --- The table ---

function Table({ s }: { s: Site }) {
  const m = s.metrics!;
  const market = m.totalUnits - m.affordableUnits;
  const marketM2 = Math.round((m.totalGiaM2 * market) / m.totalUnits).toLocaleString("en-GB");
  return (
    <table className="w-full max-md:block [&_tbody]:max-md:block">
      <thead className="text-left text-ink-2 max-md:sr-only">
        <tr className="[&>th]:pb-2 [&>th]:font-normal">
          <th scope="col">Item</th>
          <th scope="col">Quantity</th>
          <th scope="col" className="w-36">Rate</th>
          <th scope="col" className="w-32 text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        <Row title="Sales" total={m.gdv} />
        {!s.elsewhere && <Row label="Price area" rate={<PriceArea s={s} />} />}
        <Row label="Homes for sale" quantity={`${plural(market, "home")}, ${marketM2} m²`} rate={<RateInput s={s} label="Sale price" k="salesPerSqm" per="m²" min={500} max={20000} />} total={m.gdv - m.affordableValue} />
        <Row label="Affordable homes" quantity={plural(m.affordableUnits, "home")} rate={<RateInput s={s} label="Affordable homes" k="affordablePercent" per="%" min={0} max={100} />} total={m.affordableValue} />
      </tbody>
      {costGroups(m, s.extras).map((g) => (
        <tbody key={g.label}>
          {g.lines.length > 1 && <Row title={g.label} total={-g.amount} />}
          {g.lines.map((l) => (
            <CostRow key={l.id} s={s} line={l} title={g.lines.length === 1 ? g.label : undefined} />
          ))}
        </tbody>
      ))}
      <tbody>
        <tr className="border-t-2 border-ink max-md:flex max-md:items-baseline max-md:justify-between max-md:pt-3 md:[&>*]:pt-3">
          <th scope="row" colSpan={3} className="text-left text-base font-semibold">Land value</th>
          <td className="text-right text-xl font-bold">{gbp(m.residualLandValue)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function CostRow({ s, line, title }: { s: Site; line: CostLine; title?: string }) {
  const { key, min, max } = RATES[line.id];
  return <Row title={title} label={line.label} quantity={quantityOf(line)} rate={<RateInput s={s} label={line.label} k={key} per={line.per} min={min} max={max} />} total={-line.amount} />;
}

/** A row on a wide screen. On a phone, two lines: the title and the total, then the quantity and the rate. */
function Row({ title, label, quantity, rate, total }: { title?: string; label?: string; quantity?: string; rate?: ReactNode; total?: number }) {
  return (
    <tr className={`border-t max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:py-2 md:[&>*]:h-11 md:[&>*]:py-1.5 ${title ? "border-edge font-semibold" : "border-rule"}`}>
      <th scope="row" colSpan={rate ? undefined : 3} className={`pr-3 text-left ${title ? "font-semibold" : "font-normal"}`}>{title ?? label}</th>
      {rate && <td className={`pr-3 font-normal text-ink-2 max-md:order-3 ${quantity ? "" : "max-md:hidden"}`}>{quantity}</td>}
      {rate && <td className={`font-normal max-md:order-4 ${quantity ? "max-md:mt-1" : ""}`}>{rate}</td>}
      <td className={`text-right ${title ? "" : "font-medium"} ${total === undefined ? "max-md:hidden" : ""}`}>{total !== undefined && gbp(total)}</td>
    </tr>
  );
}

function RateInput({ s, label, k, per, min, max }: { s: Site; label: string; k: RateKey; per: CostLine["per"]; min: number; max: number }) {
  const value = s.site.money[k];
  // Elsewhere we don't hold the share of affordable homes, and in Scotland no price either.
  const ours = (k === "affordablePercent" && s.elsewhere) || (k === "salesPerSqm" && s.elsewhere && !s.local.sold) ? null : s.moneyDefaults![k];
  const field = { value, fallback: ours, prefix: per === "%" ? undefined : "£", suffix: per === "%" ? "%" : `/${per}`, onCommit: (v: number | null) => s.setMoney({ [k]: v }) };
  return (
    <>
      <NumberInput label={label} min={min} max={max} {...field} />
      <BackToOurs {...field} />
    </>
  );
}

const AREAS: [MarketBand, string][] = [[1, "Lowest"], [2, "Lower middle"], [3, "Upper middle"], [4, "Highest"]];

function PriceArea({ s }: { s: Site }) {
  const { band } = s.site.money;
  return (
    <select aria-label="Price area" value={band ?? s.local.band} onChange={(e) => s.setMoney({ band: Number(e.target.value) === s.local.band ? null : (Number(e.target.value) as MarketBand) })} className="h-9 w-36 rounded-md border border-edge bg-sheet px-2 font-medium pointer-coarse:h-11">
      {AREAS.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}

// --- Beside it ---

function Beside({ s }: { s: Site }) {
  const m = s.metrics!;
  const land = m.residualLandValue;
  const viability = s.elsewhere ? null : viabilityOf(m);
  const left = [
    "Land tax",
    "Month-by-month cash flow",
    ...(s.homes < 10 ? ["Payment for affordable homes elsewhere"] : []),
    ...(s.elsewhere ? ["Community Infrastructure Levy"] : []),
  ];
  return (
    <>
      {s.range && (
        <Part title="Likely range">
          <LikelyRange range={s.range} mid={land} />
        </Part>
      )}
      <Part title="Land value">
        <Lines>
          <Line label="Per home">{gbpShort(land / s.homes)}</Line>
          <Line label="Per acre">{gbpShort(land / (s.areaM2 / 4046.856))}</Line>
        </Lines>
      </Part>
      {viability && (
        <Part title="Council’s viability test">
          <Lines>
            <Line label="Result">
              <span className="flex items-baseline gap-1.5">
                <span className="self-center"><VerdictMark verdict={viability.verdict} /></span>
                {viability.result}
              </span>
            </Line>
            <Line label="Owner needs about">{gbpShort(m.landValueNeeded!)}</Line>
          </Lines>
        </Part>
      )}
      {s.range && (
        <Part title="What moves it">
          <Lines>
            {s.range.movers.map((v) => (
              <Line key={v.what} label={<>{v.what}<span className="block">{v.by}</span></>}>
                <span className="block">{signed(v.high - land)}</span>
                <span className="block">{signed(v.low - land)}</span>
              </Line>
            ))}
          </Lines>
        </Part>
      )}
      {s.local.sold && <Sold council={s.place!.council} sold={s.local.sold} />}
      <Part title="Not included">
        <ul className="divide-y divide-rule border-y border-rule text-ink-2">
          {left.map((l) => (
            <li key={l} className="py-1.5">{l}</li>
          ))}
        </ul>
      </Part>
    </>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3 className="mb-2 text-[0.9375rem] font-semibold">{title}</h3>
    {children}
  </section>
);
const Lines = ({ children }: { children: ReactNode }) => <dl className="divide-y divide-rule border-y border-rule">{children}</dl>;

const KINDS = [
  { form: "detached", label: "Detached" },
  { form: "semi", label: "Semi-detached" },
  { form: "terrace", label: "Terraced" },
] as const;

/** What the Office for National Statistics says new homes there sold for. */
function Sold({ council, sold }: { council: string; sold: SoldPrices }) {
  return (
    <Part title={`New homes sold in ${council}`}>
      <Lines>
        {KINDS.map(({ form, label }) => (
          <Line key={form} label={sold.regional.includes(form) ? `${label}, all ${sold.region}` : label}>{gbp(sold.price[form])}</Line>
        ))}
      </Lines>
    </Part>
  );
}

function Sources({ s }: { s: Site }) {
  const entries = useSources(s);
  return (
    <details className="group">
      <summary className="flex min-h-9 list-none items-center gap-2.5 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex-1">Where every figure comes from</span>
        <Icon name="chevron" className="text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <p className="py-2 text-ink-2">{SOURCE_KEY}</p>
      <dl className="divide-y divide-rule border-t border-rule">
        {entries.map((e) => (
          <div key={e.id} className="gap-x-6 py-2 md:grid md:grid-cols-[14rem_12rem_minmax(0,1fr)]">
            <dt className="font-medium">{e.label}</dt>
            <dd>{e.valueDisplay}</dd>
            <dd className="text-ink-2">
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
