// Ordnance Survey's map as layers for OpenLayers, drawn in our own look. The
// open map is always there. The detailed one lies over it close in, so there's
// never a blank while it loads.

import type VectorTileLayer from "ol/layer/VectorTile";
import type VectorTile from "ol/VectorTile";
import { CLOSEST_OPEN, DETAILED, metresPerPixel, TILE_PX, TOP_LEFT } from "@/lib/baseMap/grid";
import { DETAIL_FROM, drawBase } from "./draw";
import { DARK_BASE, LIGHT_BASE } from "./look";

/** All the squares there are: Britain, and a good way out to sea. */
const ALL = [TOP_LEFT[0], TOP_LEFT[1] - TILE_PX * metresPerPixel(0), TOP_LEFT[0] + TILE_PX * metresPerPixel(0), TOP_LEFT[1]];

/** Has to be shown wherever the map is. */
export const OS_CREDIT = "Contains OS data © Crown copyright and database rights 2026";

export interface BaseMap {
  layers: VectorTileLayer[];
  setDark: (dark: boolean) => void;
}

export interface Asked {
  dark: boolean;
  /** Close in, whether to use the map we pay for. Never on paper: OS's terms only allow its open map there. */
  detail: boolean;
  /** Streets, houses and places by name. */
  names?: boolean;
  onLoad?: () => void;
  /** `refused` when there's no key here, or OS won't take it. */
  onFail?: (why: "refused" | "failed") => void;
}

export async function baseMap({ dark, detail, names = true, onLoad, onFail }: Asked): Promise<BaseMap> {
  const [{ default: Layer }, { default: Source }, { default: MVT }, { default: TileGrid }] = await Promise.all([
    import("ol/layer/VectorTile"),
    import("ol/source/VectorTile"),
    import("ol/format/MVT"),
    import("ol/tilegrid/TileGrid"),
  ]);
  const [night, day] = await Promise.all([DARK_BASE, LIGHT_BASE].map((c) => drawBase(c, { names, alone: !detail })));

  const layer = (zooms: number[], which: "open" | "detailed", more: object = {}) => {
    const source = new Source({
      format: new MVT(),
      projection: "EPSG:27700",
      tileGrid: new TileGrid({ origin: TOP_LEFT, extent: ALL, resolutions: zooms.map(metresPerPixel), tileSize: TILE_PX }),
      tileUrlFunction: ([i, x, y]) => `/api/map/${zooms[i]}/${y}/${x}`,
      tileLoadFunction: (tile, url) => {
        const square = tile as VectorTile<never>;
        square.setLoader((extent, _, projection) => {
          fetch(url)
            .then(async (res) => {
              if (!res.ok) {
                onFail?.(res.status === 403 ? "refused" : "failed");
                return square.onError();
              }
              const data = await res.arrayBuffer();
              square.setFeatures(data.byteLength ? (square.getFormat().readFeatures(data, { extent, featureProjection: projection }) as never[]) : []);
              onLoad?.();
            })
            .catch(() => {
              onFail?.("failed");
              square.onError();
            });
        });
      },
    });
    // One name between them, so they share a canvas: phones run short of memory for those.
    return new Layer({ source, className: "base-map", declutter: true, style: (dark ? night : day)[which], ...more });
  };

  const open = layer(Array.from({ length: CLOSEST_OPEN + 1 }, (_, z) => z), "open", { background: (dark ? DARK_BASE : LIGHT_BASE).sea, preload: 2 });
  const close = detail ? layer([DETAILED], "detailed", { maxResolution: DETAIL_FROM }) : null;
  return {
    layers: close ? [open, close] : [open],
    setDark: (now) => {
      open.setStyle((now ? night : day).open);
      open.setBackground((now ? DARK_BASE : LIGHT_BASE).sea);
      close?.setStyle((now ? night : day).detailed);
    },
  };
}
