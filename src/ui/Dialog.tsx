"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconButton } from "./controls";

/** One question at a time, over whatever is on screen. Escape, or a press outside it, closes it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    // The browser picks the close button. If there's something to type, start there.
    el?.querySelector("input")?.focus();
    // Next keeps the last page alive but hidden. An open dialog on it would
    // block every press on the page you've gone to.
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={(e) => !e.currentTarget.open && onClose()}
      onPointerDown={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-ink/80 bg-sheet p-0 text-ink shadow-lift backdrop:bg-[rgb(19_33_42/0.45)]"
    >
      <div className="p-6">
        <div className="mb-2 flex items-start justify-between gap-4">
          <h2 id={id} className="wide text-xl leading-snug font-bold text-balance">
            {title}
          </h2>
          <IconButton icon="close" label="Close" className="-mt-1.5 -mr-2.5" onClick={() => ref.current?.close()} />
        </div>
        {children}
      </div>
    </dialog>
  );
}
