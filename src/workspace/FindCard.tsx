// What was tapped, what's known about it, and the one button that turns it
// into a site.

import { Button, IconButton } from "@/ui/controls";
import type { Find } from "./useFind";

export function FindCard({ find }: { find: Find }) {
  const { picked, letGo } = find;
  if (!picked) return null;
  const { name, set, says, take, draw, edge } = picked;
  return (
    <section aria-label="Land you tapped" className="absolute inset-x-3 bottom-[calc(var(--sheet-low)+4.5rem)] z-10 mx-auto max-w-md rounded-lg border border-rule bg-sheet p-4 shadow-lift md:bottom-8">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-semibold">{name}</h2>
        <IconButton icon="close" label="Let go of this land" className="-mt-2 -mr-2" onClick={letGo} />
      </div>
      <div role="status" className="text-ink-2">
        {says.map((t) => (
          <p key={t}>{t}</p>
        ))}
        {edge === "looking" && <p className="working">Finding its edge</p>}
        {set && (
          <p>
            <a href={set.plan.url} target="_blank" rel="noreferrer" className="font-medium text-blue">
              {set.plan.plan}, {set.plan.year}
            </a>
            {set.plan.draft && ". Still a draft, so it could change"}
          </p>
        )}
      </div>
      {picked.rings && !set && <p className="mt-1 text-xs text-ink-2">Edge from HM Land Registry, © Crown copyright 2026. It’s only roughly where the boundary is.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {take && (
          <Button kind="primary" onClick={take}>
            Design this land
          </Button>
        )}
        <Button kind={take || edge === "looking" ? "plain" : "primary"} onClick={draw}>
          {picked.rings ? "Draw part of it" : "Draw round it"}
        </Button>
      </div>
    </section>
  );
}
