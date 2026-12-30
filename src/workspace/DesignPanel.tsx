"use client";

import { homeName } from "@/copy/homes";
import { HOUSE_TYPES } from "@/engine/mixPlan";
import { SIZE_TIER_DEFINITIONS, SIZE_TIERS } from "@/engine/sizeTiers";
import type { HouseTypeId } from "@/engine/types";
import { fromPlan, handRoadPaths } from "@/lib/handRoads";
import { homesSaid } from "@/lib/find/land";
import { homeColour, mapPalette } from "@/map/palette";
import { RoadsSvg } from "@/map/PlanSvg";
import { EASY_ROAD, type Levels } from "@/engine/levels";
import { oneIn } from "@/lib/ground/slope";
import { Block, Button, Line, Note, Segments, Stepper, Switch } from "@/ui/controls";
import { gbpShort } from "@/ui/format";
import { useTheme } from "@/ui/theme";
import type { Site } from "./useSite";

/** What our own mix really is. Some councils have built too little to have one. */
const mixName = (s: Site) => (!s.elsewhere || s.builtHere?.regional === false ? "Built locally" : s.builtHere ? "Built in the region" : "Usual mix");

export function DesignPanel({ s, onLeave, onLevels }: { s: Site; onLeave: () => void; onLevels: () => void }) {
  const palette = mapPalette(useTheme());
  const { sizeMix, bungalows, garages } = s.site;
  // Only Pembrokeshire's own evidence says what mix is needed.
  const mixMode = s.elsewhere && s.site.mixMode === "council" ? "nearby" : s.site.mixMode;
  const parts = SIZE_TIERS.reduce((sum, t) => sum + (sizeMix[t] ?? 0), 0) + bungalows;
  const share = (n: number) => (parts > 0 ? `${Math.round((n / parts) * 100)}%` : "0%");

  return (
    <>
      <Block>
        <HowMany s={s} />
        {s.metrics?.mixNote && s.homes > 0 && (
          <div className="mt-3">
            <Note>{s.metrics.mixNote}</Note>
          </div>
        )}
      </Block>

      {s.homes > 0 && (
        <Block title={s.roadsAreTheirs ? "Your roads" : s.options.length > 1 ? "Designs" : "Roads"} aside={s.isImproving && <span className="working text-ink-2">Trying for better</span>}>
          {s.options.length > 1 && (
            <div className={`mb-3 grid ${s.options.length === 4 ? "grid-cols-2" : "grid-cols-3"} gap-2 transition-opacity ${s.optionsAreOld ? "opacity-40" : ""}`}>
              {s.options.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  aria-pressed={d.showing}
                  disabled={s.optionsAreOld}
                  onClick={() => s.chooseDesign(d)}
                  className={`rounded-md border p-2 text-left transition-colors ${d.showing ? "border-blue bg-blue-soft" : "border-rule enabled:hover:border-edge"}`}
                >
                  <RoadsSvg boundary={d.boundary} roads={d.plan ? handRoadPaths(fromPlan(d.entrance, d.plan)) : []} palette={palette} className="mb-2 h-16 w-full" />
                  <span className="block leading-tight font-medium">{d.label}</span>
                  <span className="block text-ink-2">{d.homes} homes</span>
                  <span className="block text-ink-2">{d.plan ? `${Math.round(d.roadM)} m road` : "No new road"}</span>
                </button>
              ))}
            </div>
          )}
          {s.streets && (
            <dl className="mb-2">
              {s.options.length < 2 && <Line label="New road">{s.streets.lengthM.toLocaleString("en-GB")} m</Line>}
              <Line label="Ways in" note={s.streets.waysIn === 2 && "The council has to agree the second"}>{s.streets.waysIn}</Line>
              <Line label="Dead ends">{s.streets.deadEnds || "None"}</Line>
            </dl>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {/* On a phone it's on the map instead, where the road goes. */}
            {s.canAddRoad && (
              <Button
                icon="plus"
                className="max-md:hidden"
                onClick={() => {
                  s.selectRoad(null);
                  s.setAddingSideRoad(true);
                  onLeave();
                }}
              >
                Add a road
              </Button>
            )}
            {(s.finishing?.canStart || s.finishing?.isWorking) && (
              <Button onClick={s.finishing.start} disabled={s.finishing.isWorking}>
                {s.finishing.isWorking ? <span className="working">Finishing</span> : "Finish it for me"}
              </Button>
            )}
            {s.site.roadEnd && <Button onClick={s.redesign}>Design it again</Button>}
          </div>
          {s.finishing?.note && <p className="mt-2 text-ink-2">{s.finishing.note}.</p>}
        </Block>
      )}

      <Block title="Homes">
        <Segments
          label="Which homes to build"
          value={mixMode}
          onChange={(mixMode) => s.edit({ mixMode })}
          options={[
            { value: "nearby", label: mixName(s) },
            ...(s.elsewhere ? [] : [{ value: "council" as const, label: "Council’s mix" }]),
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
        <div className="mt-2">
          <Switch checked={garages} onChange={(v) => s.edit({ garages: v })} label="Garages for detached homes" />
          <FaceRoad s={s} />
        </div>
      </Block>

      {s.homes > 0 && s.levels && (
        <Block title="Ground">
          <OnTheGround levels={s.levels} onLook={onLevels} />
        </Block>
      )}

      {s.homes > 0 && (
        <Block title="Schedule of homes">
          <Schedule s={s} />
        </Block>
      )}
    </>
  );
}

/** On by itself where there's a road to face. Turned on where we can't see one, it takes the user's word for the side the entrance is on. */
function FaceRoad({ s }: { s: Site }) {
  const { known, streets } = s.roadsOutside;
  const { faceRoad } = s.site;
  // Only worth a word when it isn't off the map.
  const note = faceRoad === true && streets === 0 ? "Taking your word that there is one" : streets > 0 ? undefined : known ? "None runs along the red line" : "We can’t see one";
  return <Switch checked={faceRoad ?? streets > 0} onChange={(v) => s.edit({ faceRoad: v ? (streets > 0 ? null : true) : streets > 0 ? false : null })} label="Homes can face the road outside" note={note} />;
}

/** What the slope means for this design, in the few figures a builder would ask for first. */
function OnTheGround({ levels, onLook }: { levels: Levels; onLook: () => void }) {
  const floors = levels.homes.map((h) => h.floor);
  const tallest = Math.max(0, ...levels.walls.map((w) => w.tallestM));
  const spare = levels.cutM3 - levels.fillM3;
  const n = (v: number) => (Math.round(v / 10) * 10).toLocaleString("en-GB");
  return (
    <>
      <dl>
        {levels.roads.length > 0 && <Line label="Steepest road" note={levels.steepest > EASY_ROAD && "Some councils want 1 in 20"}>{levels.steepest < 0.01 ? "Level" : oneIn(levels.steepest)}</Line>}
        <Line label="Floors step down by">{(Math.max(...floors) - Math.min(...floors)).toFixed(1)} m</Line>
        <Line label="Retaining walls">{levels.wallM2 < 5 ? "None needed" : `${n(levels.wallM2)} m², up to ${tallest.toFixed(1)} m high`}</Line>
        <Line label="Earth to move">{n(Math.min(levels.cutM3, levels.fillM3))} m³</Line>
        <Line label={spare >= 0 ? "Earth to take away" : "Earth to bring in"}>{n(Math.abs(spare))} m³</Line>
      </dl>
      <div className="mt-3">
        <Button onClick={onLook}>See the levels</Button>
      </div>
    </>
  );
}

/** What the count in the headline is worth, set against what councils here have actually approved. */
function HowMany({ s }: { s: Site }) {
  if (!s.output && !s.error) return <p className="working text-ink-2">Designing roads and homes</p>;
  if (s.error)
    return (
      <>
        <Note kind="fail" role="alert">The design didn’t finish.</Note>
        <div className="mt-3">
          <Button onClick={s.retry}>Try again</Button>
        </div>
      </>
    );
  if (s.homes === 0) return <Note kind={s.roadProblem ? "fail" : "warn"} role="alert">{s.noHomesReason}</Note>;
  // What the council expects on this very land says more than what's usual on land its size.
  const planned = s.setAside?.homes ?? null;
  const [least, mostPlanned] = Array.isArray(planned) ? planned : [planned ?? 0, planned ?? 0];
  const usual = planned === null ? s.usualRange : null;
  const dph = s.homes / s.areaHa;
  const top = Math.max(45, dph * 1.12, (usual?.high ?? 0) * 1.05);
  const pct = (v: number) => `${(v / top) * 100}%`;
  // On steep land far more can fit than are worth building, so "fit" would be the wrong word for this many.
  const most = s.optionsAreOld ? 0 : Math.max(0, ...s.options.filter((o) => !o.showing).map((o) => o.homes));
  const worthLess = most > s.homes * 1.25;
  // The figures beside each other already say when it's about right. Only what to expect from it is worth a sentence.
  const [low, high] = planned !== null ? [least * 0.9, mostPlanned * 1.1] : usual ? [usual.homesLow, usual.homesHigh * 1.05] : [0, Infinity];
  const compared = worthLess ? `${most} would fit, but the extra ones cost more than they’d make.` : s.homes > high ? "Expect to lose some in planning." : s.homes < low ? "There may be room for more." : null;
  return (
    <>
      <dl>
        <Line label="Homes per hectare">{Math.round(dph)}</Line>
        {(planned !== null || usual) && (
          <Line label={planned !== null ? `The council’s ${s.setAside!.plan.draft ? "draft plan" : "plan"}` : usual!.schemes === null ? `Usual in ${s.councilName}` : `Going by ${usual!.schemes} schemes nearby`}>
            {planned !== null ? homesSaid(planned) : usual!.homesLow < usual!.homesHigh ? `${usual!.homesLow} to ${usual!.homesHigh} homes` : `${usual!.homesLow} homes`}
          </Line>
        )}
      </dl>
      {usual && usual.low < usual.high && (
          <div className="relative mt-3 mb-4 h-2 rounded-full bg-well shadow-[inset_0_0_0_1px_var(--rule)]" aria-hidden>
            <span className="absolute inset-y-0 rounded-full bg-pass/45" style={{ left: pct(usual.low), width: pct(usual.high - usual.low) }} />
            <span className="absolute -top-1.5 h-5 w-1 -translate-x-1/2 rounded-full bg-ink outline-2 outline-sheet" style={{ left: pct(dph) }} />
          </div>
      )}
      {compared && <p className="mt-2">{compared}</p>}
    </>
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

export function Swatch({ colour }: { colour: string }) {
  return <span className="size-3.5 shrink-0 rounded-[3px] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.25)]" style={{ background: colour }} aria-hidden />;
}

export function scheduleOf(s: Site) {
  const plots = s.output?.layout.plots ?? [];
  return HOUSE_TYPES.map((type: HouseTypeId) => {
    const of = plots.filter((p) => p.houseType === type);
    return { type, count: of.length, size: of[0]?.giaM2 ?? 0, garages: of.filter((p) => p.garageBng).length };
  }).filter((r) => r.count > 0);
}

function Schedule({ s }: { s: Site }) {
  const palette = mapPalette(useTheme());
  const rows = scheduleOf(s);
  return (
    <>
      <table className="w-full">
        <thead className="text-left text-ink-2">
          <tr className="border-b border-rule [&>th]:pb-1.5 [&>th]:font-normal">
            <th scope="col">Type</th>
            <th scope="col" className="text-right">Homes</th>
            <th scope="col" className="text-right">Size</th>
            {s.needs !== "price" && <th scope="col" className="text-right">Sells for</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {rows.map((r) => (
            <tr key={r.type} className="[&>td]:py-1.5">
              <td>
                <span className="flex items-center gap-2.5 font-medium">
                  <Swatch colour={homeColour(palette, r.type)} />
                  {homeName(r.type)}
                </span>
              </td>
              <td className="text-right font-medium">{r.count}</td>
              <td className="text-right text-ink-2">{Math.round(r.size)} m²</td>
              {s.needs !== "price" && <td className="text-right">{gbpShort(s.metrics?.priceEach[r.type] ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-edge font-semibold [&>td]:pt-2">
            <td>Total</td>
            <td className="text-right">{s.homes}</td>
            <td className="text-right">{Math.round(s.metrics?.totalGiaM2 ?? 0).toLocaleString("en-GB")} m²</td>
            {s.needs !== "price" && <td />}
          </tr>
        </tfoot>
      </table>
    </>
  );
}
