// Which of the designs worked out are offered, and what each is called.
// Plain sums on plain figures, so the page can use it without the engine.

export type DesignLabel = "Best value" | "Through road" | "One way in" | "Most homes" | "Most green";

export interface WorkedOut {
  homes: number;
  /** Of those, how many are over their share of the mix. */
  offMix: number;
  /** Length of new road, m. */
  roadM: number;
  /** Share of the site with no plot or road on it, 0 to 100. */
  openPercent: number;
  /** Homes in the mix, less what their roads cost. */
  score: number;
}

/** How much better a new design has to be before it takes over from the one on screen. */
const WORTH_MOVING = 0.02;

/** The best first, then any that are clearly different. `stay`: the design on screen now, kept unless something is clearly better. */
export function offered<T extends WorkedOut>(designs: T[], stay: T | undefined, hasTwoWaysIn: (d: T) => boolean): (T & { label: DesignLabel })[] {
  const done = [...designs].sort((a, b) => b.score - a.score);
  if (stay) {
    // Redrawing the whole site for one more home in fifty is a jolt, not an improvement.
    if (done.length === 0 || done[0].score - stay.score < WORTH_MOVING * Math.abs(stay.score)) done.unshift(stay);
    else done.push(stay);
  }
  if (done.length === 0) return [];
  const [best] = done;
  // The others only earn a place by being clearly different, without giving up more than a fifth of the homes.
  const others = done.filter((d) => d.homes >= best.homes * 0.8 && d.homes > 0);
  const most = others.reduce((a, b) => (b.homes - b.offMix > a.homes - a.offMix ? b : a), best);
  const green = others.reduce((a, b) => (b.openPercent > a.openPercent ? b : a), best);
  const options: (T & { label: DesignLabel })[] = [{ ...best, label: "Best value" }];
  // Where a second way in is possible there's always the choice: the council may want a through road, or its highways officer may not agree to one.
  const other = others.find((d) => hasTwoWaysIn(d) !== hasTwoWaysIn(best));
  if (other) options.push({ ...other, label: hasTwoWaysIn(best) ? "One way in" : "Through road" });
  if (most !== other && most.homes >= best.homes + Math.max(2, best.homes * 0.02)) options.push({ ...most, label: "Most homes" });
  if (green !== other && green !== most && green.openPercent > best.openPercent + 3) options.push({ ...green, label: "Most green" });
  return options;
}
