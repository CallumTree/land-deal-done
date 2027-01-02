// Which of the designs worked out are offered, and what each is called.
// Plain sums on plain figures, so the page can use it without the engine.

export type DesignLabel = "Best value" | "Most homes";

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

/** The best first, then the one with most homes where that's clearly more. `stay`: the design on screen now, kept unless something is clearly better. */
export function offered<T extends WorkedOut>(designs: T[], stay?: T): (T & { label: DesignLabel })[] {
  const done = [...designs].sort((a, b) => b.score - a.score);
  if (stay) {
    // Redrawing the whole site for one more home in fifty is a jolt, not an improvement.
    if (done.length === 0 || done[0].score - stay.score < WORTH_MOVING * Math.abs(stay.score)) done.unshift(stay);
    else done.push(stay);
  }
  if (done.length === 0) return [];
  const [best] = done;
  const most = done.reduce((a, b) => (b.homes - b.offMix > a.homes - a.offMix ? b : a), best);
  const options: (T & { label: DesignLabel })[] = [{ ...best, label: "Best value" }];
  if (most.homes >= best.homes + Math.max(2, best.homes * 0.02)) options.push({ ...most, label: "Most homes" });
  return options;
}
