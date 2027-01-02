"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { chooseByArrows } from "./arrowKeys";
import { Icon, type IconName } from "./icons";
import { setTheme, useTheme } from "./theme";

const BUTTON = {
  primary: "bg-go text-on-go hover:bg-go-deep",
  plain: "border border-rule bg-sheet text-ink hover:border-edge",
  quiet: "text-blue hover:bg-blue-soft",
} as const;

export function Button({ kind = "plain", className = "", children, ...rest }: { kind?: keyof typeof BUTTON } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-md px-3 font-medium whitespace-nowrap disabled:pointer-events-none disabled:opacity-40 pointer-coarse:min-h-11 ${BUTTON[kind]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className = "", ...rest }: { icon: IconName; label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-9 shrink-0 place-items-center text-ink hover:text-blue disabled:pointer-events-none disabled:opacity-35 pointer-coarse:size-11 ${className}`}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

/** Light or dark: the word is the one it changes to. */
export function Themes({ className = "" }: { className?: string }) {
  const other = useTheme() === "dark" ? "light" : "dark";
  return (
    <Button kind="quiet" aria-label={`Use ${other} colours`} className={className} onClick={() => setTheme(other)}>
      {other === "light" ? "Light" : "Dark"}
    </Button>
  );
}

/** Pick one of a few. */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const isOne = options.some((o) => o.value === value);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={chooseByArrows} className="flex rounded-md border border-rule bg-well p-0.5">
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value || (!isOne && i === 0) ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={`min-h-8 flex-1 rounded-[5px] px-2 font-medium pointer-coarse:min-h-10 ${o.value === value ? "bg-sheet text-ink shadow-[0_0_0_1px_var(--edge)]" : "text-ink-2 hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, note }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; note?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-start justify-between gap-4 py-2 text-left">
      <span>
        <span className="block font-medium">{label}</span>
        {note && <span className="block text-ink-2">{note}</span>}
      </span>
      <span className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full ${checked ? "bg-blue" : "bg-edge"}`}>
        <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-sheet ${checked ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

export function Stepper({ label, value, onChange, max = 20 }: { label: string; value: number; onChange: (v: number) => void; max?: number }) {
  return (
    <span className="inline-flex items-center rounded-md border border-rule bg-sheet">
      <IconButton icon="minus" label={`Less: ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)} />
      <span className="w-6 text-center font-medium">{value}</span>
      <IconButton icon="plus" label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} />
    </span>
  );
}

interface OwnNumber {
  /** null = using `fallback`. */
  value: number | null;
  /** Our own figure. null = we have none. */
  fallback: number | null;
  prefix?: string;
  suffix?: string;
  onCommit: (v: number | null) => void;
}
const inWords = (n: number | null) => (n === null ? "" : n.toLocaleString("en-GB"));

/**
 * A number with our own figure as its default. Empty it to go back to ours.
 * Commits on Enter or when you leave it.
 */
export function NumberInput({ id, label, value, fallback, prefix, suffix, min, max, onCommit }: OwnNumber & { id?: string; label?: string; min: number; max: number }) {
  const shown = value ?? fallback;
  const [text, setText] = useState(inWords(shown));
  // Follow changes made elsewhere: undo, a new default, another site.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setText(inWords(shown)), [shown]);
  const commit = () => {
    const n = Number(text.replace(/[£,%\s]/g, ""));
    const kept = text.trim() === "" || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, n));
    setText(inWords(kept ?? fallback));
    const next = kept === fallback ? null : kept;
    // Leaving the box after pressing Enter isn't a second change, or Undo would need pressing twice.
    if (next !== value) onCommit(next);
  };
  return (
    <span className="ml-auto flex h-9 w-36 max-w-full shrink-0 items-center gap-1 rounded-md border border-edge bg-sheet px-2.5 focus-within:border-blue focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-blue pointer-coarse:h-11">
      {prefix && <span className="text-ink-2">{prefix}</span>}
      <input
        id={id}
        aria-label={label}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="w-full min-w-0 bg-transparent text-right font-medium outline-none"
      />
      {suffix && <span className="text-ink-2">{suffix}</span>}
    </span>
  );
}

/** One press back to our figure, there only once it's been changed. */
export function BackToOurs({ value, fallback, prefix, suffix, onCommit }: OwnNumber) {
  if (value === null || fallback === null) return null;
  return (
    <button type="button" onClick={() => onCommit(null)} className="min-h-6 font-medium text-blue">
      Back to {prefix}
      {inWords(fallback)}
      {suffix}
    </button>
  );
}

export function NumberField({ label, note, ...field }: OwnNumber & { label: string; note?: ReactNode; min: number; max: number }) {
  const id = useId();
  const changed = field.value !== null && field.fallback !== null;
  return (
    <div className="flex flex-wrap items-center gap-3 py-2">
      <span className="flex-1 basis-28">
        <label htmlFor={id} className="block font-medium">
          {label}
        </label>
        {changed ? <BackToOurs {...field} /> : note && <span className="block text-ink-2">{note}</span>}
      </span>
      <NumberInput id={id} {...field} />
    </div>
  );
}

/** A ruled block of a panel. */
export function Block({ title, aside, children }: { title?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-rule px-5 py-4 last:border-b-0">
      {(title || aside) && (
        <div className="mb-2 flex min-h-6 items-center justify-between gap-3">
          {title && <h2 className="text-[0.9375rem] font-semibold">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** The colour a kind of home has on the plan. */
export function Swatch({ colour }: { colour: string }) {
  return <span className="size-3.5 shrink-0 rounded-[3px] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.25)]" style={{ background: colour }} aria-hidden />;
}

/** Label on the left, figure on the right. */
export function Line({ label, children, note }: { label: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right font-medium">
        {children}
        {note && <span className="block font-normal text-ink-2">{note}</span>}
      </dd>
    </div>
  );
}

/** A title and a figure. With `onLook` the figure is blue and the plan shows where it comes from. */
export function FigureRow({ title, figure, verdict, looking = false, onLook }: { title: string; figure: ReactNode; verdict?: Verdict; looking?: boolean; onLook?: () => void }) {
  const inside = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        {verdict && <VerdictMark verdict={verdict} quiet />}
        <span>{title}</span>
      </span>
      <span data-figure className={`ml-auto font-medium whitespace-nowrap ${onLook ? "text-blue" : ""}`}>
        {figure}
      </span>
    </>
  );
  // Too long for one line, in large text say, and the figure goes under its title. Neither is ever cut short.
  const look = "flex flex-wrap items-center gap-x-3";
  if (!onLook) return <div className={`${look} py-1 pointer-coarse:min-h-9`}>{inside}</div>;
  return (
    <button type="button" aria-pressed={looking} title="Show it on the plan" onClick={onLook} className={`${look} -mx-2 w-[calc(100%+1rem)] rounded-md px-2 py-1 text-left pointer-coarse:min-h-9 ${looking ? "bg-blue-soft" : "hover:bg-well"}`}>
      {inside}
    </button>
  );
}

export function Note({ kind = "plain", children, role }: { kind?: "plain" | "warn" | "fail"; children: ReactNode; role?: "alert" | "status" }) {
  const look = kind === "fail" ? "bg-red-soft text-red" : kind === "warn" ? "bg-warn-soft text-warn" : "bg-well text-ink-2";
  return (
    <div role={role} className={`rounded-md px-3 py-2.5 ${look}`}>
      {children}
    </div>
  );
}

export type Verdict = "pass" | "warn" | "fail";
const VERDICT: Record<Verdict, { color: string; d: string; word: string }> = {
  pass: { color: "text-pass", d: "M4.5 8.3 7 10.8l4.5-5.3", word: "Met" },
  warn: { color: "text-warn", d: "M8 4.5v4.3M8 11.3v.1", word: "Check" },
  fail: { color: "text-red", d: "M5.5 5.5l5 5M10.5 5.5l-5 5", word: "Not met" },
};

/** Pass, check or fail: always a shape as well as a colour. In a list, `quiet` only marks what needs a look: a rule that's met is said, not drawn. */
export function VerdictMark({ verdict, quiet = false }: { verdict: Verdict; quiet?: boolean }) {
  const { color, d, word } = VERDICT[verdict];
  if (quiet && verdict === "pass") return <span className="sr-only">{word} </span>;
  return (
    <svg viewBox="0 0 16 16" fill="none" className={`size-4 shrink-0 ${color}`} role="img" aria-label={word}>
      <circle cx={8} cy={8} r={7.25} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={1.3} />
      <path d={d} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
