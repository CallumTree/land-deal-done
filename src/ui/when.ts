/** "Today, 10:42", "Yesterday, 09:15" or "3 December 2026". */
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const ago = Math.round((day(now) - day(d)) / 86_400_000);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return ago === 0 ? `Today, ${time}` : ago === 1 ? `Yesterday, ${time}` : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** "29 December 2026", from "2026-12-29". */
export const onDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
