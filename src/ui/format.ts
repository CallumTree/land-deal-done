export const gbp = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;

/** For headline figures: £2.41m, £840k. Never more exact than the estimate behind it. */
export function gbpShort(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 999_500) return `${sign}£${(abs / 1e6).toFixed(2)}m`;
  if (abs >= 1000) return `${sign}£${Math.round(abs / 1000)}k`;
  return `${sign}£${Math.round(abs)}`;
}

export const hectares = (m2: number) => (m2 / 10000).toFixed(2);
export const acres = (m2: number) => (m2 / 4046.856).toFixed(2);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
