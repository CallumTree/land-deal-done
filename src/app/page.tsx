import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ACCOUNTS_ON } from "@/account/config";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import { HeroPlan } from "@/front/HeroPlan";
import plan from "@/front/plan.json";
import { gbpShort } from "@/ui/format";
import { Mark } from "@/ui/icons";

export const metadata: Metadata = {
  title: { absolute: "Arnor: draw round a field, see what it’s worth" },
};

/** Share links used to open the tool at this address, and people still have them. */
const OLD_LINKS = `if(location.hash.length>20)location.replace("/design"+location.hash)`;

/**
 * Same land and the same mix of homes as the real plan, run 24 December
 * 2026 with scripts/own-mix.ts. Run it again after any change to the engine.
 */
const CHECKED = [
  { site: "Slade Lane, Haverfordwest", approved: 105, arnor: 120, note: "Its 10 flats are left out, and stand on some of the land" },
  { site: "Beaconing Fields, Milford Haven", approved: 81, arnor: 88 },
  { site: "Nant y Dderwen, Saundersfoot", approved: 39, arnor: 54, note: "Recommended for approval. Its 8 flats are left out, and stand on some of the land" },
  { site: "Fern Rise, Neyland", approved: 9, arnor: 8 },
];

export default function FrontPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: OLD_LINKS }} />
      <header className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
        <span className="flex items-center gap-2">
          <Mark className="size-7" />
          <span className="wide text-lg font-bold">Arnor</span>
        </span>
        <nav className="flex items-center gap-2">
          {ACCOUNTS_ON && (
            <Link href="/sites" className="inline-flex h-10 items-center rounded-md px-4 font-medium text-blue hover:bg-blue-soft">
              My sites
            </Link>
          )}
          <Start kind="plain">Open the app</Start>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-5 md:px-8">
          <div className="overflow-hidden rounded-lg border border-ink/80 bg-sheet">
            <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
              <div className="flex flex-col justify-center px-6 py-10 md:px-12 md:py-16">
                <h1 className="wide text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.02] font-bold tracking-[-0.02em] text-balance">Draw round a field. See what it’s worth.</h1>
                <p className="mt-6 max-w-md text-lg leading-relaxed text-ink-2">Arnor lays out the roads and homes, checks them against the rules and costs that exact layout. You never have to draw a road.</p>
                <div className="mt-8">
                  <Start>Try it on a site</Start>
                </div>
              </div>
              <div className="border-ink/80 bg-board p-4 max-lg:border-t md:p-8 lg:border-l">
                <HeroPlan boundary={plan.boundary as BNGPolygon} pond={plan.pond as BNGPolygon} layout={plan.layout as unknown as LayoutResult} label={`An example layout of ${plan.homes} homes`} className="mx-auto h-full max-h-[34rem] w-full" />
              </div>
            </div>
            <dl className="grid grid-cols-2 border-t border-ink/80 md:grid-cols-5">
              <Cell label="Site">{plan.areaHa.toFixed(2)} ha</Cell>
              <Cell label="Homes">{plan.homes}</Cell>
              <Cell label="New road">{plan.roadM} m</Cell>
              <Cell label="Rules met">{plan.rulesMet}</Cell>
              <Cell label="Left for the land" last>
                {gbpShort(plan.landValue)}
              </Cell>
            </dl>
          </div>
          <p className="mt-3 text-ink-2">A made-up field, designed by Arnor at Pembrokeshire prices. Nobody drew any of it.</p>
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-20 md:px-8 md:pt-28">
          <h2 className="wide max-w-2xl text-3xl leading-tight font-bold tracking-[-0.01em] text-balance md:text-4xl">Four answers from one red line</h2>
          <dl className="mt-8 grid border-t border-ink md:grid-cols-2 md:gap-x-12">
            <Answer q="How many homes fit?">Thousands of road patterns are tried and the best kept. Move a corner, bend a road or change the mix and it all updates.</Answer>
            <Answer q="Would the council approve that many?">Your layout is set beside what’s been approved nearby, home for home, so a big number doesn’t fool you.</Answer>
            <Answer q="Does it pay?">The homes and the roads are measured off the layout and costed, right down to what’s left for the land. Change any figure to your own.</Answer>
            <Answer q="Can I show someone?">A report with the plan drawn to scale, the costs, the rules and where every figure came from.</Answer>
          </dl>
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-20 md:px-8 md:pt-28">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
            <div>
              <h2 className="wide text-3xl leading-tight font-bold tracking-[-0.01em] text-balance md:text-4xl">Tested against real schemes</h2>
              <p className="mt-5 text-base leading-relaxed text-ink-2">
                We gave Arnor the same land and the same mix of homes as real planning schemes, then compared the count. It’s about level on two and over on two. A real scheme also gives way to things a map doesn’t show, so read a high count as the most to expect.
              </p>
            </div>
            <table className="w-full self-start text-base">
              <thead className="text-left text-ink-2">
                <tr className="border-b border-ink [&>th]:pb-2 [&>th]:font-normal">
                  <th scope="col">Site</th>
                  <th scope="col" className="px-4 text-right">Real plan</th>
                  <th scope="col" className="text-right">Arnor</th>
                </tr>
              </thead>
              <tbody>
                {CHECKED.map((r) => (
                  <tr key={r.site} className="border-b border-rule align-top [&>td]:py-3">
                    <td className="pr-4 font-medium">
                      {r.site}
                      {r.note && <span className="block text-sm font-normal text-ink-2">{r.note}</span>}
                    </td>
                    <td className="num px-4 text-right">{r.approved}</td>
                    <td className="num text-right font-semibold">{r.arnor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-20 md:px-8 md:pt-28">
          <h2 className="wide max-w-2xl text-3xl leading-tight font-bold tracking-[-0.01em] text-balance md:text-4xl">What it can’t do yet</h2>
          <ul className="mt-6 grid max-w-5xl gap-x-12 gap-y-4 text-base leading-relaxed text-ink-2 md:grid-cols-2">
            <li>It knows what new homes sell for in every council in England and Wales, but holds only one council’s own rules and building costs so far: Pembrokeshire’s. Elsewhere it starts from those and national standards, and asks how many homes must be affordable. In Scotland it asks for a sales price too.</li>
            <li>It can’t see trees, sewers or pumping stations. You mark them and it works round them.</li>
            <li>It does houses and bungalows. No flats, shops or offices.</li>
            <li>It’s a first look. It doesn’t replace an architect, a survey or a valuation.</li>
          </ul>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
          <div className="flex flex-col items-start justify-between gap-6 border-t border-ink pt-8 md:flex-row md:items-center">
            <p className="wide text-2xl font-bold md:text-3xl">Got a site in mind?</p>
            <Start>Try it on a site</Start>
          </div>
        </section>
      </main>
    </>
  );
}

function Start({ kind = "primary", children }: { kind?: "primary" | "plain"; children: ReactNode }) {
  const look = kind === "primary" ? "h-12 bg-blue px-6 text-base text-on-blue hover:bg-blue-deep" : "h-10 border border-edge bg-sheet px-4 hover:border-ink";
  return (
    <Link href="/design" className={`inline-flex items-center rounded-md font-medium transition-colors ${look}`}>
      {children}
    </Link>
  );
}

function Cell({ label, last, children }: { label: string; last?: boolean; children: ReactNode }) {
  return (
    <div className={`border-ink/80 px-6 py-4 max-md:border-b md:border-l md:first:border-l-0 max-md:[&:nth-child(even)]:border-l ${last ? "max-md:col-span-2 max-md:border-b-0" : ""}`}>
      <dt className="text-ink-2">{label}</dt>
      <dd className="wide text-2xl leading-tight font-bold">{children}</dd>
    </div>
  );
}

function Answer({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="border-b border-rule py-6">
      <dt className="text-lg font-semibold">{q}</dt>
      <dd className="mt-1.5 max-w-lg text-base leading-relaxed text-ink-2">{children}</dd>
    </div>
  );
}
