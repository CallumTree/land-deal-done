"use client";

// Full-screen pictures of one place from one spot, where one turns into the
// next: a field, then its design, then the homes. `Opening` plays once and
// can then be flicked through. `Scrolled` changes as the words go past.

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Picture } from "./pictures";

/** One picture filling its box. The browser fetches only the shape that suits the screen. */
export function Photo({ of, shown = true, first = false, onReady }: { of: Picture; shown?: boolean; first?: boolean; onReady?: () => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });
  useEffect(() => {
    // It may have arrived before this page woke up.
    if (ref.current?.complete && ref.current.naturalWidth > 0) ready.current?.();
  }, []);
  return (
    <picture>
      <source media="(orientation: portrait)" srcSet={of.tall.src} width={of.tall.width} height={of.tall.height} />
      {/* Already sized and squeezed by scripts/pictures, and it needs a second shape for phones, so not next/image. */}
      <img
        ref={ref}
        src={of.wide.src}
        width={of.wide.width}
        height={of.wide.height}
        alt={of.alt}
        aria-hidden={!shown}
        loading={first ? "eager" : "lazy"}
        fetchPriority={first ? "high" : "auto"}
        decoding="async"
        onLoad={() => ready.current?.()}
        className={`absolute inset-0 size-full object-cover transition-opacity duration-[1600ms] ease-in-out ${shown ? "opacity-100" : "opacity-0"}`}
      />
    </picture>
  );
}

/** Darkens the bottom so words can be read, and so one picture runs into the next. */
export const Shade = ({ side = false }: { side?: boolean }) => (
  <>
    <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,#000_0%,rgb(0_0_0/0.7)_20%,rgb(0_0_0/0.25)_42%,transparent_58%),linear-gradient(to_bottom,rgb(0_0_0/0.35),transparent_16%)]" />
    {/* For a picture with lights where the words go. On a phone they're below it. */}
    {side && <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(62%_58%_at_4%_80%,rgb(0_0_0/0.85),rgb(0_0_0/0.6)_50%,transparent)] max-md:hidden" />}
  </>
);

export interface Moment {
  picture: Picture;
  label: string;
}

const HOLD_MS = 2600;

export function Opening({ moments, children }: { moments: Moment[]; children: ReactNode }) {
  const [at, setAt] = useState(0);
  const [ready, setReady] = useState<boolean[]>([]);
  const [playing, setPlaying] = useState(true);
  const last = moments.length - 1;
  const loaded = (i: number) => setReady((r) => (r[i] ? r : Object.assign([...r], { [i]: true })));

  useEffect(() => {
    // Never turn to a picture that hasn't arrived.
    if (!playing || at === last || !ready[at] || !ready[at + 1]) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setAt(still ? last : at + 1), still ? 0 : HOLD_MS);
    return () => clearTimeout(t);
  }, [at, last, playing, ready]);

  return (
    <section className="relative flex min-h-svh flex-col justify-end overflow-hidden bg-black">
      {moments.map((m, i) => (
        // The rest wait for the first, so that is on screen as soon as it can be.
        (i === 0 || ready[0]) && <Photo key={m.label} of={m.picture} first shown={i <= at} onReady={() => loaded(i)} />
      ))}
      <Shade />
      <div className="relative mx-auto grid w-full max-w-[100rem] items-end gap-8 px-5 pt-20 pb-8 md:grid-cols-[minmax(0,1fr)_auto] md:px-12 md:pb-14 short:grid-cols-[minmax(0,1fr)_auto] short:pb-6">
        <div>{children}</div>
        <div role="group" aria-label="The same field, three times" className="flex gap-3 md:w-80 short:w-60">
          {moments.map((m, i) => (
            <button
              key={m.label}
              type="button"
              aria-pressed={i === at}
              onClick={() => {
                setPlaying(false);
                setAt(i);
              }}
              className={`min-h-11 flex-1 border-t-2 pt-2 text-left text-sm transition-colors ${i === at ? "border-white text-white" : "border-white/30 text-white/70 hover:border-white/60 hover:text-white"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Scrolled({ scenes }: { scenes: { picture: Picture; words: ReactNode }[] }) {
  const [at, setAt] = useState(0);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    // Whichever block of words crosses the lower part of the screen has its picture up.
    const watch = new IntersectionObserver((seen) => seen.forEach((e) => e.isIntersecting && setAt(blocks.current.indexOf(e.target as HTMLDivElement))), { rootMargin: "-62% 0px -37% 0px" });
    blocks.current.forEach((b) => b && watch.observe(b));
    return () => watch.disconnect();
  }, []);
  return (
    <section className="relative bg-black">
      <div className="sticky top-0 h-svh overflow-hidden">
        {scenes.map((s, i) => (
          <Photo key={i} of={s.picture} shown={i <= at} />
        ))}
        <Shade />
      </div>
      <div className="relative -mt-[100svh]">
        {scenes.map((s, i) => (
          <div
            key={i}
            ref={(el) => {
              blocks.current[i] = el;
            }}
            className="mx-auto flex min-h-svh w-full max-w-[100rem] flex-col justify-end px-5 pb-16 md:px-12 md:pb-24"
          >
            {s.words}
          </div>
        ))}
      </div>
    </section>
  );
}
