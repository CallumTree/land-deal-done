"use client";

// Titles and figures. Anything that needs explaining, and every smaller
// rate, is in the full appraisal.

import { useState } from "react";
import { viabilityOf } from "@/lib/viability";
import { Block, Button, Note, NumberField, VerdictMark } from "@/ui/controls";
import { gbp } from "@/ui/format";
import { AffordableShare } from "./AffordableShare";
import { Appraisal } from "./Appraisal";
import { costGroups, RATES, toThousands } from "./costs";
import { LikelyRange } from "./LikelyRange";
import type { Site } from "./useSite";

export function CostsPanel({ s }: { s: Site }) {
  const [full, setFull] = useState(false);
  if (!s.metrics || !s.moneyDefaults) return <Block><p className="working text-ink-2">Costs appear once homes are placed</p></Block>;
  if (s.homes === 0) return <Block><Note kind="warn">{s.noHomesReason}</Note></Block>;
  const d = s.moneyDefaults;
  const { money } = s.site;
  const price = <NumberField label="Sale price" prefix="£" suffix="/m²" value={money.salesPerSqm} fallback={s.needs === "price" ? null : d.salesPerSqm} min={500} max={20000} onCommit={(salesPerSqm) => s.setMoney({ salesPerSqm })} />;
  const shares = s.asks !== null && s.asks.asks.length > 1 && <AffordableShare s={s} />;
  const affordable = !shares && <NumberField label="Affordable homes" note={s.ourShare === null ? "In the council’s local plan" : undefined} suffix="%" value={money.affordablePercent} fallback={s.ourShare} min={0} max={100} onCommit={(affordablePercent) => s.setMoney({ affordablePercent })} />;
  return (
    <>
      {s.needs === null ? (
        <Block>
          <Sums s={s} />
          <Button className="mt-4 w-full" onClick={() => setFull(true)}>
            Full appraisal
          </Button>
        </Block>
      ) : (
        (s.needs === "price" || affordable) && (
          <Block title={`Missing for ${s.councilName}`}>
            <div className="divide-y divide-rule">
              {s.needs === "price" && price}
              {affordable}
            </div>
          </Block>
        )
      )}
      {s.needs === "affordable" && shares}
      <Block title="Key figures">
        <div className="divide-y divide-rule">
          {s.needs !== "price" && price}
          <NumberField label="Building cost" prefix="£" suffix="/m²" value={money.buildPerSqm} fallback={d.buildPerSqm} {...RATES.build} onCommit={(buildPerSqm) => s.setMoney({ buildPerSqm })} />
          {s.needs === null && affordable}
          <NumberField label="Profit" suffix="%" value={money.profitPercent} fallback={d.profitPercent} {...RATES.profit} onCommit={(profitPercent) => s.setMoney({ profitPercent })} />
        </div>
      </Block>
      {s.needs !== "affordable" && shares}
      {full && s.needs === null && <Appraisal s={s} onClose={() => setFull(false)} />}
    </>
  );
}

function Sums({ s }: { s: Site }) {
  const m = s.metrics!;
  const groups = costGroups(m, s.extras).filter((g) => g.amount !== 0);
  const [sales, ...costs] = toThousands([m.gdv, ...groups.map((g) => -g.amount)]);
  const viability = viabilityOf(m);
  return (
    <>
      <dl>
        <Sum label="Sales" amount={sales} />
        {groups.map((g, i) => (
          <Sum key={g.label} label={g.label} amount={costs[i]} />
        ))}
        <div className="mt-1.5 flex items-baseline justify-between gap-4 border-t border-ink pt-2.5">
          <dt className="font-semibold">Land value</dt>
          <dd className="text-xl leading-none font-bold">{gbp(costs.reduce((t, c) => t + c, sales))}</dd>
        </div>
        {viability && (
          <div className="mt-2.5 flex items-center justify-between gap-4">
            <dt>Council’s viability test</dt>
            <dd className="flex items-center gap-1.5 font-medium">
              <VerdictMark verdict={viability.verdict} /> {viability.result}
            </dd>
          </div>
        )}
      </dl>
      {s.range && (
        <div className="mt-4">
          <p className="mb-1.5">Likely range</p>
          <LikelyRange range={s.range} mid={m.residualLandValue} />
        </div>
      )}
    </>
  );
}

function Sum({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <dt>{label}</dt>
      <dd className="font-medium">{gbp(amount)}</dd>
    </div>
  );
}
