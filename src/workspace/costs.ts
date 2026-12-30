// The appraisal's lines, put together for the screen: the few titles shown
// first, what sits under each, and which of the user's own figures sets it.

import type { CostLine, Metrics } from "@/engine/types";
import type { Money } from "@/lib/siteState";
import { gbp, gbpShort, plural } from "@/ui/format";

export type RateKey = Exclude<keyof Money, "band">;
interface Rate {
  key: RateKey;
  min: number;
  max: number;
}
export const RATES: Record<CostLine["id"], Rate> = {
  build: { key: "buildPerSqm", min: 300, max: 10000 },
  roads: { key: "roadPerM", min: 0, max: 20000 },
  externals: { key: "plotWorksPerHome", min: 0, max: 200000 },
  walls: { key: "wallPerSqm", min: 0, max: 5000 },
  earth: { key: "earthPerM3", min: 0, max: 500 },
  away: { key: "awayPerM3", min: 0, max: 500 },
  drainage: { key: "drainagePerHome", min: 0, max: 100000 },
  s106: { key: "s106PerHome", min: 0, max: 200000 },
  cil: { key: "cilPerSqm", min: 0, max: 2000 },
  extra: { key: "extraPerHome", min: 0, max: 200000 },
  fees: { key: "designFeesPercent", min: 0, max: 50 },
  marketing: { key: "marketingPercent", min: 0, max: 50 },
  legal: { key: "legalPerHome", min: 0, max: 50000 },
  "land-fees": { key: "landFeesPercent", min: 0, max: 50 },
  contingency: { key: "contingencyPercent", min: 0, max: 50 },
  finance: { key: "financePercent", min: 0, max: 50 },
  profit: { key: "profitPercent", min: 0, max: 60 },
};

const GROUPS: { label: string; ids: CostLine["id"][] }[] = [
  { label: "Building", ids: ["build"] },
  { label: "Roads and outside works", ids: ["roads", "externals", "walls", "earth", "away", "drainage"] },
  { label: "Council contributions", ids: ["s106", "cil"] },
  { label: "Extras", ids: ["extra"] },
  { label: "Fees and selling", ids: ["fees", "marketing", "legal", "land-fees"] },
  { label: "Contingency", ids: ["contingency"] },
  { label: "Finance", ids: ["finance"] },
  { label: "Profit", ids: ["profit"] },
];
export interface CostGroup {
  label: string;
  lines: CostLine[];
  amount: number;
}
export function costGroups(m: Metrics, extras = "Extras"): CostGroup[] {
  return GROUPS.map(({ label, ids }) => {
    const lines = ids.flatMap((id) => m.costLines.filter((l) => l.id === id));
    return { label: ids[0] === "extra" ? extras : label, lines, amount: lines.reduce((t, l) => t + l.amount, 0) };
  });
}

/** Each to the nearest £1,000 or so, and still adding up: what rounding leaves over goes to the ones nearest to it. */
export function toThousands(parts: number[]): number[] {
  const down = parts.map((p) => Math.floor(p / 1000));
  const left = Math.round(parts.reduce((t, p) => t + p, 0) / 1000) - down.reduce((t, d) => t + d, 0);
  const up = new Set(parts.map((p, i) => ({ i, over: p / 1000 - down[i] })).sort((a, b) => b.over - a.over).slice(0, left).map(({ i }) => i));
  return down.map((d, i) => (d + (up.has(i) ? 1 : 0)) * 1000);
}

const n = (v: number) => Math.round(v).toLocaleString("en-GB");
/** How much of it there is: "4,560 m²", "51 homes", "of sales, £12.41m". */
export const quantityOf = (l: CostLine) => (l.per === "%" ? `of ${l.of}, ${gbpShort(l.quantity)}` : l.per === "home" ? plural(l.quantity, "home") : `${n(l.quantity)} ${l.per}`);
/** The whole sum in a few words, for paper. */
export const workedOut = (l: CostLine) => (l.per === "%" ? `${l.rate}% of ${l.of}` : l.per === "home" ? `${gbp(l.rate)} a home` : `${n(l.quantity)} ${l.per} at ${gbp(l.rate)}`);

/** The ends of the range, below nothing included: the land value beside them can be, and has to sit between them. */
export const endsOf = ({ low, high }: { low: number; high: number }) => [low, high].map((v) => gbpShort(v));
export const signed = (v: number, format: (n: number) => string = gbpShort) => `${v < 0 ? "−" : "+"}${format(Math.abs(v))}`;
