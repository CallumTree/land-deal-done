// Small line icons, drawn on a 16px grid to one stroke weight.

const PATHS = {
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM10.6 10.6 14 14",
  undo: "M3 6h7a3.5 3.5 0 0 1 0 7H7M3 6l3-3M3 6l3 3",
  redo: "M13 6H6a3.5 3.5 0 0 0 0 7h3M13 6l-3-3M13 6l-3 3",
  plus: "M8 3v10M3 8h10",
  minus: "M3 8h10",
  close: "M4 4l8 8M12 4l-8 8",
  fit: "M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4",
  sun: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1.1 1.1M11.9 11.9 13 13M13 3l-1.1 1.1M4.1 11.9 3 13",
  moon: "M13.5 9.5A6 6 0 0 1 6.5 2.5 6 6 0 1 0 13.5 9.5Z",
  chevron: "M4 6l4 4 4-4",
  site: "M3 4.5 9 2l4.5 4-2 7-7.5-1Z",
  design: "M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5",
  costs: "M11 4.2A2.8 2.8 0 0 0 6 6v3.5C6 11 5.2 12.3 4 13h7.5M4 8.5h5",
  planning: "M5.5 3H4v11.5h8V3h-1.5M5.5 1.5h5v3h-5ZM5.8 9.2l1.6 1.6 2.9-3.2",
  report: "M4 1.5h5.5L12.5 4.5v10H4ZM9.5 1.5v3h3M6 8h4.5M6 11h4.5",
  look: "M8 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3",
  lorry: "M1.5 3.5h8v7.5h-8ZM9.5 6.5h2.8l2.2 2.3V11h-5M4 13.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2ZM12 13.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z",
  bin: "M3 4.5h10M6.5 4.5V2.5h3v2M4.5 4.5l.5 9h6l.5-9",
  print: "M4.5 6V2h7v4M4.5 11.5h-2V6h11v5.5h-2M4.5 9.5h7V14h-7Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`size-4 shrink-0 ${className}`} aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The mark: a red-lined site with a road into it. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden>
      <path d="M4 7.5 13.5 3l7 6.5L17.5 20 5.5 21Z" stroke="var(--red)" strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M11.5 20.5 12 13.5M12 13.5l4.5-2.5M12 13.5 8.5 10" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
    </svg>
  );
}
