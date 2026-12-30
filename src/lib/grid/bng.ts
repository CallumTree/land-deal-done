// The National Grid itself, for everything that has to know where it is.

/** The published definition of EPSG:27700. On its own it's out by up to 3.6 m against longitude and latitude: see ./index.ts. */
export const EPSG_27700_PROJ4 =
  "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +datum=OSGB36 +units=m +no_defs";

/** Tells the map library about it. Safe to ask for as often as you like. */
export async function ensureBngProjectionRegistered(): Promise<void> {
  const [{ default: proj4 }, { register }, { get }] = await Promise.all([import("proj4"), import("ol/proj/proj4"), import("ol/proj")]);
  if (get("EPSG:27700")) return;
  proj4.defs("EPSG:27700", EPSG_27700_PROJ4);
  register(proj4);
}
