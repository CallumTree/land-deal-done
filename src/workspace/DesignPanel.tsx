"use client";

import { useMemo } from "react";
import { homeName } from "@/copy/homes";
import { getComplianceCopy } from "@/copy/labels";
import { HOUSE_TYPES } from "@/engine/mixPlan";
import { SIZE_TIER_DEFINITIONS, SIZE_TIERS } from "@/engine/sizeTiers";
import type { HouseTypeId } from "@/engine/types";
import { fromPlan, handRoadPaths, MAX_SIDE_ROADS } from "@/lib/handRoads";
import type { MixMode } from "@/lib/siteState";
import { homeColour, mapPalette } from "@/map/palette";
import { RoadsSvg } from "@/map/PlanSvg";
import { EASY_ROAD, type Levels } from "@/engine/levels";
import { oneIn } from "@/lib/ground/slope";
import { measured, type RuleShown } from "@/map/proof";
import { Block, Button, FigureRow, Line, Note, Segments, Stepper, Switch, VerdictMark } from "@/ui/controls";
import { Icon } from "@/ui/icons";
import { gbpShort, plural } from "@/ui/format";
import { useTheme } from "@/ui/theme";
import { SiteFigure } from "./SiteFigure";
import type { Showing } from "./useShowing";
import type { Site } from "./useSite";

/** Where the mix of homes comes from. */
function mixNote(s: Site, mode: MixMode): string {
  if (mode === "council") return "The mix the council’s own evidence says is needed: more 2-beds, no bungalows.";
  if (mode === "picked") return "Set how much of each you want.";
  if (!s.elsewhere) return "The types and sizes built on 2,532 estate homes in Pembrokeshire since 2013.";
  if (!s.builtHere) return `A usual mix. Nobody counts what’s built in ${s.councilName}.`;
  const homes = `the ${s.builtHere.homes.toLocaleString("en-GB")} homes built on estates`;
  return s.builtHere.regional ? `The types in ${homes} across the region from 2014 to 2024. ${s.councilName} has built too few to go by.` : `The types in ${homes} in ${s.councilName} from 2014 to 2024.`;
}

export function DesignPanel({ s, showing, onLeave, onLevels }: { s: Site; showing: Showing; onLeave: () => void; onLevels: () => void }) {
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
            <div className={`mb-3 grid grid-cols-3 gap-2 transition-opacity ${s.optionsAreOld ? "opacity-40" : ""}`}>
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
                  <span className="block text-ink-2">{d.plan ? `${Math.round(d.roadM)} m of road` : "No new road"}</span>
                </button>
              ))}
            </div>
          )}
          {s.streets && (
            <dl className="mb-2">
              <Line label="New road">{s.streets.lengthM.toLocaleString("en-GB")} m</Line>
              <Line label="Ways in">{s.streets.waysIn}</Line>
              <Line label="Dead ends">{s.streets.deadEnds || "None"}</Line>
            </dl>
          )}
          <p className="text-ink-2">
            {s.roadsAreTheirs ? "The roads stay as they are now, whatever else you change." : "Drag any road by its ends to move it, or by its middle to bend it. Let an end go on another road and they join up."}
          </p>
          {s.secondWayIn.possible && !s.roadsAreTheirs && (
            <div className="mt-2">
              <Switch checked={!s.site.oneWayIn} onChange={(v) => s.edit({ oneWayIn: !v })} label="Two ways in" note={s.secondWayIn.through || s.site.oneWayIn ? "Through from one road to another. The council’s highways officer has to agree the second" : s.secondWayIn.used ? "In from two roads. The council’s highways officer has to agree the second" : "Not needed on this design. Used wherever it helps"} />
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {s.roads && s.roads.sideRoads.length < MAX_SIDE_ROADS && (
              <Button
                icon="plus"
                onClick={() => {
                  s.selectRoad(null);
                  s.setAddingSideRoad(true);
                  onLeave();
                }}
              >
                Add a side road
              </Button>
            )}
            {s.site.roadEnd && <Button onClick={s.redesign}>Design it again</Button>}
          </div>
        </Block>
      )}

      <Block title="Homes">
        <Segments
          label="Which homes to build"
          value={mixMode}
          onChange={(mixMode) => s.edit({ mixMode })}
          options={[
            { value: "nearby", label: "Built locally" },
            ...(s.elsewhere ? [] : [{ value: "council" as const, label: "Council’s mix" }]),
            { value: "picked", label: "My own" },
          ]}
        />
        <p className="mt-2 text-ink-2">{mixNote(s, mixMode)}</p>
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
          <Switch checked={garages} onChange={(v) => s.edit({ garages: v })} label="Garages" note="One beside each detached house and bungalow" />
          <FaceRoad s={s} />
        </div>
      </Block>

      {s.homes > 0 && s.levels && (
        <Block title="On the real ground">
          <OnTheGround levels={s.levels} onLook={onLevels} />
        </Block>
      )}

      {s.homes > 0 && (
        <Block title="Schedule of homes">
          <Schedule s={s} />
        </Block>
      )}

      {s.output && (
        <Block title="Rules">
          <Rules s={s} showing={showing} />
        </Block>
      )}
    </>
  );
}

/** On by itself where there's a road to face. Turned on where we can't see one, it takes the user's word for the side the entrance is on. */
function FaceRoad({ s }: { s: Site }) {
  const { known, streets } = s.roadsOutside;
  const { faceRoad } = s.site;
  const note =
    faceRoad === true
      ? "Taking your word that one runs right along the side the entrance is on"
      : streets > 0
        ? "Wherever one runs along the red line. Turn it off if it’s a main road"
        : known
          ? "None runs along the red line. Turn it on if one will, right along the side the entrance is on"
          : "Turn it on if one runs right along the side the entrance is on";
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
        {levels.roads.length > 0 && <Line label="Steepest road">{levels.steepest < 0.01 ? "Level" : oneIn(levels.steepest)}</Line>}
        <Line label="Floors step down by">{(Math.max(...floors) - Math.min(...floors)).toFixed(1)} m</Line>
        <Line label="Retaining walls">{levels.wallM2 < 5 ? "None needed" : `${n(levels.wallM2)} m², up to ${tallest.toFixed(1)} m high`}</Line>
        <Line label="Earth to move">{n(Math.min(levels.cutM3, levels.fillM3))} m³</Line>
        <Line label={spare >= 0 ? "Earth to take away" : "Earth to bring in"}>{n(Math.abs(spare))} m³</Line>
      </dl>
      <p className="mt-2 text-ink-2">
        Roads stay under 1 in 12, and so do drives and gardens. {levels.steepest > EASY_ROAD ? "Some councils want 1 in 20, so ask yours." : ""} Worked out from heights measured by air, so have the land surveyed before anyone prices it.
      </p>
      <div className="mt-3">
        <Button onClick={onLook}>See the levels</Button>
      </div>
    </>
  );
}

/** The count, set against what councils here have actually approved. */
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
  const usual = s.usualRange;
  const dph = s.homes / s.areaHa;
  const top = Math.max(45, dph * 1.12, (usual?.high ?? 0) * 1.05);
  const pct = (v: number) => `${(v / top) * 100}%`;
  // On steep land far more can fit than are worth building, so "fit" would be the wrong word for this many.
  const most = s.optionsAreOld ? 0 : Math.max(0, ...s.options.filter((o) => !o.showing).map((o) => o.homes));
  const worthLess = most > s.homes * 1.25;
  const compared =
    worthLess
      ? `${most} would fit, but the extra ones cost more than they’d make.`
      : !usual
      ? null
      : s.homes > usual.homesHigh * 1.05
      ? "Expect to lose some of these in planning."
      : s.homes > usual.homesHigh
        ? "This is just over that."
        : s.homes < usual.homesLow
          ? "There may be room for more."
          : "This is in that range.";
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <p>
          <span className="wide text-4xl leading-none font-bold"><SiteFigure s={s} value={s.homes} /></span> <span className="text-base font-medium">{worthLess ? "homes worth building" : "homes fit"}</span>
        </p>
        <p className="text-ink-2">{Math.round(dph)} per hectare</p>
      </div>
      {usual && usual.low < usual.high && (
        <>
          <div className="relative mt-5 mb-1.5 h-2 rounded-full bg-well shadow-[inset_0_0_0_1px_var(--rule)]" aria-hidden>
            <span className="absolute inset-y-0 rounded-full bg-pass/45" style={{ left: pct(usual.low), width: pct(usual.high - usual.low) }} />
            <span className="absolute -top-1.5 h-5 w-1 -translate-x-1/2 rounded-full bg-ink outline-2 outline-sheet" style={{ left: pct(dph) }} />
          </div>
          <div className="relative h-5 text-ink-2" aria-hidden>
            <span className="absolute -translate-x-1/2" style={{ left: pct(usual.low) }}>{usual.low}</span>
            <span className="absolute -translate-x-1/2" style={{ left: pct(usual.high) }}>{usual.high}</span>
          </div>
        </>
      )}
      {(usual || compared) && (
        <p className="mt-2">
          {usual && (
            <>
              <strong className="font-semibold">{usual.homesLow < usual.homesHigh ? `${usual.homesLow} to ${usual.homesHigh}` : `About ${usual.homesLow}`}</strong>{" "}
              {usual.schemes === null ? `is usual on land this size in ${s.councilName}, going by what the government counts on.` : `is what’s been approved on land this size, going by ${usual.schemes} schemes in Pembrokeshire.`}{" "}
            </>
          )}
          {compared}
        </p>
      )}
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
      {s.openPercent !== null && <p className="mt-2 text-ink-2">{Math.round(s.openPercent)}% of the site is left open, greens and kept-clear land included.</p>}
    </>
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
  const { layout } = s;
  const site = s.site.boundary;
  const rows = useMemo(() => (layout ? measured(layout, site) : []), [layout, site]);
  const order = { fail: 0, warn: 1, pass: 2 };
  const sorted = [...s.checks].sort((a, b) => order[a.status] - order[b.status]);
  const loud = sorted.filter((c) => c.status !== "pass");
  const inRows = new Set(rows.flatMap((r) => BEHIND[r.id]));
  const met = sorted.filter((c) => c.status === "pass" && !inRows.has(c.id));
  const verdictOf = (ids: string[]) => sorted.find((c) => ids.includes(c.id))?.status ?? "pass";
  return (
    <>
      {loud.map((c) => (
        <Rule key={c.id} check={c} />
      ))}
      {rows.map((r) => (
        <FigureRow key={r.id} title={r.title} figure={r.figure} verdict={verdictOf(BEHIND[r.id])} looking={showing.on === r.id} onLook={() => showing.ask(r.id)} />
      ))}
      <details className="group">
        <summary className="flex min-h-9 list-none items-center gap-2.5 font-medium [&::-webkit-details-marker]:hidden">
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
    </>
  );
}

function Rule({ check }: { check: Site["checks"][number] }) {
  const { title, detail } = getComplianceCopy(check);
  return (
    <div className="flex gap-2.5 py-1.5">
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
