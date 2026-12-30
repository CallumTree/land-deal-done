// Finding places, and finding out which council a site is in, through
// postcodes.io (ONS and OS open data, no key). Its eastings and northings
// are already National Grid metres.

import type { BNGPoint } from "@/engine/types";
import { EPSG_27700_PROJ4 } from "@/lib/grid/bng";

const API = "https://api.postcodes.io";

export interface FoundPlace {
  label: string;
  /** County or council, to tell two places of the same name apart. */
  detail: string;
  center: BNGPoint;
  /** Metres per pixel to show it at. */
  resolution: number;
}

interface PostcodeRow {
  postcode: string;
  eastings: number | null;
  northings: number | null;
  admin_district: string | null;
  country: string | null;
  parish: string | null;
  admin_ward?: string | null;
  national_park?: string | null;
  codes?: { admin_district?: string | null };
}
interface PlaceRow {
  name_1: string;
  local_type: string;
  county_unitary: string | null;
  district_borough: string | null;
  region: string | null;
  eastings: number;
  northings: number;
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(`${API}${path}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`postcodes.io ${res.status}`);
  return ((await res.json()) as { result: T | null }).result;
}

const POSTCODE = /^[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/i;
const GRID_REF = /^(\d{6})[\s,]+(\d{6,7})$/;

/** A postcode, a place name, or an easting and northing. */
export async function findPlaces(query: string, signal?: AbortSignal): Promise<FoundPlace[]> {
  const q = query.trim();
  const grid = q.match(GRID_REF);
  if (grid) return [{ label: `${grid[1]}, ${grid[2]}`, detail: "National Grid", center: [Number(grid[1]), Number(grid[2])], resolution: 1 }];
  if (POSTCODE.test(q)) {
    const r = await get<PostcodeRow>(`/postcodes/${encodeURIComponent(q.replace(/\s+/g, ""))}`, signal);
    if (!r || r.eastings === null || r.northings === null) return [];
    return [{ label: r.postcode, detail: r.admin_district ?? r.country ?? "", center: [r.eastings, r.northings], resolution: 1.5 }];
  }
  if (q.length < 3) return [];
  const rows = (await get<PlaceRow[]>(`/places?q=${encodeURIComponent(q)}&limit=6`, signal)) ?? [];
  return rows.map((r) => ({
    label: r.name_1,
    detail: r.county_unitary ?? r.district_borough ?? r.region ?? "",
    center: [r.eastings, r.northings],
    resolution: r.local_type === "City" ? 12 : r.local_type === "Town" ? 6 : 2.5,
  }));
}

export interface SiteCouncil {
  council: string;
  /** The council's official code, which stays put when a name is written differently. */
  code: string | null;
  ward: string | null;
  country: string;
  /** Community or parish, for a sensible default name. */
  parish: string | null;
  nationalPark: string | null;
  /** The postcode without its last two letters ("SA62 6"): about 3,000 homes. */
  sector: string | null;
}

/** The council at a point, from the nearest postcode. */
export async function councilAt(p: BNGPoint, signal?: AbortSignal): Promise<SiteCouncil | null> {
  const { default: proj4 } = await import("proj4");
  const [lon, lat] = proj4(EPSG_27700_PROJ4, "WGS84", p);
  const rows = await get<PostcodeRow[]>(`/postcodes?lon=${lon.toFixed(5)}&lat=${lat.toFixed(5)}&limit=1&wideSearch=true`, signal);
  const r = rows?.[0];
  if (!r?.admin_district) return null;
  const parish = r.parish && !/unparished/i.test(r.parish) ? r.parish : null;
  const park = r.national_park && !/non-national|pseudo/i.test(r.national_park) ? r.national_park : null;
  return { council: r.admin_district, code: r.codes?.admin_district ?? null, ward: r.admin_ward ?? null, country: r.country ?? "", parish, nationalPark: park, sector: r.postcode ? r.postcode.slice(0, -2) : null };
}
