import type { KeyboardEvent } from "react";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * For a row of tabs, or a pick-one list: arrows, Home and End move to
 * another and choose it. Only the chosen one is a stop for Tab.
 */
export function chooseByArrows(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]:not(:disabled), [role=tab]:not(:disabled)")];
  const at = all.indexOf(e.target as HTMLElement);
  if (at < 0) return;
  const to = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : e.key in STEP ? (at + STEP[e.key] + all.length) % all.length : null;
  if (to === null) return;
  e.preventDefault();
  if (to === at) return;
  all[to].focus();
  all[to].click();
}
