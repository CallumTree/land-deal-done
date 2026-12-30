// The open maps each check is read from. Wales: DataMapWales. England: our
// own copy of Planning Data (lib/ourCopy), and the Environment Agency.
// Everywhere: radon from the British Geological Survey, old coal workings
// from the Mining Remediation Authority. All under the Open Government
// Licence.

import type { BNGPolygon } from "@/engine/types";
import type { Hit, MapId, Nation, SiteChecks } from "../types";
import england from "../../../../data/england/about.json";
import { fromGrid } from "@/lib/grid";
import { nearInCopy } from "@/lib/ourCopy/server";
import { shapeOf, titlesOn, type Shape } from "../titles";
import { LOOSE_PCT } from "../what";
import { coverOf, namesIn, near, tidyNames, type Feature, type Layer } from "./wfs";

/** One question: what's found, or null for nothing there. */
type Look = { id: MapId; ask: (site: BNGPolygon) => Promise<Omit<Hit, "id"> | null> };

/** Room to leave round ancient woodland. The advice in England is at least 15m, and more for some effects. */
export const WOODLAND_BUFFER_M = 15;

const WALES = "https://datamap.gov.wales/geoserver/ows";
const welsh = (type: string, fields: string[], shape = "geom"): Layer => ({ url: WALES, type, fields, shape });

/** On the site, or failing that within `nearM` of it. */
function onOrNear(id: MapId, layer: Layer, name: string | null, nearM = 0, more: { keepOffM?: number; grade?: (f: Feature[]) => string | undefined; where?: string } = {}): Look {
  return {
    id,
    ask: async (whole) => {
      const site = layer.asked ? thinned(whole) : whole;
      const keepOff = more.keepOffM !== undefined;
      const around = await near(layer, site, Math.max(nearM, more.keepOffM ?? 0), keepOff, more.where);
      if (around.length === 0) return null;
      const on = nearM > 0 ? await near(layer, site, 0, false, more.where) : around;
      const which = on.length > 0 ? on : around;
      return {
        onSite: on.length > 0,
        withinM: on.length > 0 ? 0 : nearM,
        names: name ? namesIn(which, name) : [],
        grade: more.grade?.(which),
        cover: keepOff ? coverOf(around, site, more.keepOffM!) : undefined,
      };
    },
  };
}

const zoneNumber = (field: string) => (f: Feature[]) => {
  const zones = f.map((x) => String(x.properties[field] ?? "").match(/[1-4]/)?.[0]).filter((z): z is string => z !== undefined);
  return zones.sort()[0];
};

const IN_WALES: Look[] = [
  onOrNear("nitrogen", welsh("geonode:nrw_marice_sac_req_nit_neut", ["waterbody", "sac"]), "waterbody"),
  onOrNear("phosphorus", welsh("inspire-nrw:NRW_PHOSPHORUS_SENSITIVE_SAC_FRESHWATER_CATCHMENTS", ["name"]), "name"),
  onOrNear("water-source", welsh("inspire-nrw:NRW_Source_Protection_Zones", ["number"]), null, 0, { grade: zoneNumber("number") }),
  {
    id: "wildlife-europe",
    ask: async (site) => {
      const [sac, spa, ramsar] = await Promise.all([
        onOrNear("wildlife-europe", welsh("inspire-nrw:NRW_SAC", ["SAC_name"], "fme_geometry"), "SAC_name", 500, { keepOffM: 0 }).ask(site),
        onOrNear("wildlife-europe", welsh("inspire-nrw:NRW_SPA", ["SPA_Name"], "fme_geometry"), "SPA_Name", 500, { keepOffM: 0 }).ask(site),
        onOrNear("wildlife-europe", welsh("inspire-nrw:NRW_RAMSAR", ["RAM_name"], "fme_geometry"), "RAM_name", 500, { keepOffM: 0 }).ask(site),
      ]);
      return nearest([sac, spa, ramsar]);
    },
  },
  onOrNear("wildlife-uk", welsh("inspire-nrw:NRW_SSSI", ["sssi_name"]), "sssi_name", 500, { keepOffM: 0 }),
  onOrNear("ancient-woodland", welsh("inspire-nrw:NRW_ANCIENT_WOODLAND_INVENTORY_2021", ["category_name"]), "category_name", 50, { keepOffM: WOODLAND_BUFFER_M }),
  onOrNear("monument", welsh("inspire-wg:Cadw_SAM", ["Name"]), "Name", 250, { keepOffM: 0 }),
  onOrNear("listed", welsh("inspire-wg:Cadw_ListedBuildings", ["Name", "Grade"]), "Name", 100),
  onOrNear("conservation-area", welsh("geonode:conservation_areas_wales", ["sitename"]), "sitename", 50),
  onOrNear("historic-park", welsh("geonode:wom_registered_historic_parks_and_garden", ["site_name_"]), "site_name_", 100),
  onOrNear("national-park", welsh("inspire-nrw:NRW_NATIONAL_PARK", ["np_name"]), "np_name"),
  onOrNear("national-landscape", welsh("inspire-nrw:NRW_AONB", ["AONB_NAME"], "fme_geometry"), "AONB_NAME"),
  onOrNear("best-farmland", welsh("inspire-wg:wg_predictive_alc2", ["predictive"]), null, 0, {
    where: "predictive IN ('1','2','3a')",
    grade: (f) => [...new Set(f.map((x) => String(x.properties.predictive)))].sort().join(", "),
  }),
  onOrNear("common-land", welsh("geonode:wom_commons", ["en_status"]), null, 0, { keepOffM: 0 }),
  onOrNear("old-landfill", welsh("inspire-nrw:NRW_Historic_Landfill_Sites", ["SITE_NAME"], "fme_geometry"), "SITE_NAME", 250),
];

/** The closest of several kinds of the same thing. */
function nearest(found: (Omit<Hit, "id"> | null)[]): Omit<Hit, "id"> | null {
  const real = found.filter((h) => h !== null);
  const on = real.filter((h) => h.onSite);
  const which = on.length > 0 ? on : real;
  if (which.length === 0) return null;
  return { ...which[0], names: [...new Set(which.flatMap((h) => h.names))], cover: real.flatMap((h) => h.cover ?? []) };
}

/** Planning Data's name for each, how far out to look, and how much room to leave round it if it's land to keep off. */
const ENGLISH: Partial<Record<MapId, { sets: string[]; nearM: number; keepOffM?: number }>> = {
  "nitrogen": { sets: ["nutrient-neutrality-catchment"], nearM: 0 },
  "wildlife-europe": { sets: ["special-area-of-conservation", "special-protection-area", "ramsar"], nearM: 500, keepOffM: 0 },
  "wildlife-uk": { sets: ["site-of-special-scientific-interest"], nearM: 500, keepOffM: 0 },
  "ancient-woodland": { sets: ["ancient-woodland"], nearM: 50, keepOffM: WOODLAND_BUFFER_M },
  "protected-trees": { sets: ["tree-preservation-zone", "tree"], nearM: 0 },
  "monument": { sets: ["scheduled-monument"], nearM: 250, keepOffM: 0 },
  "listed": { sets: ["listed-building-outline", "listed-building"], nearM: 100 },
  "conservation-area": { sets: ["conservation-area"], nearM: 50 },
  "historic-park": { sets: ["park-and-garden"], nearM: 100 },
  "national-park": { sets: ["national-park"], nearM: 0 },
  "national-landscape": { sets: ["area-of-outstanding-natural-beauty"], nearM: 0 },
  "green-belt": { sets: ["green-belt"], nearM: 0 },
};

/** The outlines of the registered titles a piece of land is in. There are 23 million, so these are still asked for. */
async function titlesAt(shape: BNGPolygon): Promise<string[]> {
  const url = new URL("https://www.planning.data.gov.uk/entity.json");
  url.searchParams.set("dataset", "title-boundary");
  url.searchParams.set("field", "geometry");
  const degrees = [...shape, shape[0]].map((p) => fromGrid(p).map((d) => d.toFixed(7)).join(" "));
  url.searchParams.set("geometry", `POLYGON((${degrees.join(",")}))`);
  url.searchParams.set("geometry_relation", "intersects");
  url.searchParams.set("limit", "500");
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`planning data ${res.status}`);
  return ((await res.json()) as { entities: { geometry?: string }[] }).entities.flatMap((e) => e.geometry ?? []);
}

/** The box round a site. */
function boxRound(site: BNGPolygon): BNGPolygon {
  const [xs, ys] = [site.map((p) => p[0]), site.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return [[w, s], [e, s], [e, n], [w, n]];
}

/** The address of a question can only be so long, so an outline with hundreds of corners is thinned first. */
const thinned = (site: BNGPolygon) => (site.length <= 60 ? site : site.filter((_, i) => i % Math.ceil(site.length / 60) === 0));

const IN_ENGLAND: Look[] = (Object.entries(ENGLISH) as [MapId, NonNullable<(typeof ENGLISH)[MapId]>][]).map(([id, { sets, nearM, keepOffM }]) => ({
  id,
  ask: async (site) => {
    const { on, around } = await nearInCopy("england", sets, site, nearM);
    if (around.length === 0) return null;
    return {
      onSite: on.length > 0,
      withinM: on.length > 0 ? 0 : nearM,
      names: tidyNames((on.length > 0 ? on : around).map((f) => String(f.properties.name))),
      cover: keepOffM === undefined ? undefined : coverOf(around, site, keepOffM),
    };
  },
}));
IN_ENGLAND.push(
  onOrNear(
    "water-source",
    { url: "https://environment.data.gov.uk/spatialdata/source-protection-zones-merged/wfs", type: "dataset-6fd0120f-d465-11e4-abee-f0def148f590:Source_Protection_Zones_Merged", shape: "shape", fields: ["number"], asked: "in the address" },
    null,
    0,
    { grade: zoneNumber("number") }
  )
);

/** How many registered freeholds the land is in. */
const titlesFrom = (find: (site: BNGPolygon) => Promise<Shape[]>): Look => ({
  id: "titles",
  ask: async (site) => {
    const { titles, unregisteredPct } = titlesOn(site, await find(site));
    return titles === 1 && unregisteredPct < LOOSE_PCT ? null : { onSite: true, withinM: 0, names: [], grade: `${titles},${Math.round(unregisteredPct)}` };
  },
});
IN_ENGLAND.push(titlesFrom(async (site) => (await titlesAt(thinned(site))).map(shapeOf)));
// Planning Data doesn't carry Wales's, so those are our own copy.
IN_WALES.push(titlesFrom(async (site) => (await nearInCopy("wales", ["title"], site, 0)).on.map((f) => (f.geometry as { coordinates: Shape }).coordinates)));

/** Share of homes likely to be over the action level, by the atlas's own classes. */
const RADON = ["", "under 1%", "1 to 3%", "3 to 5%", "5 to 10%", "10 to 30%", "over 30%"];
const RADON_URL = "https://map.bgs.ac.uk/arcgis/rest/services/SDDS/Radon_Indicative_Atlas/MapServer/0/query";
/** Where old coal workings are shallow enough to matter to a building. Moved on by a few metres, because their map is kept on another grid. */
const COAL_URL = "https://services-eu1.arcgis.com/Qn4lKcPDVHNivEyr/arcgis/rest/services/DevelopmentHighRiskArea/FeatureServer/0/query";
const COAL_SLACK_M = 5;
const EVERYWHERE: Look[] = [
  {
    id: "coal",
    ask: async (site) => {
      const ring = thinned(site);
      const body = new URLSearchParams({ geometry: JSON.stringify({ rings: [[...ring, ring[0]]], spatialReference: { wkid: 27700 } }), geometryType: "esriGeometryPolygon", inSR: "27700", spatialRel: "esriSpatialRelIntersects", distance: String(COAL_SLACK_M), units: "esriSRUnit_Meter", returnCountOnly: "true", f: "json" });
      const res = await fetch(COAL_URL, { method: "POST", body, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`coal ${res.status}`);
      const { count } = (await res.json()) as { count?: number };
      if (count === undefined) throw new Error("coal: no answer");
      return count === 0 ? null : { onSite: true, withinM: 0, names: [] };
    },
  },
  {
    id: "radon",
    ask: async (site) => {
      const url = new URL(RADON_URL);
      const [[w, s], , [e, n]] = boxRound(site);
      for (const [k, v] of Object.entries({ geometry: [w, s, e, n].join(), geometryType: "esriGeometryEnvelope", inSR: "27700", spatialRel: "esriSpatialRelIntersects", outFields: "CLASS_MAX", returnGeometry: "false", f: "json" })) url.searchParams.set(k, v);
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`radon ${res.status}`);
      const body = (await res.json()) as { features?: { attributes: { CLASS_MAX: number } }[]; error?: unknown };
      if (!body.features) throw new Error("radon: no answer");
      const worst = Math.max(0, ...body.features.map((f) => f.attributes.CLASS_MAX));
      // Homes need protecting from 1% up.
      return worst < 2 ? null : { onSite: true, withinM: 0, names: [], grade: RADON[worst] };
    },
  },
];

const LOOKS: Record<Nation, Look[]> = { W: [...IN_WALES, ...EVERYWHERE], E: [...IN_ENGLAND, ...EVERYWHERE], S: EVERYWHERE };

export async function lookAt(site: BNGPolygon, nation: Nation): Promise<SiteChecks> {
  const out: SiteChecks = { status: "ok", nation, hits: [], clear: [], failed: [], ...(nation === "E" && { copied: england.copied }) };
  await Promise.all(
    LOOKS[nation].map(async ({ id, ask }) => {
      try {
        const hit = await ask(site);
        if (hit) out.hits.push({ id, ...hit });
        else out.clear.push(id);
      } catch (err) {
        console.error("site check failed", id, err instanceof Error ? err.message : err);
        out.failed.push(id);
      }
    })
  );
  return out;
}
