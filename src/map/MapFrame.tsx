"use client";

// The edge of the drawing sheet: live National Grid ticks along the top and
// left, a scale bar and a north point. Real numbers off the real view, as on
// any planning drawing.

import { useEffect, useRef, useState } from "react";

type OlMap = import("ol/Map").default;

const STEPS_M = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
const pickStep = (mPerPx: number, atLeastPx: number) => STEPS_M.find((m) => m / mPerPx >= atLeastPx) ?? STEPS_M[STEPS_M.length - 1];
const RULER_PX = 22;

/** "193 500": eastings and northings in groups of three, as OS prints them. */
const gridNumber = (n: number) => String(Math.round(n)).replace(/(\d)(?=(\d{3})+$)/g, "$1 ");

export function GridRulers({ map }: { map: OlMap | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!map || !canvas) return;
    const draw = () => {
      const extent = map.getView().calculateExtent(map.getSize());
      const mPerPx = map.getView().getResolution();
      const [w, h] = map.getSize() ?? [0, 0];
      const ctx = canvas.getContext("2d");
      if (!ctx || !mPerPx || !w) return;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const css = getComputedStyle(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = css.getPropertyValue("--sheet");
      ctx.fillRect(0, 0, w, RULER_PX);
      ctx.fillRect(0, 0, RULER_PX, h);
      ctx.strokeStyle = css.getPropertyValue("--edge");
      ctx.fillStyle = css.getPropertyValue("--ink-2");
      ctx.font = `500 11px ${css.fontFamily}`;
      ctx.textBaseline = "middle";
      ctx.lineWidth = 1;
      const step = pickStep(mPerPx, 130);
      const small = step / 5;
      ctx.beginPath();
      for (let e = Math.ceil(extent[0] / small) * small; e < extent[2]; e += small) {
        const x = Math.round((e - extent[0]) / mPerPx) + 0.5;
        if (x < RULER_PX) continue;
        const big = Math.round(e / small) % 5 === 0;
        ctx.moveTo(x, RULER_PX);
        ctx.lineTo(x, RULER_PX - (big ? 10 : 4));
        if (big) ctx.fillText(gridNumber(e), x + 4, RULER_PX / 2 - 1);
      }
      for (let n = Math.ceil(extent[1] / small) * small; n < extent[3]; n += small) {
        const y = Math.round((extent[3] - n) / mPerPx) + 0.5;
        if (y < RULER_PX) continue;
        const big = Math.round(n / small) % 5 === 0;
        ctx.moveTo(RULER_PX, y);
        ctx.lineTo(RULER_PX - (big ? 10 : 4), y);
        if (!big) continue;
        ctx.save();
        ctx.translate(RULER_PX / 2 - 1, y - 4);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(gridNumber(n), 0, 0);
        ctx.restore();
      }
      ctx.moveTo(RULER_PX + 0.5, h);
      ctx.lineTo(RULER_PX + 0.5, RULER_PX + 0.5);
      ctx.lineTo(w, RULER_PX + 0.5);
      ctx.stroke();
      ctx.fillStyle = css.getPropertyValue("--sheet");
      ctx.fillRect(0, 0, RULER_PX, RULER_PX);
    };
    map.on("postrender", draw);
    const themed = new MutationObserver(draw);
    themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    draw();
    document.fonts?.ready.then(draw);
    return () => {
      map.un("postrender", draw);
      themed.disconnect();
    };
  }, [map]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 z-[5] hidden size-full font-sans beside:block short:hidden" />;
}

/**
 * The view is in National Grid metres, so metres per pixel is exactly its
 * resolution. (OpenLayers' own scale line measures on a round Earth, which is
 * up to 0.3% out.)
 */
export function ScaleAndNorth({ map }: { map: OlMap | null }) {
  const [mPerPx, setMPerPx] = useState<number | null>(null);
  useEffect(() => {
    if (!map) return;
    const view = map.getView();
    const read = () => setMPerPx(view.getResolution() ?? null);
    read();
    view.on("change:resolution", read);
    return () => view.un("change:resolution", read);
  }, [map]);
  if (!mPerPx) return null;
  const half = pickStep(mPerPx, 34);
  const px = half / mPerPx;
  const total = half * 2;
  return (
    <div className="flex items-end gap-3 rounded-md bg-sheet/90 px-2.5 py-1.5" role="img" aria-label={`Scale: the bar is ${total} metres. North is up.`}>
      <svg viewBox="0 0 14 22" className="h-[22px] w-3.5" aria-hidden>
        <path d="M7 1 12 21 7 17.5 2 21Z" fill="none" stroke="currentColor" strokeLinejoin="round" />
        <path d="M7 1 7 17.5 2 21Z" fill="currentColor" />
      </svg>
      <div className="text-[11px] leading-none font-medium">
        <div className="mb-1 flex justify-between gap-3">
          <span>0</span>
          <span>{total >= 1000 ? `${total / 1000} km` : `${total} m`}</span>
        </div>
        <div className="flex h-1.5 border border-ink">
          <span className="bg-ink" style={{ width: px }} />
          <span style={{ width: px }} />
        </div>
      </div>
    </div>
  );
}
