"use client";

// What the council will look at, in the order it matters. What it checks on
// every scheme, wherever that is, then what only comes up because of this
// land: that list is different for every site. Anything that could stop the
// scheme goes above both, whichever kind it is.
//
// Everything this land throws up gets one of three answers: somebody to
// call, money already in the costs, or nothing to do because the design has
// dealt with it. A problem with no answer beside it is only a worry.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getComplianceCopy, isWorthSaying } from "@/copy/labels";
import { onDay } from "@/ui/when";
import { callsToMake, type Call } from "@/lib/pack/jobs";
import { needsOf } from "@/lib/pack/needs";
import { notChecked, TITLES, type Finding } from "@/lib/siteChecks/what";
import { isNoHomes } from "@/lib/siteLayers/floodPolicy";
import { isLand, landProof } from "@/map/landShow";
import { measured, type RuleShown } from "@/map/proof";
import { Block, FigureRow, VerdictMark, type Verdict } from "@/ui/controls";
import { gbpShort, plural } from "@/ui/format";
import { Icon } from "@/ui/icons";
import type { Showing } from "./useShowing";
import type { Site } from "./useSite";

export function PlanningPanel({ s, showing }: { s: Site; showing: Showing }) {
  const checks = s.landChecks;
  const stops = s.found.filter((f) => f.couldStop);
  const quiet = s.found.filter((f) => !f.couldStop && !f.needs);
  const hasRoads = (s.layout?.roads.length ?? 0) > 0 && s.homes > 0;
  const calls = useMemo(() => callsToMake(s.found, s.homes, new Date()), [s.found, s.homes]);
  const costed = inTheCosts(s);
  const kept = keptClear(s);
  const clear = checks.status === "ok" ? checks.clear : [];
  return (
    <>
      {checks.status === "ok" && s.homes > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] border-b border-rule px-3">
          <Tally label="To do" of="to-do">
            {calls.reduce((n, c) => n + c.jobs.length, 0)}
          </Tally>
          <Tally label="In the costs" of="in-the-costs">
            {costed.length > 0 ? gbpShort(costed.reduce((t, c) => t + c.amount, 0)) : "Not yet"}
          </Tally>
          <Tally label="Sorted" of="sorted">
            {kept.length + quiet.length + clear.length}
          </Tally>
        </div>
      )}

      {stops.length > 0 && (
        <Block title="Could stop it">
          <div className="-my-1 divide-y divide-rule">
            {stops.map((f) => (
              <Found key={f.id} f={f} s={s} showing={showing} />
            ))}
          </div>
        </Block>
      )}

      <Block title="Every council checks">{!s.output ? <p className="text-ink-2">Measuring the design</p> : s.homes === 0 ? <p className="text-ink-2">{s.noHomesReason}</p> : <Rules s={s} showing={showing} />}</Block>

      <Block title="Depends on the site">
        {checks.status === "waiting" && s.place !== null && <p className="text-ink-2">Checking the open maps</p>}
        {(checks.status === "unavailable" || (checks.status === "waiting" && s.place === null)) && <p className="mb-2 text-ink-2">The open maps didn’t answer, so nothing here is checked. Reload to try again.</p>}
        {calls.length > 0 && (
          <Group id="to-do" title="To do">
            {calls.map((c) => (
              <CallFor key={c.who} c={c} s={s} showing={showing} />
            ))}
            {calls.some((c) => c.price) && <p className="mt-2 text-xs text-ink-2">Rough prices, not quotes.</p>}
          </Group>
        )}
        {costed.length > 0 && (
          <Group id="in-the-costs" title="In the costs">
            {costed.map((c) => (
              <FigureRow key={c.title} title={c.title} figure={gbpShort(c.amount)} />
            ))}
          </Group>
        )}
        {kept.length + quiet.length + clear.length > 0 && (
          <Group id="sorted" title="Sorted">
            {kept.map((k) => (
              <FigureRow key={k.what} title={k.what} figure={k.how} verdict="pass" />
            ))}
            {quiet.map((f) => (
              <Found key={f.id} f={f} s={s} showing={showing} />
            ))}
            {clear.length > 0 && (
              <Item verdict="pass" title="Unlikely here" figure={clear.length}>
                <p>{clear.map((id) => TITLES[id]).join(", ")}.{checks.status === "ok" && checks.copied && ` Maps from ${onDay(checks.copied)}.`}</p>
              </Item>
            )}
          </Group>
        )}
        <div className="divide-y divide-rule border-t border-rule">
          {hasRoads && (
            <div className="py-1">
              <FigureRow title="Bin lorry" verdict={showing.lorry?.verdict} figure={showing.lorry?.figure ?? "Send one round"} looking={showing.on === "lorry"} onLook={() => showing.ask("lorry")} />
            </div>
          )}
          {checks.status === "ok" && (
            <>
              {checks.failed.length > 0 && (
                <Item verdict="warn" title={`${plural(checks.failed.length, "map")} didn’t answer`}>
                  <p>{checks.failed.map((id) => TITLES[id]).join(", ")}. Reload to try again.</p>
                </Item>
              )}
              <Item verdict="warn" title="Ask about these">
                <ul className="space-y-1.5">
                  {notChecked(checks.nation).map((n) => (
                    <li key={n.what}>
                      <span className="font-medium text-ink">{n.what}.</span>{" "}
                      {n.url ? (
                        <a href={n.url} target="_blank" rel="noreferrer" className="inline-block py-0.5 font-medium text-blue">
                          {n.ask}
                        </a>
                      ) : (
                        n.ask
                      )}
                    </li>
                  ))}
                </ul>
              </Item>
            </>
          )}
        </div>
        <Checklist s={s} />
      </Block>
    </>
  );
}

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start" });

/** One of the three figures at the top. Pressing it goes to its list. */
function Tally({ label, of, children }: { label: string; of: string; children: ReactNode }) {
  return (
    <button type="button" onClick={() => go(of)} className="rounded-md px-2 py-3 text-left hover:bg-well">
      <span className="block text-ink-2">{label}</span>
      <span className="wide block text-[min(1.25rem,7.5cqi)] font-bold">{children}</span>
    </button>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-3 border-t border-rule py-3 first-of-type:border-t-0 first-of-type:pt-0">
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** One person to ring, what they roughly charge, and what for. */
function CallFor({ c, s, showing }: { c: Call; s: Site; showing: Showing }) {
  return (
    <div className="mt-1 first-of-type:mt-0">
      <p className="flex justify-between gap-4 text-ink-2">
        <span>{c.name}</span>
        {c.price && <span className="whitespace-nowrap">{c.price}</span>}
      </p>
      <div className="divide-y divide-rule">
        {c.jobs.map(({ finding, when }) => (
          <Found key={finding.id} f={finding} s={s} showing={showing} when={when} />
        ))}
      </div>
    </div>
  );
}

/** What planning has already put in the land value. The lines are the appraisal's own. */
function inTheCosts({ metrics, needs, extras }: Site): { title: string; amount: number }[] {
  if (!metrics || needs) return [];
  const sum = (...ids: string[]) => metrics.costLines.filter((l) => ids.includes(l.id)).reduce((t, l) => t + l.amount, 0);
  return [
    { title: extras, amount: sum("extra") },
    { title: "Walls and earth", amount: sum("walls", "earth", "away") },
    { title: "Council contributions", amount: sum("s106", "cil") },
    { title: "Surveys, design and fees", amount: sum("fees") },
  ].filter((c) => c.amount > 0);
}

/** Land the design stays off, whoever marked it. */
function keptClear({ landChecks, floodZones, site }: Site): { what: string; how: string }[] {
  const barred = landChecks.status === "ok" ? landChecks.hits.filter((h) => (h.cover?.length ?? 0) > 0) : [];
  return [
    ...(floodZones.some((z) => isNoHomes(z, site.floodOverrides)) ? [{ what: "Flood land", how: "No homes on it" }] : []),
    ...barred.map((h) => ({ what: TITLES[h.id], how: h.id === "ancient-woodland" ? "15 m away" : "Kept clear" })),
    ...(site.pipes.length > 0 ? [{ what: plural(site.pipes.length, "pipe"), how: "Kept clear" }] : []),
    ...(site.restrictions.length > 0 ? [{ what: "Land you marked", how: "Kept clear" }] : []),
  ];
}

/** Councils publish what they want sent in. England's each have their own; Wales has one for the country. */
function Checklist({ s }: { s: Site }) {
  const { localAuthority, nation, councilName } = s;
  const [links, setLinks] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (nation !== "E") return;
    let live = true;
    import("@/rules/councilChecklists").then((m) => live && setLinks(m.COUNCIL_CHECKLISTS), () => {});
    return () => {
      live = false;
    };
  }, [nation]);
  const [name, url] = nation === "W" ? ["Checklist for Wales", "https://www.gov.wales/development-management-manual"] : [`${councilName}’s checklist`, links?.[localAuthority]];
  if (!url) return null;
  return (
    <p className="mt-3">
      <a href={url} target="_blank" rel="noreferrer" className="inline-block py-0.5 font-medium text-blue">
        {name}
      </a>
    </p>
  );
}

function Found({ f, s, showing, when }: { f: Finding; s: Site; showing: Showing; when?: string }) {
  const { id } = f;
  const { land } = s;
  const canShow = useMemo(() => isLand(id) && landProof(id, land) !== null, [id, land]);
  return (
    <Item verdict={f.couldStop ? "fail" : f.needs ? "warn" : "pass"} title={f.title} figure={when} looking={showing.on === id} onLook={canShow && isLand(id) ? () => showing.ask(id) : undefined}>
      <div className="space-y-1.5">
        <p>{f.means}</p>
        {f.needs && (
          <p>
            <span className="font-medium text-ink">Needs:</span> {f.needs}
          </p>
        )}
        {f.cost && (
          <p>
            <span className="font-medium text-ink">Cost:</span> {f.cost}
          </p>
        )}
        <p className="text-xs">
          <a href={f.source.url} target="_blank" rel="noreferrer" className="inline-block py-1 text-blue">
            {f.source.name}
          </a>
        </p>
      </div>
    </Item>
  );
}

/** Opens to say more. A figure in blue shows it on the plan, without having to open it. */
function Item({ verdict, title, figure, looking = false, onLook, children }: { verdict: Verdict; title: string; figure?: string | number; looking?: boolean; onLook?: () => void; children: ReactNode }) {
  const shown = figure ?? "Show";
  return (
    <div className="relative">
      <details className="group">
        <summary className="flex min-h-11 list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
          <VerdictMark verdict={verdict} quiet />
          <span className="flex-1 font-medium">{title}</span>
          {/* The button lies over this: a summary can't have one inside it. */}
          {(onLook || figure !== undefined) && (
            <span aria-hidden={onLook ? true : undefined} className={`whitespace-nowrap ${onLook ? "invisible font-medium" : ""}`}>
              {shown}
            </span>
          )}
          <Icon name="chevron" className="text-ink-2 group-open:rotate-180" />
        </summary>
        <div className={`pb-3 text-ink-2 ${verdict === "pass" ? "" : "pl-6"}`}>{children}</div>
      </details>
      {onLook && (
        <button type="button" aria-label={`Show it on the plan: ${title}${figure === undefined ? "" : `, ${figure}`}`} title="Show it on the plan" aria-pressed={looking} onClick={onLook} className={`absolute top-0 right-6 min-h-11 rounded-md font-medium whitespace-nowrap text-blue ${looking ? "bg-blue-soft" : "hover:bg-well"}`}>
          {shown}
        </button>
      )}
    </div>
  );
}

/** The engine's own checks behind each measured rule. */
const BEHIND: Record<RuleShown, string[]> = {
  backs: ["back-to-back"],
  gardens: ["garden-depth"],
  edge: ["boundary-offset", "plots-inside-boundary"],
  reach: ["fire-access"],
  road: ["road-width", "pavement"],
  parking: ["parking"],
  green: ["open-space"],
};

/** Rules that come down to a number say it, and show it on the plan. The rest are met or not. */
function Rules({ s, showing }: { s: Site; showing: Showing }) {
  const { layout, viewOut } = s;
  const site = s.site.boundary;
  const rows = useMemo(() => (layout ? measured(layout, site) : []), [layout, site]);
  const order = { fail: 0, warn: 1, pass: 2 };
  const sorted = [...s.checks].sort((a, b) => order[a.status] - order[b.status]);
  const loud = sorted.filter((c) => c.status !== "pass");
  const inRows = new Set(rows.flatMap((r) => BEHIND[r.id]));
  const met = sorted.filter((c) => c.status === "pass" && isWorthSaying(c) && !inRows.has(c.id));
  const verdictOf = (ids: string[]) => sorted.find((c) => ids.includes(c.id))?.status ?? "pass";
  const shortest = viewOut && Math.min(viewOut.leftM, viewOut.rightM);
  return (
    <>
      {loud.map((c) => (
        <Rule key={c.id} check={c} />
      ))}
      {viewOut && <FigureRow title="View pulling out" figure={shortest! >= 80 ? "80 m or more" : `${Math.round(shortest!)} m`} verdict={viewOut.suitsMph === null ? "fail" : viewOut.suitsMph === 20 ? "warn" : "pass"} looking={showing.on === "view"} onLook={() => showing.ask("view")} />}
      {rows.map((r) => (
        <FigureRow key={r.id} title={r.title} figure={r.figure} verdict={verdictOf(BEHIND[r.id])} looking={showing.on === r.id} onLook={() => showing.ask(r.id)} />
      ))}
      {met.length > 0 && (
        <details className="group">
          <summary className="flex min-h-9 list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
            <span className="flex-1 font-normal">{plural(met.length, rows.length > 0 ? "more rule" : "rule")} met</span>
            <Icon name="chevron" className="text-ink-2 group-open:rotate-180" />
          </summary>
          <div className="border-t border-rule pt-1">
            {met.map((c) => (
              <Rule key={c.id} check={c} />
            ))}
          </div>
        </details>
      )}
      <EveryScheme s={s} />
      {s.elsewhere && <p className="mt-2 text-xs text-ink-2">The usual rules, not {s.councilName}’s own.</p>}
    </>
  );
}

/** The same for every scheme this size in the country, so it stays folded until somebody wants it. */
function EveryScheme({ s }: { s: Site }) {
  const list = needsOf({ nation: s.nation, homes: s.homes, areaHa: s.areaHa, found: s.found, newRoad: (s.layout?.roads.length ?? 0) > 0, levels: s.levels !== null });
  return (
    <details className="group">
      <summary className="flex min-h-9 list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">Goes in with every application</span>
        <span className="font-medium">{list.length}</span>
        <Icon name="chevron" className="text-ink-2 group-open:rotate-180" />
      </summary>
      <ul className="divide-y divide-rule border-t border-rule">
        {list.map((n) => (
          <li key={n.what} className="py-2">
            <p className="flex justify-between gap-4">
              <span className="font-medium">{n.what}</span>
              {n.figure && <span className="whitespace-nowrap">{n.figure}</span>}
            </p>
            <p className="text-ink-2">{n.who}</p>
          </li>
        ))}
        <li className="py-2 text-xs text-ink-2">Rough prices, except the council’s fee.</li>
      </ul>
    </details>
  );
}

function Rule({ check }: { check: Site["checks"][number] }) {
  const { title, detail } = getComplianceCopy(check);
  return (
    <div className="flex gap-2 py-1.5">
      <span className={check.status === "pass" ? "sr-only" : "mt-0.5"}>
        <VerdictMark verdict={check.status} quiet />
      </span>
      <div>
        <p>{title}</p>
        {check.status !== "pass" && <p className="text-ink-2">{detail}</p>}
      </div>
    </div>
  );
}
