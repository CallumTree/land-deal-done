"use client";

// Sheets of paper on screen, exactly as they print. "Save as PDF" is the
// browser's own print, so there is nothing to install and nothing leaves
// the user's computer. Sheets can be different sizes in one document.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, IconButton } from "@/ui/controls";
import { Mark } from "@/ui/icons";

/** Width and height, mm. The names are matched by @page rules in globals.css. */
export const PAPER = { a4: [210, 297], a3: [420, 297], a2: [594, 420], a1: [841, 594], a0: [1189, 841] } as const;
export type Paper = keyof typeof PAPER;
export const paperName = (p: Paper) => p.toUpperCase();

const MM_TO_PX = 96 / 25.4;
const MARGIN = 12;

export function PaperView({ title, saveAs, onClose, children }: { title: string; saveAs: string; onClose: () => void; children: ReactNode }) {
  const view = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  // Everything behind is out of reach while this is open. Not a <dialog>: the browser holds an open one
  // out of the page's flow, and sheets of different sizes only print from in it.
  useLayoutEffect(() => {
    const from = document.activeElement;
    const behind = [...document.body.children].filter((el) => el !== view.current && el instanceof HTMLElement && !el.inert) as HTMLElement[];
    for (const el of behind) el.inert = true;
    // The sheets, so Page Down and the arrows read them straight away.
    sheets.current?.focus();
    return () => {
      for (const el of behind) el.inert = false;
      if (from instanceof HTMLElement) from.focus();
    };
  }, []);
  // Listening by the time it's on screen. An ordinary effect waits its turn, and drawing six sheets is a long wait.
  useLayoutEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The browser names the PDF after the page.
  const print = () => {
    const was = document.title;
    document.title = saveAs.replace(/[^\p{L}\p{N} .,-]/gu, "");
    window.print();
    document.title = was;
  };
  return createPortal(
    <div ref={view} data-report role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-board print:static print:block print:bg-white">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-rule bg-sheet px-3 py-2 print:hidden">
        <IconButton icon="close" label="Close" onClick={onClose} />
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <Button kind="primary" icon="print" className="ml-auto" onClick={print}>
          Save as PDF
        </Button>
      </div>
      <div ref={sheets} tabIndex={0} role="group" aria-label="Pages" className="flex-1 overflow-y-auto py-4 -outline-offset-2 print:outline-none print:overflow-visible print:py-0">
        <div className="paper mx-auto text-[10pt] leading-[1.42] text-ink">{children}</div>
      </div>
    </div>,
    document.body
  );
}

/** One sheet, shrunk to fit the screen but never when it prints. */
export function Sheet({ size = "a4", foot, children }: { size?: Paper; foot: { title: string; date: string; n: number; pages: number }; children: ReactNode }) {
  const [width, height] = PAPER[size];
  const holder = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => setZoom(Math.min(1, ((holder.current?.clientWidth ?? 9999) - 16) / (width * MM_TO_PX)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [width]);
  return (
    <div ref={holder} className={`sheet-${size} mb-4 last:mb-0 print:mb-0`}>
      <section
        className="relative mx-auto flex flex-col bg-sheet shadow-lift print:shadow-none print:[zoom:1]!"
        style={{ zoom, width: `${width}mm`, minHeight: `${height}mm`, padding: `${MARGIN}mm ${MARGIN}mm 20mm` }}
      >
        {children}
        <footer className="absolute bottom-[8mm] flex items-center gap-2 border-t border-rule pt-2 text-[8pt] text-ink-2" style={{ insetInline: `${MARGIN}mm` }}>
          <Mark className="size-3.5" />
          <span className="flex-1">
            {foot.title}, {foot.date}
          </span>
          <span>
            {foot.n} of {foot.pages}
          </span>
        </footer>
      </section>
    </div>
  );
}

export const H = ({ children }: { children: ReactNode }) => <h2 className="wide mt-7 mb-2.5 text-[14pt] font-bold first:mt-0">{children}</h2>;

export function Cell({ label, small, children }: { label: string; small?: boolean; children: ReactNode }) {
  return (
    <div className="border-l border-ink px-2.5 py-2 first:border-l-0">
      <p className="text-[7.5pt] text-ink-2">{label}</p>
      <p className={`${small ? "text-[9pt] font-medium" : "wide text-[15pt] leading-tight font-bold"}`}>{children}</p>
    </div>
  );
}

/** North, and a bar of a round length close to 40mm. */
export function NorthAndScale({ scale }: { scale: number }) {
  const barM = [5, 10, 20, 25, 50, 100, 200, 250, 500].reduce((best, m) => (Math.abs((m * 1000) / scale - 40) < Math.abs((best * 1000) / scale - 40) ? m : best));
  return (
    <div className="absolute bottom-0 left-0 flex items-end gap-3 border-t border-r border-ink bg-sheet px-2.5 py-2 text-[7.5pt]">
      <svg viewBox="0 0 14 22" className="h-6 w-4" aria-hidden>
        <path d="M7 1 12 21 7 17.5 2 21Z" fill="none" stroke="currentColor" strokeLinejoin="round" />
        <path d="M7 1 7 17.5 2 21Z" fill="currentColor" />
      </svg>
      <div>
        <div className="mb-0.5 flex justify-between">
          <span>0</span>
          <span>{barM} m</span>
        </div>
        <div className="flex h-1.5 border border-ink" style={{ width: `${(barM * 1000) / scale}mm` }}>
          <span className="w-1/2 bg-ink" />
        </div>
      </div>
    </div>
  );
}
