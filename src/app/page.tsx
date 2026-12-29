import { COUNCIL_ASKS } from "@/rules/councilAsks";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ACCOUNTS_ON } from "@/account/config";
import { PICTURES } from "@/front/pictures";
import plan from "@/front/plan.json";
import { Opening, Photo, Scrolled, Shade } from "@/front/Stage";
import { gbpShort } from "@/ui/format";
import { Mark } from "@/ui/icons";

export const metadata: Metadata = {
  title: { absolute: "Arnor: draw round a field, see what it’s worth" },
};

/** Share links used to open the tool at this address, and people still have them. */
const OLD_LINKS = `if(location.hash.length>20)location.replace("/design"+location.hash)`;

/**
 * Same land and the same mix of homes as the real plan, run 29 December
 * 2026 with scripts/own-mix.ts. Run it again after any change to the engine.
 */
const CHECKED = [
  { site: "Slade Lane, Haverfordwest", approved: 105, arnor: 127, note: "Its 10 flats are left out, and stand on some of the land" },
  { site: "Beaconing Fields, Milford Haven", approved: 81, arnor: 82 },
  { site: "Nant y Dderwen, Saundersfoot", approved: 39, arnor: 55, note: "Recommended for approval. Its 8 flats are left out, and stand on some of the land" },
  { site: "Fern Rise, Neyland", approved: 9, arnor: 8 },
];

const LIMITS = [
  { what: "Places", now: `New-home prices and the homes built locally for every council in England and Wales, and building costs for every region. The share of affordable homes for ${Object.keys(COUNCIL_ASKS).length + 1} councils so far: for the rest you put it in.` },
  { what: "What’s on the land", now: "It can’t see sewers or pumping stations, and it doesn’t save trees for you. Mark them and it works round them." },
  { what: "What it builds", now: "Houses and bungalows. No flats, shops or offices." },
  { what: "What it’s for", now: "A first look. It doesn’t replace an architect, a survey or a valuation." },
];

export default function FrontPage() {
  return (
    <div className="night bg-black text-base text-white">
      <script dangerouslySetInnerHTML={{ __html: OLD_LINKS }} />
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex h-20 max-w-[100rem] items-center justify-between px-5 md:px-12">
          <span className="flex items-center gap-2.5">
            <Mark className="size-7" />
            <span className="wide text-xl font-bold">Arnor</span>
          </span>
          <Link href={ACCOUNTS_ON ? "/sites" : "/design"} className="inline-flex h-11 items-center px-1 font-medium underline-offset-8 hover:underline">
            {ACCOUNTS_ON ? "Sign up or sign in" : "Open the app"}
          </Link>
        </div>
      </header>

      <main>
        <Opening
          moments={[
            { picture: PICTURES.field, label: "The field" },
            { picture: PICTURES.plan, label: "The design" },
            { picture: PICTURES.homes, label: "The homes" },
          ]}
        >
          <h1 className="wide text-[clamp(1.75rem,8.4vw,2.75rem)] md:text-[clamp(2.75rem,4.8vw,4.5rem)] leading-none font-bold tracking-[-0.025em]">
            <span className="block">Draw round a field.</span> <span className="block">See what it’s worth.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-snug text-white/80">Arnor designs the streets and homes, checks them against the rules and costs that exact layout.</p>
          <div className="mt-7">
            <Start>Design a site</Start>
          </div>
        </Opening>

        <Scrolled
          scenes={[
            { picture: PICTURES.field, words: <Words title="Find the snags before the council does">The moment you pick the land, Arnor reads what the government’s maps say about it: flooding, wildlife, old woodland, nitrogen and more. It designs round what it can, costs what it can’t avoid and tells you who to ring about the rest.</Words> },
            { picture: PICTURES.lines, words: <Words title="You never draw a road">It tries thousands of street patterns, joins them up where it can and keeps the best. Drag a road or a corner afterwards and everything moves with it.</Words> },
            { picture: PICTURES.above, words: <Words title="Every home gets checked">Garden lengths, the gap between facing homes, parking and the width of every road. On every layout, every time you change it.</Words> },
          ]}
        />

        <section className="relative flex min-h-svh flex-col justify-end overflow-hidden">
          <Photo of={PICTURES.street} />
          <Shade side />
          <div className="relative mx-auto w-full max-w-[100rem] px-5 pt-[50svh] pb-10 md:px-12 md:pb-14">
            <Words title="Know what the land is worth">The homes and roads are measured off the design and costed, right down to the land value. Swap any figure for your own.</Words>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 md:mt-12 md:grid-cols-4">
              <Figure label="Homes">{plan.homes}</Figure>
              <Figure label="Site">{plan.areaHa.toFixed(2)} ha</Figure>
              <Figure label="New road">{plan.roadM} m</Figure>
              <Figure label="Land value">{gbpShort(plan.landValue)}</Figure>
            </dl>
            <p className="mt-2 text-sm text-white/70">The field in these pictures, at Pembrokeshire prices.</p>
          </div>
        </section>

        <section className="mx-auto max-w-[100rem] px-5 py-24 md:px-12 md:py-40">
          <Words title="Tested against real schemes">Same land, same mix of homes, then we compared the count. About level on two, over on two. Real schemes also give way to things a map doesn’t show, so read a high count as the most to expect.</Words>
          <table className="mt-12 w-full md:mt-16">
            <thead className="text-left text-sm text-white/70">
              <tr className="border-b border-white/40 [&>th]:pb-3 [&>th]:font-normal">
                <th scope="col">Site</th>
                <th scope="col" className="px-4 text-right">
                  Real plan
                </th>
                <th scope="col" className="text-right">
                  Arnor
                </th>
              </tr>
            </thead>
            <tbody>
              {CHECKED.map((r) => (
                <tr key={r.site} className="border-b border-white/15 align-top [&>td]:py-5">
                  <td className="pr-4 text-lg font-medium md:text-2xl">
                    {r.site}
                    {r.note && <span className="mt-1 block max-w-xl text-sm font-normal text-white/70">{r.note}</span>}
                  </td>
                  <td className="wide px-4 text-right text-2xl text-white/70 md:text-4xl">{r.approved}</td>
                  <td className="wide text-right text-2xl font-bold md:text-4xl">{r.arnor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mx-auto max-w-[100rem] px-5 pb-24 md:px-12 md:pb-40">
          <Words title="What it can’t do yet" />
          <dl className="mt-10 md:mt-14">
            {LIMITS.map((l) => (
              <div key={l.what} className="grid gap-x-8 gap-y-1 border-t border-white/15 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <dt className="text-lg font-medium">{l.what}</dt>
                <dd className="max-w-2xl text-lg leading-snug text-white/70">{l.now}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="relative flex min-h-svh flex-col justify-end overflow-hidden">
          <Photo of={PICTURES.plan} />
          <Shade />
          <div className="relative mx-auto w-full max-w-[100rem] px-5 pb-16 md:px-12 md:pb-24">
            <Words title="Got a field in mind?" />
            <div className="mt-7">
              <Start>Design a site</Start>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-[100rem] px-5 pt-6 pb-10 text-sm text-white/70 md:px-12">
        <p className="max-w-2xl">None of these pictures is a photo. They’re all one made-up field: Arnor designed the streets, plots and homes, and a computer drew the evening.</p>
      </footer>
    </div>
  );
}

function Start({ children }: { children: ReactNode }) {
  return (
    <Link href="/design" className="inline-flex h-13 items-center rounded-md bg-white px-7 text-base font-semibold text-black transition-colors hover:bg-white/85">
      {children}
    </Link>
  );
}

function Words({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h2 className="wide max-w-3xl text-[clamp(2.25rem,4.6vw,4.25rem)] leading-none font-bold tracking-[-0.025em] text-balance">{title}</h2>
      {children && <p className="mt-5 max-w-xl text-lg leading-snug text-white/80">{children}</p>}
    </div>
  );
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-white/30 py-3">
      <dt className="text-sm text-white/80">{label}</dt>
      <dd className="wide text-2xl font-bold md:text-4xl">{children}</dd>
    </div>
  );
}
