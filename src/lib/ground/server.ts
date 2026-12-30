// Real ground heights, measured from the air at 1m: the Welsh Government's
// for Wales, the Environment Agency's for England. Both are the bare ground,
// with trees and buildings taken off, under the Open Government Licence.
//
// England's own service answers even one slow request with "too many"
// (26 Dec 2026), so its survey is read from a copy that Rebalance Earth
// publishes for anyone to use, on Source Cooperative. Same heights, in files
// that give up just the patch that's asked for, as Wales's does. Along the
// border it agrees with Wales's survey to 5cm, typically.

import { fromUrl, type GeoTIFFImage } from "geotiff";
import type { Nation } from "@/lib/siteChecks/types";
import { tilesOver } from "./englandTiles";
import { packHeights, type GroundResponse } from "./types";

const WALES = "https://dmwproductionblob.blob.core.windows.net/cogs/lidar/wales_dtm_32bit_cog.tif";
const england = (tile: string) => `https://data.source.coop/rebalance-earth/ea-dem/DTM/DEFLATE/${tile}_DTM_1m.tif`;

const MOST_M = 1600;
/** Each height is the average of the ground 2m either side, so a hedge bank or a ditch doesn't read as a hill. */
const SPREAD_M = 2;
/** Less of the box than this measured, and it isn't covered. Off the coast or over the border there's nothing. */
const LEAST_MEASURED = 0.7;

/** Kept while the function is warm: opening the file costs more than reading from it. */
let wales: Promise<GeoTIFFImage> | null = null;
const openWales = () => (wales ??= fromUrl(WALES, { allowFullFile: false }).then((t) => t.getImage(0)).catch((e) => ((wales = null), Promise.reject(e))));

export interface Metres {
  z: ArrayLike<number>;
  /** Left and top edges of the first square. */
  west: number;
  north: number;
  wide: number;
  tall: number;
  empty: number | null;
}

async function measured(nation: Nation, w: number, s: number, e: number, n: number): Promise<Metres | null> {
  if (nation === "W") {
    const image = await openWales();
    const [x0, y0] = image.getOrigin();
    const window = [Math.round(w - x0), Math.round(y0 - n), Math.round(e - x0), Math.round(y0 - s)];
    if (window[0] < 0 || window[1] < 0 || window[2] > image.getWidth() || window[3] > image.getHeight()) return null;
    const [z] = (await image.readRasters({ window, interleave: false })) as unknown as ArrayLike<number>[];
    return { z, west: x0 + window[0], north: y0 - window[1], wide: window[2] - window[0], tall: window[3] - window[1], empty: image.getGDALNoData() };
  }
  if (nation !== "E") return null;
  const [wide, tall] = [e - w, n - s];
  const z = new Float32Array(wide * tall).fill(NaN);
  const read = await Promise.all(
    tilesOver(w, s, e, n).map(async (part) => {
      const url = england(part.tile.name);
      const file = await fromUrl(url, { allowFullFile: false }).catch(async (err) => {
        // No file: sea, or land the survey left out. Anything else is a failure, and mustn't pass for one.
        if ((await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000) })).status === 404) return null;
        throw err;
      });
      if (!file) return false;
      const image = await file.getImage(0);
      const [x0, y0] = image.getOrigin();
      const [heights] = (await image.readRasters({ window: [part.w - x0, y0 - part.n, part.e - x0, y0 - part.s], interleave: false })) as unknown as Float32Array[];
      const across = part.e - part.w;
      for (let row = 0; row < part.n - part.s; row++) z.set(heights.subarray(row * across, (row + 1) * across), (n - part.n + row) * wide + part.w - w);
      return true;
    })
  );
  // What isn't measured is a huge negative number in these files, which groundIn leaves out.
  return read.some(Boolean) ? { z, west: w, north: n, wide, tall, empty: null } : null;
}

/**
 * Heights every `stepM`, each the average round it. The squares are a metre
 * across and sit between whole metres, so an even number of them each way
 * keeps the average centred on its point. One over on either side reads half
 * a metre down the slope: 5cm out on a 1 in 10, as a surveyor's levels at
 * Nant y Dderwen showed.
 */
export function spread(m: Metres, [w, s, e, n]: number[], stepM: number): { z: Float64Array; cols: number; rows: number; missing: number } {
  const cols = Math.floor((e - w) / stepM) + 1;
  const rows = Math.floor((n - s) / stepM) + 1;
  const z = new Float64Array(cols * rows).fill(NaN);
  let missing = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const cx = Math.round(w + i * stepM - m.west);
      const cy = Math.round(m.north - (s + j * stepM));
      let sum = 0;
      let found = 0;
      for (let y = Math.max(0, cy - SPREAD_M); y < Math.min(m.tall, cy + SPREAD_M); y++) {
        for (let x = Math.max(0, cx - SPREAD_M); x < Math.min(m.wide, cx + SPREAD_M); x++) {
          const v = m.z[y * m.wide + x];
          if (Number.isFinite(v) && v !== m.empty && v > -100 && v < 1500) {
            sum += v;
            found++;
          }
        }
      }
      if (found > 0) z[j * cols + i] = sum / found;
      else missing++;
    }
  }
  return { z, cols, rows, missing };
}

export async function groundIn(nation: Nation, [w, s, e, n]: number[]): Promise<GroundResponse> {
  if (e - w > MOST_M || n - s > MOST_M) return { status: "unavailable", reason: "too-large" };
  // Two metres is finer than a house needs. Bigger sites get fewer heights rather than a longer wait.
  const stepM = Math.max(e - w, n - s) <= 500 ? 2 : 4;
  const m = await measured(nation, w - SPREAD_M - 1, s - SPREAD_M - 1, e + SPREAD_M + 1, n + SPREAD_M + 1);
  if (!m) return { status: "unavailable", reason: "outside-coverage" };
  const { z, cols, rows, missing: gaps } = spread(m, [w, s, e, n], stepM);
  let missing = gaps;
  if (missing > z.length * (1 - LEAST_MEASURED)) return { status: "unavailable", reason: "outside-coverage" };
  // A pond or a gap between flights: carry the ground across from what's next to it.
  for (let round = 0; missing > 0 && round < cols + rows; round++) {
    const was = z.slice();
    for (let k = 0; k < z.length; k++) {
      if (!Number.isNaN(was[k])) continue;
      const i = k % cols;
      const beside = [i > 0 ? was[k - 1] : NaN, i < cols - 1 ? was[k + 1] : NaN, was[k - cols] ?? NaN, was[k + cols] ?? NaN].filter((v) => !Number.isNaN(v));
      if (beside.length === 0) continue;
      z[k] = beside.reduce((a, b) => a + b) / beside.length;
      missing--;
    }
  }
  return {
    status: "ok",
    west: w,
    south: s,
    stepM,
    cols,
    rows,
    ...packHeights(z),
    source: nation === "W" ? { name: "Welsh Government aerial survey of ground heights, 1 m", date: "2020 to 2023" } : { name: "Environment Agency aerial survey of ground heights, 1 m, republished by Rebalance Earth", date: "2022" },
  };
}
