import type { LandRange } from "@/lib/landRange";
import { endsOf } from "./costs";

/** Where the land value sits between the least and the most it's likely to be. */
export function LikelyRange({ range, mid }: { range: LandRange; mid: number }) {
  const [low, high] = [Math.max(0, range.low), Math.max(0, range.high)];
  const [from, to] = endsOf(range);
  return (
    <div className="pt-1.5">
      <div className="relative mb-2 h-1.5 rounded-full bg-edge/60" aria-hidden>
        <span className="absolute -top-1.5 h-4.5 w-1 -translate-x-1/2 rounded-full bg-ink outline-2 outline-sheet" style={{ left: `${high > low ? Math.min(100, Math.max(0, ((mid - low) / (high - low)) * 100)) : 50}%` }} />
      </div>
      <p className="flex justify-between font-medium">
        <span>{from}</span>
        <span className="sr-only">to</span>
        <span>{to}</span>
      </p>
    </div>
  );
}
