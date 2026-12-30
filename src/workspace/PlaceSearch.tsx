"use client";

import { useEffect, useRef, useState } from "react";
import type { BNGPoint } from "@/engine/types";
import { findPlaces, type FoundPlace } from "@/lib/places";
import { Icon } from "@/ui/icons";

/** Longer than this and the search isn't going to answer. */
const PATIENCE_MS = 8000;

/** Type a postcode or place; pick one; the map goes there. */
export function PlaceSearch({ onFound }: { onFound: (v: { center: BNGPoint; resolution: number }) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<FoundPlace[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<AbortController | null>(null);
  const picked = useRef("");

  const look = async (goStraightThere: boolean) => {
    latest.current?.abort();
    const stop = (latest.current = new AbortController());
    const q = text.trim();
    if (!q) return setFound(null);
    try {
      const places = await findPlaces(q, AbortSignal.any([stop.signal, AbortSignal.timeout(PATIENCE_MS)]));
      if (stop.signal.aborted) return;
      setProblem(null);
      if (goStraightThere && places.length > 0) go(places[0]);
      else setFound(places);
    } catch {
      if (!stop.signal.aborted) setProblem("Search isn’t working right now. You can still move the map by hand.");
    }
  };
  const go = (p: FoundPlace) => {
    picked.current = p.label;
    setText(p.label);
    setFound(null);
    onFound(p);
  };

  useEffect(() => {
    if (text.trim().length < 3 || text === picked.current) return;
    // Enter may have gone straight there in the meantime.
    const t = setTimeout(() => text !== picked.current && look(false), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        look(true);
      }}
    >
      <label className="flex h-11 items-center gap-2.5 rounded-md border border-edge bg-sheet px-3 focus-within:border-blue focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-blue">
        <Icon name="search" className="text-ink-2" />
        <input
          type="search"
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value) setFound(null);
          }}
          placeholder="Postcode, town or grid reference"
          aria-label="Find a place"
          autoComplete="off"
          enterKeyHint="search"
          className="w-full min-w-0 bg-transparent outline-none placeholder:text-ink-2 [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {problem && <p role="alert" className="mt-2 text-warn">{problem}</p>}
      {found && text.trim().length >= 3 && (
        <ul className="mt-1 divide-y divide-rule rounded-md border border-rule bg-sheet">
          {found.length === 0 && <li className="px-3 py-2.5 text-ink-2">Nothing found for “{text.trim()}”. Try the postcode.</li>}
          {found.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => go(p)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left hover:bg-well">
                <span className="font-medium">{p.label}</span>
                <span className="text-right text-ink-2">{p.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
