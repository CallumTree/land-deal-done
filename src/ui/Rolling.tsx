"use client";

import { useLayoutEffect, useRef } from "react";
import { easeOut, lessMotion } from "./motion";

const ROLL_MS = 420;
const whole = (n: number) => String(Math.round(n));

/**
 * A figure that counts to its new value, so a change is seen to have
 * happened. `still` puts it straight there: while something is being
 * dragged the figure has to be the one for where it is now.
 * `countUp` starts the first one from nought, over that many ms.
 */
export function Rolling({ value, format = whole, still = false, countUp }: { value: number; format?: (n: number) => string; still?: boolean; countUp?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current ?? (countUp ? 0 : value);
    const ms = shown.current === null ? (countUp ?? 0) : ROLL_MS;
    if (still || from === value || lessMotion()) {
      shown.current = value;
      el.textContent = format(value);
      delete el.dataset.rolling;
      return;
    }
    const began = performance.now();
    let frame = 0;
    el.dataset.rolling = "";
    // Written straight to the page: a render for every frame would be far more work.
    const roll = () => {
      const k = Math.min(1, (performance.now() - began) / ms);
      shown.current = k === 1 ? value : from + (value - from) * easeOut(k);
      el.textContent = format(shown.current);
      if (k < 1) frame = requestAnimationFrame(roll);
      else delete el.dataset.rolling;
    };
    roll();
    return () => cancelAnimationFrame(frame);
    // The same figure in another format is still the same figure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, still]);
  return <span ref={ref}>{format(value)}</span>;
}
