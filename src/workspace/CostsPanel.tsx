"use client";

// Titles and figures. Anything that needs explaining, and every smaller
// rate, is in the full appraisal.

import { useState } from "react";
import { viabilityOf } from "@/lib/viability";
import type { CostShown } from "@/map/proof";
import { Block, Button, FigureRow, Note, NumberField, VerdictMark } from "@/ui/controls";
import { gbp } from "@/ui/format";
import { AffordableShare } from "./AffordableShare";
import { Appraisal } from "./Appraisal";
import { costGroups, RATES, toThousands } from "./costs";
import { LikelyRange } from "./LikelyRange";
import type { Showing } from "./useShowing";
import type { Site } from "./useSite";

/** The figures that are measured off the drawing, so the drawing can show them. */
const ON_THE_PLAN: Record<string, CostShown> = { Sales: "sales", Building: "building", "Roads and outside works": "roads" };

export function CostsPanel({ s, showing }: { s: Site; showing: Showing }) {
  const [full, setFull] = useState(false);
  if (!s.metrics || !s.moneyDefaults) return <Block><p className="text-ink-2">Costs appear once homes are placed</p></Block>;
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
          <Sums s={s} showing={showing} />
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

function Sums({ s, showing }: { s: Site; showing: Showing }) {
  const m = s.metrics!;
  const groups = costGroups(m, s.extras).filter((g) => g.amount !== 0);
  const [sales, ...costs] = toThousands([m.gdv, ...groups.map((g) => -g.amount)]);
  const viability = viabilityOf(m);
  const sum = (label: string, amount: number) => {
    const what = ON_THE_PLAN[label];
    return <FigureRow key={label} title={label} figure={gbp(amount)} looking={what !== undefined && showing.on === what} onLook={what && (() => showing.ask(what))} />;
  };
  return (
    <>
      {sum("Sales", sales)}
      {groups.map((g, i) => sum(g.label, costs[i]))}
      <dl>
        <div className="mt-1.5 flex items-baseline justify-between gap-4 border-t border-ink pt-2.5">
          <dt className="font-semibold">Land value</dt>
          <dd data-figure className="text-xl leading-none font-bold">{gbp(costs.reduce((t, c) => t + c, sales))}</dd>
        </div>
        {viability && (
          <div className="mt-2.5 flex items-center justify-between gap-4">
            <dt>Council’s viability test</dt>
            <dd className="flex items-center gap-1.5 font-medium">
              {viability.verdict !== "pass" && <VerdictMark verdict={viability.verdict} />} {viability.result}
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
