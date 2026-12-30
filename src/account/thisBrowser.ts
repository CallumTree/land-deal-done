"use client";

// The copies this browser keeps, in two places: the last site that was never
// saved to an account, and the last saved one that was open. Opening one
// never touches the other, so nobody loses a site by looking at another.

import { clearStoredSiteState, decodeStoredSiteState, encodeStoredSiteState, readStoredSiteState, storeSiteState, type SiteState } from "@/lib/siteState";

const UNSAVED_NAME = "arnor.siteName";
const SAVED = "arnor.saved";
const LAST = "arnor.last";

export interface SavedAs {
  id: string;
  /** The version in the account this copy started from. */
  updatedAt: string;
  /** Changed here since, and not in the account yet. */
  pending: boolean;
}
interface Copy {
  site: SiteState;
  name: string;
}

/** What this tab has on screen. */
let mine: { site: SiteState | null; name: string; savedAs: SavedAs | null } = { site: null, name: "", savedAs: null };
export const savedAs = () => mine.savedAs;

/** Change part of this tab's copy and write the whole of it, so two tabs can't mix up two sites. */
export function keepCopy(part: Partial<typeof mine>) {
  mine = { ...mine, ...part };
  if (!mine.site) return;
  try {
    if (mine.savedAs) localStorage.setItem(SAVED, JSON.stringify({ ...mine.savedAs, name: mine.name, state: encodeStoredSiteState(mine.site) }));
    else {
      storeSiteState(mine.site);
      localStorage.setItem(UNSAVED_NAME, mine.name);
    }
    localStorage.setItem(LAST, mine.savedAs ? "saved" : "unsaved");
  } catch {
    // Storage blocked or full: a convenience, never worth crashing over.
  }
}

/** The site that isn't in any account, if one has been drawn. */
export function readUnsaved(): Copy | null {
  const site = readStoredSiteState();
  if (!site || site.boundary.length < 3) return null;
  let name = "";
  try {
    name = localStorage.getItem(UNSAVED_NAME) ?? "";
  } catch {}
  return { site, name };
}

export function readSaved(): (Copy & { savedAs: SavedAs }) | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) ?? "null") as (SavedAs & { name: string; state: string }) | null;
    const site = s && decodeStoredSiteState(s.state);
    return s && site ? { site, name: s.name, savedAs: { id: s.id, updatedAt: s.updatedAt, pending: s.pending } } : null;
  } catch {
    return null;
  }
}

export function lastWasSaved(): boolean {
  try {
    return localStorage.getItem(LAST) === "saved";
  } catch {
    return false;
  }
}

export function clearUnsaved() {
  clearStoredSiteState();
  try {
    localStorage.removeItem(UNSAVED_NAME);
  } catch {}
}

/** Signing out, or the site has gone from the account. A change that never got there is the only copy, so it stays unless told otherwise. */
export function clearSaved({ id, evenIfPending = false }: { id?: string; evenIfPending?: boolean } = {}) {
  const saved = readSaved()?.savedAs;
  if (saved && ((id && saved.id !== id) || (saved.pending && !evenIfPending))) return;
  try {
    localStorage.removeItem(SAVED);
    localStorage.removeItem(LAST);
  } catch {}
}
