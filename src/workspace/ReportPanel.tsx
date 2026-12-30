"use client";

import { useEffect, useId, useState } from "react";
import { PlanningPack } from "@/report/PlanningPack";
import { Report } from "@/report/Report";
import { Block, Button } from "@/ui/controls";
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

  if (!s.output || s.homes === 0) return <Block><p className="text-ink-2">{s.output ? "Needs a layout with homes on it" : "Ready once homes are placed"}</p></Block>;
  return (
    <>
      <Block title="For a lender or a partner">
        <Button kind="primary" className="w-full whitespace-normal!" onClick={() => setOpen("report")}>
          Open the report
        </Button>
      </Block>
      <Block title="For the council" aside={<span className="text-ink-2">No prices in it</span>}>
        <div className="grid gap-2">
          <Button className="w-full whitespace-normal!" onClick={() => setOpen("pack")}>
            Open the planning pack
          </Button>
          <Button className="w-full whitespace-normal!" onClick={() => downloadCad(s, title)}>
            Download for CAD (DXF)
          </Button>
        </div>
      </Block>
      <Block title="On the front">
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
