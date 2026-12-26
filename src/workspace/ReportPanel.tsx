"use client";

import { useEffect, useId, useState } from "react";
import { PlanSvg } from "@/map/PlanSvg";
import { PlanningPack } from "@/report/PlanningPack";
import { Report } from "@/report/Report";
import { Block, Button, Note } from "@/ui/controls";
import type { Site } from "./useSite";

const BY_KEY = "arnor.preparedBy";

/** The CAD file, made here and handed straight to the browser. */
async function downloadCad(s: Site, title: string) {
  const [{ siteDxf }, { plotRows }, { contoursIn, contourStep }] = await Promise.all([import("@/lib/pack/dxf"), import("@/lib/pack/schedule"), import("@/map/contours")]);
  const layout = s.output!.layout;
  const site = s.site.boundary;
  const dxf = siteDxf({
    title,
    date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    site,
    layout,
    rows: plotRows(layout, s.levels),
    levels: s.levels,
    contours: s.ground && s.slope ? contoursIn(s.ground, site, contourStep(s.slope.high.z - s.slope.low.z)) : [],
    clear: s.mapZones,
    pipes: s.site.pipes,
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([dxf], { type: "image/vnd.dxf" }));
  a.download = `${title.replace(/[^\p{L}\p{N} .,-]/gu, "")}.dxf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export function ReportPanel({ s }: { s: Site }) {
  const [open, setOpen] = useState<"report" | "pack" | null>(null);
  const [by, setBy] = useState("");
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBy(localStorage.getItem(BY_KEY) ?? "");
    } catch {}
  }, []);
  const title = s.name.trim() || s.defaultName;

  if (!s.output || s.homes === 0) return <Block><p className="text-ink-2">{s.output ? "The report needs a layout with homes on it." : "The report is ready once homes are placed."}</p></Block>;
  return (
    <>
      <Block>
        <h2 className="wide mb-1 text-xl font-bold">Report</h2>
        <p className="mb-4 text-ink-2">For a partner, an agent or a lender: the plan, the homes, the money and where every figure comes from.</p>
        <button type="button" onClick={() => setOpen("report")} aria-label="Open the report" className="paper group mb-4 block w-full rounded-md border border-rule bg-board p-5">
          <span className="mx-auto block aspect-[210/297] w-40 bg-sheet p-2.5 text-left shadow-lift transition-transform group-hover:-translate-y-0.5">
            <span className="wide block truncate text-[9px] font-bold text-ink">{title}</span>
            <PlanSvg boundary={s.site.boundary} layout={s.output.layout} mPerPx={0.61} className="mt-1.5 h-28 w-full border border-ink" label="" />
            <span className="mt-1.5 grid grid-cols-2 gap-1" aria-hidden>
              {[...Array(6)].map((_, i) => (
                <span key={i} className="h-1 bg-rule" />
              ))}
            </span>
          </span>
        </button>
        <Button kind="primary" className="w-full" onClick={() => setOpen("report")}>
          Open the report
        </Button>
      </Block>
      <Block title="Planning pack">
        <p className="mb-3 text-ink-2">
          For a council or an architect: drawings to scale{s.levels && ", levels and sections"}, every home, every rule and what you’ll still need. There are no prices in it.
        </p>
        <div className="grid gap-2">
          <Button className="w-full" onClick={() => setOpen("pack")}>
            Open the planning pack
          </Button>
          <Button className="w-full" onClick={() => downloadCad(s, title)}>
            Download for CAD (DXF)
          </Button>
        </div>
      </Block>
      <Block title="On the front of both">
        <Text label="Site name" value={s.name} placeholder={s.defaultName} onChange={s.setName} />
        <Text
          label="Prepared by"
          value={by}
          placeholder="You or your company"
          onChange={(v) => {
            setBy(v);
            try {
              localStorage.setItem(BY_KEY, v);
            } catch {}
          }}
        />
      </Block>
      {s.rules?.verdict !== "pass" && (
        <Block>
          <Note kind="warn">The report will show what isn’t met: {s.rules?.text}.</Note>
        </Block>
      )}
      {open === "report" && <Report s={s} title={title} preparedBy={by.trim()} onClose={() => setOpen(null)} />}
      {open === "pack" && <PlanningPack s={s} title={title} preparedBy={by.trim()} onClose={() => setOpen(null)} />}
    </>
  );
}

function Text({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="mb-3 last:mb-0">
      <label htmlFor={id} className="mb-1 block text-ink-2">
        {label}
      </label>
      <input id={id} value={value} maxLength={80} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-md border border-edge bg-sheet px-3 font-medium outline-none placeholder:font-normal placeholder:text-ink-2 focus:border-blue focus:outline-2 focus:-outline-offset-1 focus:outline-blue pointer-coarse:h-11" />
    </div>
  );
}
