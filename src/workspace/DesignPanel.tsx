"use client";

import { SIZE_TIER_DEFINITIONS, SIZE_TIERS } from "@/engine/sizeTiers";
import { mapPalette } from "@/map/palette";
import { chooseByArrows } from "@/ui/arrowKeys";
import { Block, Button, Note, Segments, Stepper, Swatch, Switch } from "@/ui/controls";
import { useTheme } from "@/ui/theme";
import type { Site } from "./useSite";

/** What our own mix really is. Some councils have built too little to have one. */
const mixName = (s: Site) => (!s.elsewhere || s.builtHere?.regional === false ? "Built locally" : s.builtHere ? "Built in the region" : "Usual mix");

/** Three things to settle: how many homes, which ones, and where the roads go. The roads are on the map. */
export function DesignPanel({ s }: { s: Site }) {
  const { mixMode, sizeMix, bungalows, garages } = s.site;
  const palette = mapPalette(useTheme());
  const parts = SIZE_TIERS.reduce((sum, t) => sum + (sizeMix[t] ?? 0), 0) + bungalows;
  const share = (n: number) => (parts > 0 ? `${Math.round((n / parts) * 100)}%` : "0%");

  return (
    <>
      <HowMany s={s} />
      <Block title="Homes">
        <Segments
          label="Which homes to build"
          value={mixMode}
          onChange={(mixMode) => s.edit({ mixMode })}
          options={[
            { value: "nearby", label: mixName(s) },
            { value: "picked", label: "My own" },
          ]}
        />
        {mixMode === "picked" && (
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {SIZE_TIERS.map((tier) => {
              const { bedrooms } = SIZE_TIER_DEFINITIONS[tier];
              const n = sizeMix[tier] ?? 0;
              return (
                <MixRow key={tier} colour={palette.homes[bedrooms as 2 | 3 | 4 | 5]} label={`${bedrooms}-bed`} share={share(n)}>
                  <Stepper label={`${bedrooms}-bed homes`} value={n} onChange={(v) => s.edit({ sizeMix: { ...sizeMix, [tier]: v } })} />
                </MixRow>
              );
            })}
            <MixRow colour={palette.homes.bungalow} label="Bungalow" share={share(bungalows)}>
              <Stepper label="bungalows" value={bungalows} onChange={(v) => s.edit({ bungalows: v })} />
            </MixRow>
          </ul>
        )}
        {mixMode === "picked" && parts === 0 && <p className="mt-2 text-warn">Nothing picked, so this shows the usual mix.</p>}
        {/* A site can have been saved with them on, and there has to be a way to turn them off. */}
        {(mixMode === "picked" || garages) && (
          <div className="mt-2">
            <Switch checked={garages} onChange={(v) => s.edit({ garages: v })} label="Garages for detached homes" />
          </div>
        )}
      </Block>
    </>
  );
}

/** The designs to choose between, and only what could cost somebody money about the one on screen. */
function HowMany({ s }: { s: Site }) {
  if (!s.output && !s.error) return <Block><p className="text-ink-2">Designing roads and homes</p></Block>;
  if (s.error)
    return (
      <Block>
        <Note kind="fail" role="alert">The design didn’t finish.</Note>
        <div className="mt-3">
          <Button onClick={s.retry}>Try again</Button>
        </div>
      </Block>
    );
  if (s.homes === 0) return <Block><Note kind={s.roadProblem ? "fail" : "warn"} role="alert">{s.noHomesReason}</Note></Block>;
  // What the council expects on this very land says more than what's usual on land its size.
  const planned = s.setAside?.homes ?? null;
  const most = planned !== null ? (Array.isArray(planned) ? planned[1] : planned) * 1.1 : (s.usualRange?.homesHigh ?? Infinity) * 1.05;
  const isShort = s.choices.some((c) => c.showing && c.homes !== null && s.homes < c.homes) && !s.isImproving;
  const say = [isShort && `Only ${s.homes} fit with these homes.`, s.homes > most && "Expect to lose some in planning.", s.roads?.second && "The council must agree the second way in."].filter(Boolean);
  const { mixNote } = s.metrics!;
  // With nothing to choose between and nothing to say, there's nothing here.
  const isChoice = s.choices.length > 1 || s.roadsAreTheirs;
  if (!isChoice && say.length === 0 && !mixNote) return null;
  return (
    <Block>
      {isChoice && <Choices s={s} />}
      {mixNote && (
        <div className={isChoice ? "mt-3" : ""}>
          <Note>{mixNote}</Note>
        </div>
      )}
      {say.length > 0 && <p className={isChoice || mixNote ? "mt-3" : ""}>{say.join(" ")}</p>}
    </Block>
  );
}

function Choices({ s }: { s: Site }) {
  const isOne = s.choices.some((c) => c.showing);
  return (
    <div role="radiogroup" aria-label="How many homes" onKeyDown={chooseByArrows} className={`grid auto-cols-fr grid-flow-col gap-2 ${s.choicesAreOld ? "opacity-40" : ""}`}>
      {s.choices.map((c, i) => (
        <button
          key={c.label}
          type="button"
          role="radio"
          aria-checked={c.showing}
          tabIndex={c.showing || (!isOne && i === 0) ? 0 : -1}
          disabled={s.choicesAreOld}
          onClick={c.pick}
          className={`min-h-16 rounded-md border px-2 py-2 text-left ${c.showing ? "border-blue bg-blue-soft" : "border-rule enabled:hover:border-edge"}`}
        >
          <span className="block leading-tight">{c.label}</span>
          {c.homes !== null && <span className="wide block text-lg leading-tight font-bold">{c.homes}</span>}
        </button>
      ))}
    </div>
  );
}

function MixRow({ colour, label, share, children }: { colour: string; label: string; share: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <Swatch colour={colour} />
      <span className="flex-1 font-medium">{label}</span>
      <span className="text-ink-2">{share}</span>
      {children}
    </li>
  );
}
