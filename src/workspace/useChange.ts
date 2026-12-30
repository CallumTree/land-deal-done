"use client";

// What the last change was worth. Move a road, change a price or undo, and
// the homes and pounds it gained or lost stay beside the figures for a few
// seconds. Only for what the user did: a better design turning up by itself
// isn't their doing.

import { useEffect, useState } from "react";
import { sameLand } from "@/lib/land";
import type { SiteState } from "@/lib/siteState";
import type { Site } from "./useSite";

const SHOWN_MS = 7000;

interface Figures {
  site: SiteState;
  homes: number;
  /** Null while it's waiting for a figure of its own. */
  land: number | null;
}
export interface Change {
  homes: number;
  land: number;
}

export function useChange(s: Site): Change | null {
  const [{ last, before }, setKept] = useState<{ last: Figures | null; before: Figures | null }>({ last: null, before: null });
  const isSettled = s.metrics !== null && s.isProper && !s.isWorking && !s.isDragging && !s.isRough;
  const land = s.metrics && s.needs === null && s.homes > 0 ? s.metrics.residualLandValue : null;
  if (isSettled && (last?.site !== s.site || last.homes !== s.homes || last.land !== land)) {
    const now = { site: s.site, homes: s.homes, land };
    // The same site with other figures is only a better design turning up: what it's measured from stays.
    // The same goes for a change that made no difference.
    const same = last !== null && (last.site === s.site || (last.homes === s.homes && last.land === land));
    const from = same ? before : last && sameLand(last.site.boundary, s.site.boundary) ? last : null;
    setKept({ last: now, before: from });
  }
  if (!s.hasSite && last) setKept({ last: null, before: null });
  useEffect(() => {
    if (!before) return;
    const t = setTimeout(() => setKept((k) => ({ ...k, before: null })), SHOWN_MS);
    return () => clearTimeout(t);
  }, [before]);
  if (!before || !last || !isSettled) return null;
  return { homes: last.homes - before.homes, land: last.land !== null && before.land !== null ? last.land - before.land : 0 };
}
