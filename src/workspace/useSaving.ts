"use client";

// Keeps the site on screen in the user's account. The first save is theirs
// to press; after that every change saves itself. This browser always keeps
// its own copy too, so losing the connection never loses work.

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "@/account/client";
import { addSite, getSite, updateSite, type SavedSite } from "@/account/sites";
import { clearSaved, clearUnsaved, keepCopy, savedAs } from "@/account/thisBrowser";
import { decodeHashToSiteState } from "@/lib/siteState";
import type { Site } from "./useSite";

/** How long things have to be still before a change is sent. */
const QUIET_MS = 1200;
const RETRY_MS = 10_000;

export type SaveState =
  /** Accounts aren't set up on this copy of the app. */
  | "off"
  /** Only in this browser. */
  | "unsaved"
  | "opening"
  | "saving"
  | "saved"
  /** Can't reach the account: kept here and tried again. */
  | "waiting"
  /** Changed on another device as well: the user has to pick. */
  | "clash"
  /** A saved site, but nobody is signed in. */
  | "signed-out";
export type Asking = null | "sign-in" | "limit" | "clash" | "missing" | "unreadable";

export function useSaving(s: Site) {
  const account = useAccount();
  const signedIn = account.status === "in" ? account.id : null;
  const { savedId: id, setSavedId, packed, ready, load, loadUnsaved } = s;
  const title = (s.name.trim() || s.defaultName).slice(0, 80);

  const [asking, setAsking] = useState<Asking>(null);
  const [wanted, setWanted] = useState(false);
  const [trouble, setTrouble] = useState<null | "waiting" | "clash" | "signed-out">(null);
  const [inStep, setInStep] = useState(false);
  /** Counts up to try again. */
  const [turn, setTurn] = useState(0);
  const again = useCallback(() => setTurn((n) => n + 1), []);

  /** What the account holds for this site, as far as we know. */
  const held = useRef<{ id: string; updatedAt: string; packed: string; title: string } | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  const theirs = useRef<SavedSite | null>(null);
  const sending = useRef(false);
  const settledOn = useRef<{ id: string | null; site: Site["site"]; name: string } | null>(null);

  const hold = useCallback((site: SavedSite) => {
    held.current = { id: site.id, updatedAt: site.updatedAt, packed: site.state, title: site.name };
    setHeldId(site.id);
    keepCopy({ savedAs: { id: site.id, updatedAt: site.updatedAt, pending: false } });
    setTrouble(null);
  }, []);
  const forget = useCallback(() => {
    if (held.current) clearSaved({ id: held.current.id, evenIfPending: true });
    held.current = null;
    setHeldId(null);
    keepCopy({ savedAs: null });
    setSavedId(null);
    window.history.replaceState(null, "", window.location.pathname);
  }, [setSavedId]);
  const open = useCallback(
    (site: SavedSite) => {
      const state = decodeHashToSiteState(site.state);
      if (!state) {
        // Leave the account's copy alone: a newer version of the app may well read it.
        forget();
        loadUnsaved();
        return setAsking("unreadable");
      }
      // What's about to appear is the account's version, not a change to it.
      settledOn.current = null;
      load(state, site.name);
      hold(site);
      setInStep(true);
    },
    [forget, hold, load, loadUnsaved]
  );

  // --- Opening a saved site ---
  const opening = id !== null && signedIn !== null && heldId !== id;
  useEffect(() => {
    if (!id || !signedIn || held.current?.id === id) return;
    let left = false;
    let retry: ReturnType<typeof setTimeout>;
    void getSite(id).then((got) => {
      if (left) return;
      if (got.ok) {
        const copy = savedAs();
        if (!ready || copy?.id !== id || !copy.pending) return open(got.value);
        // This browser has changes that never got there.
        if (copy.updatedAt === got.value.updatedAt) {
          hold(got.value);
          keepCopy({ savedAs: { ...copy, pending: true } });
          return again();
        }
        theirs.current = got.value;
        setTrouble("clash");
        return setAsking("clash");
      }
      if (got.why === "missing") {
        clearSaved({ id, evenIfPending: true });
        forget();
        // What's on screen is a copy of it, so it's worth keeping.
        if (!ready) loadUnsaved();
        return setAsking("missing");
      }
      setTrouble(got.why === "signed-out" ? "signed-out" : "waiting");
      retry = setTimeout(again, RETRY_MS);
    });
    return () => {
      left = true;
      clearTimeout(retry);
    };
    // `ready` is read as it was when the question was asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, signedIn, turn]);
  // A link to a saved site, with nobody signed in to open it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (id && !ready && account.status === "out") setAsking("sign-in");
  }, [id, ready, account.status]);

  // --- Noticing changes the user has made, signed in or not ---
  useEffect(() => {
    if (!ready || s.isDragging) return;
    const was = settledOn.current;
    settledOn.current = { id, site: s.site, name: s.name };
    if (!id || !was || was.id !== id || (was.site === s.site && was.name === s.name)) return;
    const copy = savedAs();
    if (copy?.id === id) keepCopy({ savedAs: { ...copy, pending: true } });
    setInStep(false);
  }, [ready, id, s.site, s.name, s.isDragging]);

  // --- Saving ---
  const latest = useRef({ packed, title, homes: s.homes, areaM2: s.areaM2 });
  useEffect(() => {
    latest.current = { packed, title, homes: s.homes, areaM2: s.areaM2 };
  });
  const send = useCallback(async () => {
    const h = held.current;
    const { packed: state, title: name, homes, areaM2 } = latest.current;
    // New land on screen is no longer the site we're holding.
    if (!h || savedAs()?.id !== h.id || state === null || sending.current || (h.packed === state && h.title === name)) return;
    sending.current = true;
    const got = await updateSite(h.id, h.updatedAt, { name, state, homes, areaM2 });
    sending.current = false;
    // Moved on to another site while it was being sent.
    if (savedAs()?.id !== h.id) return;
    if (got.ok) {
      hold(got.value);
      const { packed: now, title: called } = latest.current;
      if (now !== state || called !== name) keepCopy({ savedAs: { ...savedAs()!, pending: true } });
      return again();
    }
    if (got.why === "moved") {
      const now = await getSite(h.id);
      if (!now.ok) return setTrouble("waiting");
      theirs.current = now.value;
      setTrouble("clash");
      return setAsking("clash");
    }
    if (got.why === "missing") {
      forget();
      return setAsking("missing");
    }
    setTrouble(got.why === "signed-out" ? "signed-out" : "waiting");
  }, [again, forget, hold]);

  useEffect(() => {
    const h = held.current;
    if (!id || !signedIn || packed === null || h?.id !== id) return;
    const same = h.packed === packed && h.title === title;
    setInStep(same);
    const copy = savedAs();
    if (same && copy?.pending) keepCopy({ savedAs: { ...copy, pending: false } });
    if (same || trouble === "clash") return;
    const t = setTimeout(send, trouble === "waiting" ? RETRY_MS : QUIET_MS);
    return () => clearTimeout(t);
  }, [id, signedIn, packed, title, trouble, turn, send]);
  // Back online, or leaving for the list of sites: don't wait.
  useEffect(() => {
    window.addEventListener("online", again);
    return () => {
      window.removeEventListener("online", again);
      void send();
    };
  }, [again, send]);

  // --- The first save ---
  const adding = useRef(false);
  useEffect(() => {
    if (!wanted || !signedIn || packed === null || id || adding.current) return;
    adding.current = true;
    void addSite({ name: title, state: packed, homes: s.homes, areaM2: s.areaM2 }).then((got) => {
      adding.current = false;
      setWanted(false);
      if (got.ok) {
        hold(got.value);
        // It lives in the account now, so it isn't the unsaved one any more.
        clearUnsaved();
        setSavedId(got.value.id);
        setInStep(true);
        window.history.replaceState(null, "", `${window.location.pathname}?site=${got.value.id}`);
      } else if (got.why === "limit") setAsking("limit");
      else if (got.why === "signed-out") setAsking("sign-in");
      else setTrouble("waiting");
    });
  }, [wanted, signedIn, packed, id, title, s.homes, s.areaM2, hold, setSavedId]);

  const state: SaveState =
    account.status === "off"
      ? "off"
      : wanted && signedIn
        ? "saving"
        : !id
          ? "unsaved"
          : trouble === "clash"
            ? "clash"
            : !signedIn
              ? account.status === "loading"
                ? "opening"
                : "signed-out"
              : trouble
                ? trouble
                : opening
                  ? "opening"
                  : inStep
                    ? "saved"
                    : "saving";

  return {
    account,
    state,
    // Signing in answers the sign-in question, in this tab or another.
    asking: asking === "sign-in" && signedIn ? null : asking,
    /** The first save didn't get through, and there's nothing to retry by itself. */
    failed: !id && trouble === "waiting",
    stopAsking: () => {
      setAsking(null);
      if (!signedIn) setWanted(false);
      // Nothing to show without the site they came for.
      if (id && !ready) {
        forget();
        loadUnsaved();
      }
    },
    ask: setAsking,
    save: () => {
      setTrouble(null);
      setWanted(true);
      if (!signedIn) setAsking("sign-in");
    },
    signIn: () => setAsking("sign-in"),
    theirs: () => theirs.current,
    openTheirs: () => {
      if (theirs.current) open(theirs.current);
      setAsking(null);
    },
    /** Put what's on screen over the version in the account. */
    keepMine: () => {
      if (theirs.current) hold(theirs.current);
      setInStep(false);
      setAsking(null);
      again();
    },
  };
}

export type Saving = ReturnType<typeof useSaving>;
