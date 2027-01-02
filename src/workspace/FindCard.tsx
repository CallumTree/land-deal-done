// What was tapped, what's known about it, and the one button that turns it
// into a site.

import { Button, IconButton } from "@/ui/controls";
import type { Find } from "./useFind";

export function FindCard({ find }: { find: Find }) {
  const { picked, letGo } = find;
  if (!picked) return null;
  const { name, set, listed, plan, says, take, draw, edge } = picked;
  return (
    <section aria-label="Land you tapped" className="absolute inset-x-3 bottom-[calc(var(--sheet-low)+4.5rem)] z-10 mx-auto max-w-md rounded-lg border border-rule bg-sheet p-4 shadow-lift beside:bottom-8 short:bottom-5 short:p-3">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-semibold">{name}</h2>
        <IconButton icon="close" label="Let go of this land" className="-mt-2 -mr-2" onClick={letGo} />
      </div>
      <div className="text-ink-2">
        {says.map((t) => (
          <p key={t}>{t}</p>
        ))}
        {edge === "looking" && <p>Finding its edge</p>}
        {plan && (
          <p>
            <a href={plan.url} target="_blank" rel="noreferrer" className="inline-block py-0.5 font-medium text-blue">
              {plan.plan}, {plan.year}
            </a>
            {plan.draft && ", draft"}
          </p>
        )}
      </div>
      {listed && <p className="mt-1 text-xs text-ink-2">We placed this pin ourselves. Check it’s the right field.</p>}
      {picked.rings && !set && <p className="mt-1 text-xs text-ink-2">Rough edge, from HM Land Registry. © Crown copyright 2026.</p>}
      {(take || draw) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {take && (
            <Button kind="primary" onClick={take}>
              Design this land
            </Button>
          )}
          {draw && (
            <Button kind={take || edge === "looking" ? "plain" : "primary"} onClick={draw}>
              {picked.rings ? "Draw part of it" : "Draw round it"}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
