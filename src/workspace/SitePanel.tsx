"use client";

import { useEffect, useState } from "react";
import { EXAMPLE_SITES } from "@/lib/examples";
import { aboutLand, homesSaid } from "@/lib/find/land";
import { floodZoneLabel, isNoHomes, openZoneWarning } from "@/lib/siteLayers/floodPolicy";
import { mapPalette } from "@/map/palette";
import { RoadsSvg } from "@/map/PlanSvg";
import { Block, Button, IconButton, Line, Note, Switch } from "@/ui/controls";
import { acres, hectares } from "@/ui/format";
import { useTheme } from "@/ui/theme";
import { oneIn } from "@/lib/ground/slope";
import { CLEAR_M, PIPE_NAME, pipeLengthM } from "@/lib/pipes";
import { PlaceSearch } from "./PlaceSearch";
import type { Site } from "./useSite";

/** `onFound`: a place was searched for and the map is on its way there. */
export function SitePanel({ s, onLeave, onFound }: { s: Site; onLeave: () => void; onFound: () => void }) {
  return s.hasSite ? <TheLand s={s} onLeave={onLeave} /> : <Start s={s} onLeave={onLeave} onFound={onFound} />;
}

function Start({ s, onLeave, onFound }: { s: Site; onLeave: () => void; onFound: () => void }) {
  const palette = mapPalette(useTheme());
  return (
    <>
      <Block>
        <h2 className="wide mb-3 text-xl font-bold">Find your land</h2>
        <PlaceSearch
          onFound={(v) => {
            s.show(v);
            onLeave();
            onFound();
          }}
        />
        <ul className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1.5 text-ink-2">
          <KeyTo mark={<span className="block size-3.5 rounded-[3px] border-2 border-blue bg-blue/20" />}>Set aside for homes</KeyTo>
          <KeyTo mark={<span className="block size-3 rounded-full bg-blue" />}>Set aside, no outline yet</KeyTo>
          <KeyTo mark={<span className="block size-3 rounded-full border-2 border-blue" />}>Brownfield</KeyTo>
        </ul>
      </Block>
      <Block title="Examples">
        <ul className="-mx-2">
          {EXAMPLE_SITES.map((e) => (
            <li key={e.name}>
              <button
                type="button"
                onClick={() => {
                  s.open(e);
                  onLeave();
                }}
                className="flex w-full items-center gap-4 rounded-md p-2 text-left hover:bg-well"
              >
                <RoadsSvg boundary={e.boundary} roads={[]} palette={palette} className="h-12 w-14 shrink-0" />
                <span>
                  <span className="block font-medium">
                    {e.name}, {e.place}
                  </span>
                  <span className="block text-ink-2">{e.approvedHomes} homes approved</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Block>
      <Credits>
        <Plans />
      </Credits>
    </>
  );
}

function KeyTo({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden>{mark}</span>
      {children}
    </li>
  );
}

/** Whose maps these are. The licences say it has to be here. Nobody needs it to find land, so it's folded away. */
function Credits({ children }: { children: React.ReactNode }) {
  return (
    <Block>
      <details>
        <summary className="py-1 text-ink-2">Map credits</summary>
        <div className="mt-2 space-y-2 text-xs text-ink-2">{children}</div>
      </details>
    </Block>
  );
}

function Plans() {
  const [about, setAbout] = useState<Awaited<ReturnType<typeof aboutLand>> | null>(null);
  useEffect(() => {
    aboutLand().then(setAbout, () => {});
  }, []);
  return (
    <>
      {about && (
        <ul>
          {about.plans.map((p) => (
            <li key={p.plan}>
              <a href={p.url} target="_blank" rel="noreferrer" className="text-blue">
                {p.plan}
              </a>
              , {p.draft ? "draft" : p.year}
            </li>
          ))}
        </ul>
      )}
      <p>
        Edges of other land: This information is subject to Crown copyright and database rights 2026 and is reproduced with the permission of HM Land Registry. The polygons (including the associated geometry, namely x, y co-ordinates) are subject to Crown copyright and
        database rights 2026 Ordnance Survey 100026316.{" "}
        <a href="https://use-land-property-data.service.gov.uk/datasets/inspire/#conditions" target="_blank" rel="noreferrer" className="text-blue">
          Conditions
        </a>
      </p>
    </>
  );
}

function TheLand({ s, onLeave }: { s: Site; onLeave: () => void }) {
  const layers = s.siteLayers;
  const { restrictions, pipes, floodOverrides } = s.site;
  return (
    <>
      <Block
        title="The land"
        aside={
          <Button
            kind="quiet"
            className="-mr-3"
            onClick={() => {
              s.findOther();
              onLeave();
            }}
          >
            Find other land
          </Button>
        }
      >
        <dl>
          <Line label="Size">
            {hectares(s.areaM2)} ha <span className="font-normal text-ink-2">({acres(s.areaM2)} acres)</span>
          </Line>
          {s.place && <Line label="Council">{s.place.council}</Line>}
          {s.setAside && !s.setAside.plan.unknown && (
            <Line
              label="Set aside for"
              note={
                <a href={s.setAside.plan.url} target="_blank" rel="noreferrer" className="text-blue">
                  {s.setAside.plan.draft ? "Draft plan" : "Plan"}, {s.setAside.plan.year}
                </a>
              }
            >
              {homesSaid(s.setAside.homes) ?? "Homes"}
            </Line>
          )}
          {s.slope && (
            <>
              <Line label="Fall across the site">{(s.slope.high.z - s.slope.low.z).toFixed(1)} m</Line>
              <Line label="Typical slope">{sentence(oneIn(s.slope.typical))}</Line>
            </>
          )}
          {layers.status === "ok" && <Line label="In a flood zone">{layers.flood.anyPct < 0.5 ? "None" : `${Math.round(layers.flood.anyPct)}%`}</Line>}
          <Line label="Way in">Drag the blue dot</Line>
        </dl>
        {s.heights.status === "waiting" && s.nation !== null && <p className="working mt-1 text-ink-2">Measuring the ground</p>}
        {s.heights.status === "unavailable" && (
          <p className="mt-1 text-ink-2">
            {s.heights.reason === "too-large" ? "Too big for us to measure its ground" : s.heights.reason === "outside-coverage" ? "No ground heights here" : "The ground heights didn’t load"}, so it’s drawn as if flat.{s.heights.reason === "upstream-failed" && " Reload to try again."}
          </p>
        )}
        {(layers.status === "unavailable" || s.nation === "S") && (
          <p className="mt-1 text-ink-2">{layers.status === "unavailable" ? "The flood map didn’t load. Reload to try again." : "We can’t check flooding in Scotland yet."}</p>
        )}
        {s.roadsOutside.wayInGapM !== null && (
          <div className="mt-2">
            <Note kind="warn">
              {s.roadsOutside.wayInGapM > 200 ? "No road near the way in." : `The way in is ${Math.round(s.roadsOutside.wayInGapM)} m short of a road.`} Move it, or get the right to cross.
            </Note>
          </div>
        )}
        {s.tooBigToTrust && (
          <div className="mt-2">
            <Note kind="warn">Over 5 ha, so treat this as a first look.</Note>
          </div>
        )}
      </Block>

      {s.floodZones.length > 0 && (
        <Block title="Keep homes off flood land">
          {s.floodZones.map((z) => {
            const off = isNoHomes(z, floodOverrides);
            return (
              <Switch
                key={z.id}
                checked={off}
                onChange={(v) => s.setFloodZone(z.id, v)}
                label={floodZoneLabel(z).replace(" · ", ", ").replace("Zone", "zone")}
                note={off ? `${Math.max(1, Math.round(z.percent))}% of the site` : openZoneWarning(z, s.nation)}
              />
            );
          })}
        </Block>
      )}

      <Block title="Mark what to keep clear">
        {restrictions.length + pipes.length > 0 && (
          <ul className="mb-3 divide-y divide-rule border-y border-rule">
            {restrictions.map((z, i) => (
              <li key={i} className="flex items-center justify-between">
                <span>
                  <span className="font-medium">{z.label}</span>
                  <span className="text-ink-2">, {Math.round(polygonArea(z.polygon)).toLocaleString("en-GB")} m²</span>
                </span>
                <IconButton icon="bin" label={`Remove: ${z.label}`} className="-mr-2" onClick={() => s.removeZone(i)} />
              </li>
            ))}
            {pipes.map((p, i) => (
              <li key={`pipe ${i}`} className="flex items-center justify-between">
                <span>
                  <span className="font-medium">{PIPE_NAME[p.kind]}</span>
                  <span className="text-ink-2">, {Math.round(pipeLengthM(p))} m, homes {CLEAR_M[p.kind]} m away</span>
                </span>
                <IconButton icon="bin" label={`Remove: ${PIPE_NAME[p.kind]}`} className="-mr-2" onClick={() => s.removePipe(i)} />
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8.25rem,100%),1fr))] gap-2">
          <Button icon="plus" onClick={() => { s.draw.startPipe("sewer"); onLeave(); }}>Sewer</Button>
          <Button icon="plus" onClick={() => { s.draw.startPipe("main"); onLeave(); }}>Water main</Button>
          <Button icon="plus" onClick={() => { s.draw.startZone("buildings"); onLeave(); }}>No homes here</Button>
          <Button icon="plus" onClick={() => { s.draw.startZone("everything"); onLeave(); }}>Nothing here</Button>
        </div>
      </Block>

      {(layers.status === "ok" || s.heights.status === "ok") && (
        <Credits>
          {s.heights.status === "ok" && <p>Ground: {dated(s.heights.source)}</p>}
          {layers.status === "ok" && <p>Flooding: {dated(layers.sources.flood)}</p>}
        </Credits>
      )}
    </>
  );
}

const sentence = (t: string) => t[0].toUpperCase() + t.slice(1);

function polygonArea(ring: [number, number][]) {
  return Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;
}

/** Not every map says when it was last updated. */
const dated = ({ name, date }: { name: string; date: string }) => (date ? `${name}, ${date}` : name);
