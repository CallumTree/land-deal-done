// How Ordnance Survey cuts its map into squares on the National Grid, from
// its own published grid (api.os.uk/maps/vector/ngd/ota/v1/tilematrixsets/27700).

export const TILE_PX = 512;
export const TOP_LEFT: [number, number] = [-238375, 1376256];
/** Metres per pixel at OS's zoom 0. Each one after is half as big. */
const ZOOM_0 = 3584;
export const metresPerPixel = (zoom: number) => ZOOM_0 / 2 ** zoom;

/** The closest that's open data: free, as much as we like, and allowed on paper. */
export const CLOSEST_OPEN = 11;
/**
 * The one we pay for, with every kerb, building and garden fence. It's shapes
 * and not a picture, true to 6 cm, so it stays sharp however far in you go and
 * the closer ones would only cost more. The one before it is a blend of the two.
 */
export const DETAILED = 13;

/** Whether there's a square like this, in a zoom we use. */
export const isSquare = (z: number, y: number, x: number) =>
  [z, y, x].every(Number.isInteger) && z >= 0 && (z <= CLOSEST_OPEN || z === DETAILED) && y >= 0 && x >= 0 && y < 2 ** z && x < 2 ** z;
