// Every home on the layout, one row each, measured off its own shapes.

import * as geo from "@/engine/geometry";
import type { Levels } from "@/engine/levels";
import { NDSS_SMALLEST_GIA_M2 } from "@/rules/jurisdictions/national";
import type { HouseTypeId, LayoutResult } from "@/engine/types";
import { frameOf } from "@/map/drawing/homes";
import { plotNumbers, spacesEach } from "@/map/drawing/siteDrawing";

export interface PlotRow {
  no: number;
  id: string;
  type: HouseTypeId;
  /** Short name on the drawings: 3S is a 3-bed semi. */
  code: string;
  beds: number;
  giaM2: number;
  /** The least the space standard allows a home with that many bedrooms. */
  leastM2: number;
  plotM2: number;
  gardenM2: number;
  /** From the back of the house to the end of the garden. */
  gardenDeepM: number;
  spaces: number;
  garage: boolean;
  /** Metres above sea level, or null with no ground heights. */
  floorM: number | null;
}

const FORM = { terrace: "T", semi: "S", detached: "D", bungalow: "B" };
export const typeCode = (t: HouseTypeId) => `${t[0]}${FORM[t.split("-")[2] as keyof typeof FORM]}`;

export function plotRows(layout: LayoutResult, levels: Levels | null): PlotRow[] {
  const numbers = plotNumbers(layout);
  const spaces = spacesEach(layout);
  const floors = new Map(levels?.homes.map((h) => [h.id, h.floor]));
  return layout.plots
    .map((p): PlotRow => {
      const f = frameOf(p);
      return {
        no: numbers.get(p.id)!,
        id: p.id,
        type: p.houseType,
        code: typeCode(p.houseType),
        beds: Number(p.houseType[0]),
        giaM2: p.giaM2,
        leastM2: NDSS_SMALLEST_GIA_M2[p.houseType],
        plotM2: geo.area(p.plotBng),
        gardenM2: f.widthM * (f.depthM - f.houseBackM),
        gardenDeepM: f.depthM - f.houseBackM,
        spaces,
        garage: p.garageBng !== undefined,
        floorM: floors.get(p.id) ?? null,
      };
    })
    .sort((a, b) => a.no - b.no);
}
