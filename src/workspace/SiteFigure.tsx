import { ARRIVAL_MS } from "@/map/drawing/arrival";
import { Rolling } from "@/ui/Rolling";
import type { Site } from "./useSite";

/**
 * A headline figure for the site. The first ones count up while the design
 * draws itself. After that they roll to the new one, but never mid-drag.
 */
export function SiteFigure({ s, value, format }: { s: Site; value: number; format?: (n: number) => string }) {
  return <Rolling value={value} format={format} still={s.isDragging} countUp={s.isArriving ? ARRIVAL_MS : undefined} />;
}
