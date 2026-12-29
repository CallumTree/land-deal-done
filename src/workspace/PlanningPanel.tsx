"use client";

// What the council will look at, in the order it matters. What it checks on
// every scheme, wherever that is, then what only comes up because of this
// land: that list is different for every site. Anything that could stop the
// scheme goes above both, whichever kind it is.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getComplianceCopy } from "@/copy/labels";
import { EYE_BACK_M } from "@/lib/roads/entranceView";
import { notChecked, TITLES, type Finding } from "@/lib/siteChecks/what";
import { isLand, landProof } from "@/map/landShow";
import { measured, type RuleShown } from "@/map/proof";
import { Block, FigureRow, IconButton, VerdictMark, type Verdict } from "@/ui/controls";
import { plural } from "@/ui/format";
import { Icon } from "@/ui/icons";
import type { Showing } from "./useShowing";
import type { Site } from "./useSite";

export function PlanningPanel({ s, showing }: { s: Site; showing: Showing }) {
  const checks = s.landChecks;
  const stops = s.found.filter((f) => f.couldStop);
  const others = s.found.filter((f) => !f.couldStop);
  const hasRoads = (s.layout?.roads.length ?? 0) > 0 && s.homes > 0;
  return (
    <>
      {stops.length > 0 && (
        <Block title="Could stop it">
          <div className="-my-1 divide-y divide-rule">
            {stops.map((f) => (
              <Found key={f.id} f={f} s={s} showing={showing} />
            ))}
          </div>
        </Block>
      )}

      <Block title="Every council checks">{!s.output ? <p className="working text-ink-2">Measuring the design</p> : s.homes === 0 ? <p className="text-ink-2">{s.noHomesReason}</p> : <Rules s={s} showing={showing} />}</Block>

      <Block title="Depends on the site">
        {checks.status === "waiting" && s.place !== null && <p className="working text-ink-2">Checking the open maps</p>}
        {(checks.status === "unavailable" || (checks.status === "waiting" && s.place === null)) && <p className="mb-2 text-ink-2">The open maps didn’t answer. Reload to try again, and don’t take it that the land is clear.</p>}
        <div className="-my-1 divide-y divide-rule">
          {others.map((f) => (
            <Found key={f.id} f={f} s={s} showing={showing} />
          ))}
          {hasRoads && (
            <div className="py-1">
              <FigureRow title="Bin lorry" icon="lorry" verdict={showing.lorry?.verdict} figure={showing.lorry?.figure ?? <span className="text-blue">Send one round</span>} looking={showing.on === "lorry"} onLook={() => showing.ask("lorry")} />
            </div>
          )}
          {checks.status === "ok" && (
            <>
              {checks.failed.length > 0 && (
                <Item verdict="warn" title={`${plural(checks.failed.length, "map")} didn’t answer`}>
                  <p>{checks.failed.map((id) => TITLES[id]).join(", ")}. Reload to try again.</p>
                </Item>
              )}
              {checks.clear.length > 0 && (
                <Item verdict="pass" title="Unlikely here" figure={checks.clear.length}>
                  <p>{checks.clear.map((id) => TITLES[id]).join(", ")}. The maps show nothing for these on this land or near enough to matter.</p>
                </Item>
              )}
              <Item verdict="warn" title="What we can’t check for you">
                <ul className="space-y-1.5">
                  {notChecked(checks.nation).map((n) => (
                    <li key={n.what}>
                      <span className="font-medium text-ink">{n.what}.</span> {n.ask}{" "}
                      {n.url && (
                        <a href={n.url} target="_blank" rel="noreferrer" className="font-medium text-blue">
                          Look it up
                        </a>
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
  const [name, url] = nation === "W" ? ["What councils in Wales ask to be sent", "https://www.gov.wales/development-management-manual"] : [`${councilName}’s own checklist`, links?.[localAuthority]];
  if (!url) return null;
  return (
    <p className="mt-3">
      <a href={url} target="_blank" rel="noreferrer" className="font-medium text-blue">
        {name}
      </a>
    </p>
  );
}

function Found({ f, s, showing }: { f: Finding; s: Site; showing: Showing }) {
  const { id } = f;
  const { land } = s;
  const canShow = useMemo(() => isLand(id) && landProof(id, land) !== null, [id, land]);
  return (
    <Item verdict={f.couldStop ? "fail" : f.needs ? "warn" : "pass"} title={f.title} looking={showing.on === id} onLook={canShow && isLand(id) ? () => showing.ask(id) : undefined}>
      <div className="space-y-1.5">
        <p>{f.means}</p>
        {f.needs && (
          <p>
            <span className="font-medium text-ink">You’ll need:</span> {f.needs}
          </p>
        )}
        {f.cost && (
          <p>
            <span className="font-medium text-ink">Cost:</span> {f.cost} Put in your own figure under Costs.
          </p>
        )}
        <p className="text-xs">
          From{" "}
          <a href={f.source.url} target="_blank" rel="noreferrer" className="text-blue">
            {f.source.name}
          </a>
        </p>
      </div>
    </Item>
  );
}

/** Opens to say more. The eye beside it shows it on the plan, without having to open it. */
function Item({ verdict, title, figure, looking = false, onLook, children }: { verdict: Verdict; title: string; figure?: ReactNode; looking?: boolean; onLook?: () => void; children: ReactNode }) {
  return (
    <div className="relative">
      <details className="group">
        <summary className={`flex min-h-11 list-none items-center gap-2 [&::-webkit-details-marker]:hidden ${onLook ? "pr-0" : ""}`}>
          <VerdictMark verdict={verdict} />
          <span className="flex-1 font-medium">{title}</span>
          {figure !== undefined && <span className="font-medium">{figure}</span>}
          {onLook && <span className="w-9" />}
          <Icon name="chevron" className="text-ink-2 transition-transform group-open:rotate-180" />
        </summary>
        <div className="pb-3 pl-6 text-ink-2">{children}</div>
      </details>
      {onLook && <IconButton icon="look" label={`Show it on the plan: ${title}`} aria-pressed={looking} className={`absolute! top-1 right-5 text-blue! pointer-coarse:top-0 pointer-coarse:right-4 ${looking ? "bg-blue-soft" : ""}`} onClick={onLook} />}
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
  const met = sorted.filter((c) => c.status === "pass" && !inRows.has(c.id));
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
            <VerdictMark verdict="pass" />
            <span className="flex-1 font-normal">{plural(met.length, rows.length > 0 ? "more rule" : "rule")} met</span>
            <Icon name="chevron" className="text-ink-2 transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-rule pt-1">
            {met.map((c) => (
              <Rule key={c.id} check={c} />
            ))}
          </div>
        </details>
      )}
      {viewOut && <p className="mt-2 text-xs text-ink-2">The view is measured {EYE_BACK_M} m back from the kerb, without crossing anyone else’s land. It doesn’t allow for hedges, walls or dips.</p>}
    </>
  );
}

function Rule({ check }: { check: Site["checks"][number] }) {
  const { title, detail } = getComplianceCopy(check);
  return (
    <div className="flex gap-2 py-1.5">
      <span className="mt-0.5">
        <VerdictMark verdict={check.status} />
      </span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-ink-2">{detail}</p>
      </div>
    </div>
  );
}
