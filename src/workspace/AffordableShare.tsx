"use client";

// What the council asks for in affordable homes, part by part, where it isn't
// the same everywhere. One tap, and the land value follows.

import { useState } from "react";
import { percentFor } from "@/rules/councilAsks";
import { chooseByArrows } from "@/ui/arrowKeys";
import { Block, NumberField } from "@/ui/controls";
import type { Site } from "./useSite";

export function AffordableShare({ s }: { s: Site }) {
  const { asks, ours } = s.asks!;
  const { affordablePercent } = s.site.money;
  const [picked, setPicked] = useState<number | null>(null);
  const shares = asks.map((a) => percentFor(a, s.homes));
  // Two parts can ask for the same share: the one tapped is the one marked.
  const on = affordablePercent === null ? asks.findIndex((a) => a === ours) : picked !== null && shares[picked] === affordablePercent ? picked : shares.indexOf(affordablePercent);
  return (
    <Block title={s.needs === "affordable" ? `Which part of ${s.councilName}?` : "Affordable homes"}>
      <div role="radiogroup" onKeyDown={chooseByArrows} aria-label={`Affordable homes in ${s.councilName}`} className="divide-y divide-rule border-y border-rule">
        {asks.map((a, i) => (
          <button
            key={a.where}
            type="button"
            role="radio"
            aria-checked={i === on}
            tabIndex={i === Math.max(0, on) ? 0 : -1}
            onClick={() => {
              setPicked(i);
              s.setMoney({ affordablePercent: a === ours ? null : shares[i] });
            }}
            className="flex min-h-10 w-full items-center gap-3 py-2 text-left pointer-coarse:min-h-11"
          >
            <span aria-hidden className={`size-4 shrink-0 rounded-full border ${i === on ? "border-[5px] border-blue" : "border-edge"}`} />
            <span className="flex-1">{a.where}</span>
            <span className="font-medium">{shares[i]}%</span>
          </button>
        ))}
      </div>
      <NumberField label={s.asks!.partial ? "Somewhere else" : "Your own"} suffix="%" value={on === -1 ? affordablePercent : null} fallback={null} min={0} max={100} onCommit={(v) => s.setMoney({ affordablePercent: v })} />
    </Block>
  );
}
