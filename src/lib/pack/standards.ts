// Each rule beside what the layout really does, measured off the finished
// shapes. A planner wants the number, not a tick.

import * as geo from "@/engine/geometry";
import { EASY_ROAD, STEEPEST_ROAD, type Levels } from "@/engine/levels";
import * as rules from "@/engine/rules";
import { pathLength } from "@/engine/roadPath";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import { VIEW_NEEDED, type EntranceView } from "@/lib/roads/entranceView";
import { oneIn } from "@/lib/ground/slope";
import type { LorryResult } from "@/lib/lorry/result";
import { furthestBack, metres, nearestBacks, nearestToEdge, shortestGarden } from "@/lib/measure";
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

export function standardsOf({ layout, site, rows, levels, view, openPercent, garageInsideM, lorry = null, gardenM = rules.MIN_GARDEN_DEPTH_M, backsM = rules.BACK_TO_BACK_M }: {
  layout: LayoutResult;
  site: BNGPolygon;
  rows: PlotRow[];
  levels: Levels | null;
  view: EntranceView | null;
  openPercent: number | null;
  /** Width inside a garage the council asks for. */
  garageInsideM: number;
  /** How a bin lorry got on, once it has been round. */
  lorry?: LorryResult | null;
  gardenM?: number;
  backsM?: number;
}): Standard[] {
  const out: Standard[] = [];
  const add = (what: string, asked: string, here: string, met: boolean | null, source: string) => out.push({ what, asked, here, met, source });
  if (rows.length === 0) return out;

  const tightest = rows.reduce((a, b) => (b.giaM2 - b.leastM2 < a.giaM2 - a.leastM2 ? b : a));
  add("Size of homes", "At least the space standard for each type", `Closest is plot ${tightest.no}: ${Math.round(tightest.giaM2)} m² against ${tightest.leastM2} m²`, tightest.giaM2 >= tightest.leastM2 - 0.5, "Nationally Described Space Standard, 2015. Guidance only in Wales");
  const shortest = shortestGarden(layout).m;
  add("Length of back gardens", `${gardenM} m or more`, `Shortest is ${metres(shortest)}`, shortest >= gardenM - 0.05, "Usual council design guidance");
  const backs = nearestBacks(layout)?.m ?? null;
  add("Between backs of homes", `${backsM} m or more`, backs === null ? "None back onto each other" : `Closest is ${metres(backs)}`, backs === null || backs >= backsM - 0.05, "Usual council design guidance, from the Essex Design Guide");
  const houseIn = nearestToEdge(layout, site).m;
  add("Homes to the site boundary", `${rules.BOUNDARY_OFFSET_M} m or more`, `Closest is ${metres(houseIn)}`, houseIn >= rules.BOUNDARY_OFFSET_M - 0.05, "Room to build and look after the wall");
  add("Parking", `${rules.PARKING_SPACES_PER_UNIT} spaces a home, on its own plot`, `${rows.reduce((s, r) => s + r.spaces, 0)} spaces for ${rows.length} homes, garages not counted`, rows.every((r) => r.spaces >= rules.PARKING_SPACES_PER_UNIT), "Usual council figure. Check the council’s own parking standards");
  const short = rows.filter((r) => r.beds >= BIG_HOME_BEDS && r.spaces + (r.garage ? 1 : 0) < BIG_HOME_SPACES).length;
  if (short > 0) add(`Parking for ${BIG_HOME_BEDS} beds and up`, `Some councils want ${BIG_HOME_SPACES} spaces`, `${short === 1 ? "1 home has" : `${short} homes have`} fewer, counting any garage`, null, "Pembrokeshire asked for 3 at Simpson Cross, 2025. Check the council’s own");
  const garages = rows.filter((r) => r.garage).length;
  if (garages > 0) add("Garages", `${garageInsideM} m wide inside`, `${garages} at ${garageInsideM} m by ${rules.GARAGE_DEPTH_M - 0.4} m`, true, garageInsideM > 3.3 ? "Pembrokeshire’s highways officers, 2026" : "Common council standard");
  // From the pavement to the back wall: the furthest a hose has to reach.
  const reach = furthestBack(layout).m;
  add("Fire engine to every part of a home", `Within ${rules.MAX_FIRE_ACCESS_DISTANCE_M} m of the road`, `Furthest is ${metres(reach)}`, reach <= rules.MAX_FIRE_ACCESS_DISTANCE_M, "Approved Document B");

  if (layout.roads.length > 0) {
    const long = layout.roads.reduce((s, r) => s + pathLength(r.centerlineBng), 0);
    add("New roads", `${rules.ROAD_WIDTH_M} m wide, with a ${rules.PAVEMENT_WIDTH_M} m pavement each side`, `${Math.round(long)} m of road, ${layout.roads[0].widthM} m wide, pavements ${layout.roads[0].pavementWidthM} m`, layout.roads.every((r) => r.widthM >= rules.ROAD_WIDTH_M && r.pavementWidthM >= rules.PAVEMENT_WIDTH_M), "Manual for Streets, 2007");
    const heads = layout.turningHeadsBng?.length ?? 0;
    add("Turning at dead ends", `A ${rules.TURNING_HEAD_DIAMETER_M} m turning place where a lorry would back up more than ${rules.MAX_REVERSE_M} m`, `${heads === 0 ? "None needed" : `${heads} of them`}${lorry ? `. ${lorry.say}` : ""}`, lorry === null || lorry.verdict === "pass" ? true : lorry.verdict === "fail" ? false : null, lorry ? "Manual for Streets, 2007, and an 11.2 m refuse lorry driven round this layout" : "Manual for Streets, 2007");
    if (levels) add("Slope of new roads", `No steeper than ${STEEPEST_ROAD * 100}%, about 1 in 12. ${EASY_ROAD * 100}%, ${oneIn(EASY_ROAD)}, suits everyone`, `Steepest is ${(levels.steepest * 100).toFixed(1)}%, ${levels.steepest < 0.01 ? "" : "about "}${oneIn(levels.steepest)}`, levels.steepest <= STEEPEST_ROAD + 0.0005, "Council highway guides differ, most between 1 in 20 and 1 in 12");
  }
  if (view) {
    const need = VIEW_NEEDED.find((v) => v.mph === 30)!;
    add("View when pulling out", `${need.m} m each way for a 30 mph road, seen from 2.4 m back`, `${Math.round(view.leftM)} m left, ${Math.round(view.rightM)} m right`, view.suitsMph !== null && view.suitsMph >= 30 ? true : view.suitsMph === null ? false : null, "Manual for Streets, 2007. A traffic survey sets the real speed");
  }
  if (openPercent !== null) add("Land left open", rows.length >= rules.GREEN_FROM_HOMES ? `One green of ${rules.GREEN_SHARE * 100}% of the site` : "No fixed amount", `${Math.round(openPercent)}% of the site${layout.greensBng?.[0] ? `, with a green of ${Math.round(geo.area(layout.greensBng[0])).toLocaleString("en-GB")} m²` : ""}`, null, "Our figure. The council’s open space officer sets the real one");
  return out;
}
