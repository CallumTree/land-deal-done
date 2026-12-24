"use client";

// Who is signed in. The account library is only loaded when someone has
// signed in here before or is signing in now, so everyone else's page
// stays as light as it was.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { ACCOUNT_KEY, ACCOUNT_URL, ACCOUNTS_ON } from "./config";

const SESSION_KEY = "arnor.account";

let loading: Promise<SupabaseClient> | null = null;
export function server(): Promise<SupabaseClient> {
  loading ??= import("@supabase/supabase-js").then(({ createClient }) => createClient(ACCOUNT_URL, ACCOUNT_KEY, { auth: { storageKey: SESSION_KEY } }));
  // A dropped connection shouldn't stop the next try.
  loading.catch(() => (loading = null));
  return loading;
}

export type Account = { status: "off" | "loading" | "out" } | { status: "in"; id: string; email: string };

let now: Account = { status: ACCOUNTS_ON ? "loading" : "off" };
const FIRST = now;
const listeners = new Set<() => void>();
function set(next: Account) {
  if (next.status === now.status && (next.status !== "in" || (now.status === "in" && next.id === now.id && next.email === now.email))) return;
  now = next;
  listeners.forEach((l) => l());
}

let watching = false;
/** Follow sign-ins from here on, including ones made in another tab. */
export async function watchAccount() {
  if (watching) return;
  watching = true;
  try {
    const { auth } = await server();
    auth.onAuthStateChange((_, session) => set(session ? { status: "in", id: session.user.id, email: session.user.email ?? "" } : { status: "out" }));
  } catch {
    watching = false;
    set({ status: "out" });
  }
}

/** Why the link in the email didn't work, if it was one of those that brought them here. */
export let linkFailed = false;

let started = false;
function start() {
  if (started || !ACCOUNTS_ON) return;
  started = true;
  const hash = new URLSearchParams(window.location.hash.slice(1));
  if (hash.has("error_code")) {
    linkFailed = true;
    window.history.replaceState(null, "", window.location.pathname);
  }
  let before = false;
  try {
    before = localStorage.getItem(SESSION_KEY) !== null;
  } catch {}
  if (before || hash.has("access_token")) void watchAccount();
  else {
    set({ status: "out" });
    window.addEventListener("storage", (e) => {
      if (e.key === SESSION_KEY && e.newValue) void watchAccount();
    });
  }
}

export function useAccount(): Account {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      start();
      return () => listeners.delete(l);
    },
    () => now,
    () => FIRST
  );
}
