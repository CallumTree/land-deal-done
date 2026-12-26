// Each rule beside what the layout really does, measured off the finished
// shapes. A planner wants the number, not a tick.

import * as geo from "@/engine/geometry";
import { EASY_ROAD, STEEPEST_ROAD, type Levels } from "@/engine/levels";
import * as rules from "@/engine/rules";
import { pathLength } from "@/engine/roadPath";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import { VIEW_NEEDED, type EntranceView } from "@/lib/roads/entranceView";
import { oneIn } from "@/lib/ground/slope";
import { frameOf } from "@/map/drawing/homes";
import type { PlotRow } from "./schedule";

/** Not every council asks, so it's for the reader to judge. */
const BIG_HOME_BEDS = 4;
const BIG_HOME_SPACES = 3;

export interface Standard {
  what: string;
  asked: string;
  here: string;
  /** null = something for the reader to judge, or that we couldn't measure. */
  met: boolean | null;
  source: string;
}

/** The nearest two homes that back onto each other, wall to wall. */
export function nearestBacks(layout: LayoutResult): number | null {
  const all = layout.plots.map((p) => ({ f: frameOf(p), house: p.footprintBng }));
  let best = Infinity;
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) {
      if (geo.dot(a.f.v, b.f.v) > -0.7) continue;
      const back = a.f.at(a.f.widthM / 2, a.f.houseBackM);
      const ahead = b.house.map((p) => geo.dot(geo.sub(p, back), a.f.v));
      const across = b.house.map((p) => geo.dot(geo.sub(p, a.f.at(0, 0)), a.f.u));
      if (Math.min(...ahead) <= 0 || Math.max(...across) <= 0 || Math.min(...across) >= a.f.widthM) continue;
      best = Math.min(best, geo.minDistanceBetweenPolygons(a.house, b.house));
    }
  });
  // Further apart than this and they aren't neighbours over a back fence.
  return best < 60 ? best : null;
}

const m = (n: number, places = 1) => `${(Math.floor(n * 10 ** places + 1e-6) / 10 ** places).toFixed(places)} m`;

export function standardsOf({ layout, site, rows, levels, view, openPercent, garageInsideM, gardenM = rules.MIN_GARDEN_DEPTH_M, backsM = rules.BACK_TO_BACK_M }: {
  layout: LayoutResult;
  site: BNGPolygon;
  rows: PlotRow[];
  levels: Levels | null;
  view: EntranceView | null;
  openPercent: number | null;
  /** Width inside a garage the council asks for. */
  garageInsideM: number;
  gardenM?: number;
  backsM?: number;
}): Standard[] {
  const out: Standard[] = [];
  const add = (what: string, asked: string, here: string, met: boolean | null, source: string) => out.push({ what, asked, here, met, source });
  if (rows.length === 0) return out;

  const tightest = rows.reduce((a, b) => (b.giaM2 - b.leastM2 < a.giaM2 - a.leastM2 ? b : a));
  add("Size of homes", "At least the space standard for each type", `Closest is plot ${tightest.no}: ${Math.round(tightest.giaM2)} m² against ${tightest.leastM2} m²`, tightest.giaM2 >= tightest.leastM2 - 0.5, "Nationally Described Space Standard, 2015. Guidance only in Wales");
  const shortest = Math.min(...rows.map((r) => r.gardenDeepM));
  add("Length of back gardens", `${gardenM} m or more`, `Shortest is ${m(shortest)}`, shortest >= gardenM - 0.05, "Usual council design guidance");
  const backs = nearestBacks(layout);
  add("Between backs of homes", `${backsM} m or more`, backs === null ? "None back onto each other" : `Closest is ${m(backs)}`, backs === null || backs >= backsM - 0.05, "Usual council design guidance, from the Essex Design Guide");
  const houseIn = Math.min(...layout.plots.flatMap((p) => p.footprintBng.map((q) => Math.min(...site.map((a, i) => geo.distancePointToSegment(q, a, site[(i + 1) % site.length]))))));
  add("Homes to the site boundary", `${rules.BOUNDARY_OFFSET_M} m or more`, `Closest is ${m(houseIn)}`, houseIn >= rules.BOUNDARY_OFFSET_M - 0.05, "Room to build and look after the wall");
  add("Parking", `${rules.PARKING_SPACES_PER_UNIT} spaces a home, on its own plot`, `${rows.reduce((s, r) => s + r.spaces, 0)} spaces for ${rows.length} homes, garages not counted`, rows.every((r) => r.spaces >= rules.PARKING_SPACES_PER_UNIT), "Usual council figure. Check the council’s own parking standards");
  const short = rows.filter((r) => r.beds >= BIG_HOME_BEDS && r.spaces + (r.garage ? 1 : 0) < BIG_HOME_SPACES).length;
  if (short > 0) add(`Parking for ${BIG_HOME_BEDS} beds and up`, `Some councils want ${BIG_HOME_SPACES} spaces`, `${short === 1 ? "1 home has" : `${short} homes have`} fewer, counting any garage`, null, "Pembrokeshire asked for 3 at Simpson Cross, 2025. Check the council’s own");
  const garages = rows.filter((r) => r.garage).length;
  if (garages > 0) add("Garages", `${garageInsideM} m wide inside`, `${garages} at ${garageInsideM} m by ${rules.GARAGE_DEPTH_M - 0.4} m`, true, garageInsideM > 3.3 ? "Pembrokeshire’s highways officers, 2026" : "Common council standard");
  // From the pavement to the back wall: the furthest a hose has to reach.
  const reach = Math.max(...layout.plots.map((p) => frameOf(p).houseBackM)) + rules.PAVEMENT_WIDTH_M;
  add("Fire engine to every part of a home", `Within ${rules.MAX_FIRE_ACCESS_DISTANCE_M} m of the road`, `Furthest is ${m(reach)}`, reach <= rules.MAX_FIRE_ACCESS_DISTANCE_M, "Approved Document B");

  if (layout.roads.length > 0) {
    const long = layout.roads.reduce((s, r) => s + pathLength(r.centerlineBng), 0);
    add("New roads", `${rules.ROAD_WIDTH_M} m wide, with a ${rules.PAVEMENT_WIDTH_M} m pavement each side`, `${Math.round(long)} m of road, ${layout.roads[0].widthM} m wide, pavements ${layout.roads[0].pavementWidthM} m`, layout.roads.every((r) => r.widthM >= rules.ROAD_WIDTH_M && r.pavementWidthM >= rules.PAVEMENT_WIDTH_M), "Manual for Streets, 2007");
    const heads = layout.turningHeadsBng?.length ?? 0;
    add("Turning at dead ends", `A ${rules.TURNING_HEAD_DIAMETER_M} m turning place where a lorry would back up more than ${rules.MAX_REVERSE_M} m`, heads === 0 ? "None needed" : `${heads} of them`, true, "Manual for Streets, 2007. Needs a lorry’s path drawn to prove it");
    if (levels) add("Slope of new roads", `No steeper than ${STEEPEST_ROAD * 100}%, about 1 in 12. ${EASY_ROAD * 100}%, ${oneIn(EASY_ROAD)}, suits everyone`, `Steepest is ${(levels.steepest * 100).toFixed(1)}%, ${levels.steepest < 0.01 ? "" : "about "}${oneIn(levels.steepest)}`, levels.steepest <= STEEPEST_ROAD + 0.0005, "Council highway guides differ, most between 1 in 20 and 1 in 12");
  }
  if (view) {
    const need = VIEW_NEEDED.find((v) => v.mph === 30)!;
    add("View when pulling out", `${need.m} m each way for a 30 mph road, seen from 2.4 m back`, `${Math.round(view.leftM)} m left, ${Math.round(view.rightM)} m right`, view.suitsMph !== null && view.suitsMph >= 30 ? true : view.suitsMph === null ? false : null, "Manual for Streets, 2007. A traffic survey sets the real speed");
  }
  if (openPercent !== null) add("Land left open", rows.length >= rules.GREEN_FROM_HOMES ? `One green of ${rules.GREEN_SHARE * 100}% of the site` : "No fixed amount", `${Math.round(openPercent)}% of the site${layout.greensBng?.[0] ? `, with a green of ${Math.round(geo.area(layout.greensBng[0])).toLocaleString("en-GB")} m²` : ""}`, null, "Our figure. The council’s open space officer sets the real one");
  return out;
}
