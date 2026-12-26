"use client";

import { useEffect, useState } from "react";
import type { BNGPolygon } from "@/engine/types";
import { captureGroundTexture } from "./scene3d/captureGroundTexture";

/** The Ordnance Survey map round a site as one picture, for paper: a square `spanM` across with the site in the middle. Null until it comes, or if it can't. */
export function useBaseMap(site: BNGPolygon, spanM: number, px: number): { src: string; sizeM: number } | null {
  const [map, setMap] = useState<{ src: string; sizeM: number } | null>(null);
  useEffect(() => {
    let live = true;
    captureGroundTexture(site, false, { spanM, px }).then((g) => {
      if (live && g?.canvas) setMap({ src: g.canvas.toDataURL("image/jpeg", 0.9), sizeM: spanM });
    });
    return () => {
      live = false;
    };
  }, [site, spanM, px]);
  return map;
}
