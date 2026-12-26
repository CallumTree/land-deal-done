"use client";

import { EXAMPLE_SITES } from "@/lib/examples";
import { floodZoneLabel, isNoHomes, openZoneWarning } from "@/lib/siteLayers/floodPolicy";
import { mapPalette } from "@/map/palette";
import { RoadsSvg } from "@/map/PlanSvg";
import { Block, Button, IconButton, Line, Note, Switch } from "@/ui/controls";
import { acres, hectares } from "@/ui/format";
import { useTheme } from "@/ui/theme";
import { CLEAR_M, PIPE_NAME, pipeLengthM } from "@/lib/pipes";
import { HoldUps, ViewOut } from "./HoldUps";
import { PlaceSearch } from "./PlaceSearch";
import type { Site } from "./useSite";

export function SitePanel({ s, onLeave }: { s: Site; onLeave: () => void }) {
  return s.hasSite ? <TheLand s={s} onLeave={onLeave} /> : <Start s={s} onLeave={onLeave} />;
}

function Start({ s, onLeave }: { s: Site; onLeave: () => void }) {
  const palette = mapPalette(useTheme());
  return (
    <>
      <Block>
        <h2 className="wide mb-1 text-xl font-bold">Find your land</h2>
        <p className="mb-4 text-ink-2">Search for it, then click round its edge on the map. Roads, homes and costs follow by themselves.</p>
        <PlaceSearch
          onFound={(v) => {
            s.show(v);
            onLeave();
          }}
        />
      </Block>
      <Block title="Or open a real one">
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
              s.draw.startBoundary();
              onLeave();
            }}
          >
            Draw a new site
          </Button>
        }
      >
        <dl>
          <Line label="Size">
            {hectares(s.areaM2)} ha <span className="font-normal text-ink-2">({acres(s.areaM2)} acres)</span>
          </Line>
          {s.place && <Line label="Council">{s.place.council}</Line>}
          {layers.status === "ok" && (
            <>
              <Line label="Fall across the site">{Math.round(layers.elevation.maxM - layers.elevation.minM)} m</Line>
              <Line label="Steeper than 1 in 15">{Math.round(layers.slope.steeperThan1in15Pct)}%</Line>
              <Line label="In a flood zone">{layers.flood.anyPct < 0.5 ? "None" : `${Math.round(layers.flood.anyPct)}%`}</Line>
            </>
          )}
        </dl>
        {layers.status === "loading" && <p className="working mt-1 text-ink-2">Checking slope and flooding</p>}
        {layers.status === "unavailable" && (
          <p className="mt-1 text-ink-2">
            {layers.reason === "outside-coverage"
              ? "Slope and flood maps only cover Wales so far. Check both yourself here."
              : layers.reason === "too-large"
                ? "This site is too big for the slope and flood check."
                : "Slope and flood maps didn’t load. Check both yourself, or reload to try again."}
          </p>
        )}
        {s.roadsOutside.wayInGapM !== null && (
          <div className="mt-2">
            <Note kind="warn">
              {s.roadsOutside.wayInGapM > 200 ? "There’s no road near the way in." : `The way in stops ${Math.round(s.roadsOutside.wayInGapM)} m short of the nearest road.`} You’d need the right to cross the land between. Drag the blue dot to where a road meets your land, if one does.
            </Note>
          </div>
        )}
        {s.steep && (
          <div className="mt-2">
            <Note kind="warn">Much of this site is steep. Layouts are drawn as if it were flat, so have the levels checked before relying on one.</Note>
          </div>
        )}
        {s.elsewhere && (
          <div className="mt-2">
            <Note kind="warn">We don’t hold {s.place!.council}’s own rules yet. The layout follows national standards plus Pembrokeshire’s parking and home sizes.</Note>
          </div>
        )}
        {s.tooBigToTrust && (
          <div className="mt-2">
            <Note kind="warn">We’ve checked layouts against approved plans up to 5 ha. Treat anything bigger as a first look.</Note>
          </div>
        )}
      </Block>

      <HoldUps s={s} />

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
                note={off ? `${Math.max(1, Math.round(z.percent))}% of the site` : openZoneWarning(z)}
              />
            );
          })}
        </Block>
      )}

      <Block title="Land you can’t build on">
        <p className="mb-3 text-ink-2">No map shows trees, pipes or pumping stations. Mark any you know about and the design works round them.</p>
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
        <div className="grid grid-cols-2 gap-2">
          <ZoneButton title="Sewer" note="Click along it. Homes keep 3.5 m away." onClick={() => { s.draw.startPipe("sewer"); onLeave(); }} />
          <ZoneButton title="Water main" note="Click along it. Homes keep 4.5 m away." onClick={() => { s.draw.startPipe("main"); onLeave(); }} />
          <ZoneButton title="No homes here" note="Roads and gardens can still cross it." onClick={() => { s.draw.startZone("buildings"); onLeave(); }} />
          <ZoneButton title="Nothing here" note="Trees, a pond, a pumping station." onClick={() => { s.draw.startZone("everything"); onLeave(); }} />
        </div>
      </Block>

      <Block title="Way in">
        <p className="text-ink-2">
          {s.entranceIsOurs
            ? "We picked the entrance that fits best. If the real one is somewhere else, drag the blue dot there."
            : "Drag the blue dot to move the entrance."}
        </p>
        {s.viewOut && (
          <div className="mt-3 border-t border-rule pt-3">
            <ViewOut view={s.viewOut} />
          </div>
        )}
      </Block>

      {layers.status === "ok" && (
        <Block>
          <p className="text-xs text-ink-2">
            Slope: {layers.sources.lidar.name}, {layers.sources.lidar.date}. Flooding: {layers.sources.flood.name}, {layers.sources.flood.date}. Neither replaces a survey.
          </p>
        </Block>
      )}
    </>
  );
}

function ZoneButton({ title, note, onClick }: { title: string; note: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col rounded-md border border-rule p-3 text-left hover:border-blue hover:bg-blue-soft">
      <span className="block font-medium text-blue">{title}</span>
      <span className="block text-ink-2">{note}</span>
    </button>
  );
}

function polygonArea(ring: [number, number][]) {
  return Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;
}
