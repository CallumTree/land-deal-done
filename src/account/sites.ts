"use client";

// Saved sites in the account. Every call says plainly how it went, so the
// screens never have to read a database error.

import type { PostgrestError } from "@supabase/supabase-js";
import { server } from "./client";

export interface SavedSite {
  id: string;
  name: string;
  /** The same text as a share link. */
  state: string;
  homes: number;
  areaM2: number;
  /** When the account last changed it, exactly as the server wrote it. */
  updatedAt: string;
}
export type SiteToSave = Pick<SavedSite, "name" | "state" | "homes" | "areaM2">;

export type Failure =
  /** Free accounts keep one site. */
  | "limit"
  /** Changed somewhere else since we last looked. */
  | "moved"
  | "missing"
  | "signed-out"
  | "unreachable";
export type Result<T> = { ok: true; value: T } | { ok: false; why: Failure };

const COLUMNS = "id, name, state, homes, area_m2, updated_at";
interface Row {
  id: string;
  name: string;
  state: string;
  homes: number;
  area_m2: number;
  updated_at: string;
}
const fromRow = (r: Row): SavedSite => ({ id: r.id, name: r.name, state: r.state, homes: r.homes, areaM2: r.area_m2, updatedAt: r.updated_at });
const toRow = (s: SiteToSave) => ({ name: s.name.slice(0, 80), state: s.state, homes: s.homes, area_m2: Math.round(s.areaM2) });

function failure(error: PostgrestError): Failure {
  if (error.message.includes("free_site_limit")) return "limit";
  // 42501: no rights, which for our own tables only happens without a session. PGRST30x: the session has run out.
  if (error.code === "42501" || error.code?.startsWith("PGRST30")) return "signed-out";
  // An address that isn't a site's id at all.
  if (error.code === "22P02") return "missing";
  return "unreachable";
}

async function ask<T>(run: (db: Awaited<ReturnType<typeof server>>) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await run(await server());
  } catch {
    return { ok: false, why: "unreachable" };
  }
}

/** A save still on its way. Reading waits for it, so nobody is shown the version they just changed. */
let writing: Promise<unknown> = Promise.resolve();

export const listSites = () =>
  ask<SavedSite[]>(async (db) => {
    await writing;
    const { data, error } = await db.from("sites").select(COLUMNS).order("updated_at", { ascending: false });
    return error ? { ok: false, why: failure(error) } : { ok: true, value: (data as Row[]).map(fromRow) };
  });

export const getSite = async (id: string) => {
  await writing;
  return readSite(id);
};
const readSite = (id: string) =>
  ask<SavedSite>(async (db) => {
    const { data, error } = await db.from("sites").select(COLUMNS).eq("id", id);
    if (error) return { ok: false, why: failure(error) };
    return data.length > 0 ? { ok: true, value: fromRow(data[0] as Row) } : { ok: false, why: "missing" };
  });

export const addSite = (site: SiteToSave) =>
  ask<SavedSite>(async (db) => {
    const { data, error } = await db.from("sites").insert(toRow(site)).select(COLUMNS).single();
    return error ? { ok: false, why: failure(error) } : { ok: true, value: fromRow(data as Row) };
  });

/** Saves only if the account still holds the version last seen here. */
export const updateSite = (id: string, seen: string, site: SiteToSave) => {
  const sent = ask<SavedSite>(async (db) => {
    const { data, error } = await db.from("sites").update(toRow(site)).eq("id", id).eq("updated_at", seen).select(COLUMNS);
    if (error) return { ok: false, why: failure(error) };
    if (data.length > 0) return { ok: true, value: fromRow(data[0] as Row) };
    const there = await readSite(id);
    return { ok: false, why: there.ok ? "moved" : there.why };
  });
  writing = sent;
  return sent;
};

export const deleteSite = (id: string) =>
  ask<null>(async (db) => {
    const { error } = await db.from("sites").delete().eq("id", id);
    return error ? { ok: false, why: failure(error) } : { ok: true, value: null };
  });

export const isPaid = () =>
  ask<boolean>(async (db) => {
    const { data, error } = await db.from("subscriptions").select("paid_until");
    return error ? { ok: false, why: failure(error) } : { ok: true, value: data.some((r) => Date.parse(r.paid_until as string) > Date.now()) };
  });

export const signOut = () => ask<null>(async (db) => ((await db.auth.signOut({ scope: "local" })).error ? { ok: false, why: "unreachable" } : { ok: true, value: null }));

export const deleteAccount = () =>
  ask<null>(async (db) => {
    const { error } = await db.rpc("delete_my_account");
    if (error) return { ok: false, why: failure(error) };
    await db.auth.signOut({ scope: "local" });
    return { ok: true, value: null };
  });
