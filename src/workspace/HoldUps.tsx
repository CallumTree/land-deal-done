"use client";

// What could stop or slow a scheme on this land: what the open maps found,
// what they're clear of, and what no map can say. The last two matter as
// much as the first, so nobody takes silence for a clean bill of health.

import type { ReactNode } from "react";
import { EYE_BACK_M, VIEW_NEEDED, type EntranceView } from "@/lib/roads/entranceView";
import { notChecked, TITLES, type Finding } from "@/lib/siteChecks/what";
import { Block, VerdictMark, type Verdict } from "@/ui/controls";
import { Icon } from "@/ui/icons";
import type { Site } from "./useSite";

export function HoldUps({ s }: { s: Site }) {
  const checks = s.landChecks;
  return (
    <Block title="What could hold it up">
      {checks.status === "waiting" && s.place !== null && <p className="working text-ink-2">Checking the open maps</p>}
      {(checks.status === "unavailable" || (checks.status === "waiting" && s.place === null)) && <p className="text-ink-2">The open maps didn’t answer. Reload to try again, and don’t take it that the land is clear.</p>}
      {checks.status === "ok" && (
        <>
          {s.found.length === 0 && checks.failed.length === 0 && <p className="mb-1 text-ink-2">Nothing on the maps we read. The list below is what they can’t show.</p>}
          <div className="divide-y divide-rule">
            {s.found.map((f) => (
              <Item key={f.id} verdict={f.couldStop ? "fail" : f.needs ? "warn" : "pass"} title={f.title}>
                <Said f={f} />
              </Item>
            ))}
            {checks.failed.length > 0 && (
              <Item verdict="warn" title={`${checks.failed.length} ${checks.failed.length === 1 ? "map" : "maps"} didn’t answer`}>
                <p>{checks.failed.map((id) => TITLES[id]).join(", ")}. Reload to try again.</p>
              </Item>
            )}
            {checks.clear.length > 0 && (
              <Item verdict="pass" title={`Clear of ${checks.clear.length} other things`}>
                <p>{checks.clear.map((id) => TITLES[id]).join(", ")}.</p>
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
          </div>
        </>
      )}
    </Block>
  );
}

function Said({ f }: { f: Finding }) {
  return (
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
  );
}

function Item({ verdict, title, children }: { verdict: Verdict; title: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 list-none items-center gap-2.5 [&::-webkit-details-marker]:hidden">
        <VerdictMark verdict={verdict} />
        <span className="flex-1 font-medium">{title}</span>
        <Icon name="chevron" className="text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-3 pl-[1.625rem] text-ink-2">{children}</div>
    </details>
  );
}

/** What a driver pulling out can see, and the speed of road that's enough for. */
export function ViewOut({ view }: { view: EntranceView }) {
  const needed = view.suitsMph === null ? VIEW_NEEDED[0] : null;
  const m = (n: number) => (n >= 80 ? "80 m or more" : `${Math.round(n)} m`);
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5">
        <VerdictMark verdict={view.suitsMph === null ? "fail" : view.suitsMph === 20 ? "warn" : "pass"} />
      </span>
      <p>
        <span className="font-medium">
          Pulling out, you can see {m(view.leftM)} left and {m(view.rightM)} right.
        </span>{" "}
        <span className="text-ink-2">
          {needed ? `Even a ${needed.mph} mph road needs ${needed.m} m each way.` : `That’s enough for traffic doing ${view.suitsMph} mph.`} Measured {EYE_BACK_M} m back from the kerb, without crossing anyone else’s land. We can’t see hedges, walls or dips.
        </span>
      </p>
    </div>
  );
}
