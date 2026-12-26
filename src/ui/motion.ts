// The few things every movement in the app shares.

/** Somebody who has asked their device for less movement gets the result, not the journey. */
export const lessMotion = () => typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Quick to answer, gentle to stop. 0 to 1. */
export const easeOut = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
/** For something travelling from one place to another: a soft start and a soft stop. */
export const easeInOut = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
};
