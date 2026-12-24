// A small account server for the browser tests: signs anyone in with 123456
// and keeps their sites in memory, with the same limits the real database
// has. What the real one allows is tested in supabase/tests.

import { randomUUID } from "node:crypto";
import type { BrowserContext, Route } from "playwright-core";

interface Row {
  id: string;
  owner: string;
  name: string;
  state: string;
  homes: number;
  area_m2: number;
  updated_at: string;
}
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };

export class AccountServer {
  sites: Row[] = [];
  /** Can't be reached. */
  down = false;
  deleted = 0;
  private people = new Map<string, string>();
  private clock = Date.parse("2026-12-24T10:00:00Z");

  private tick = () => new Date((this.clock += 1000)).toISOString().replace("Z", "123+00:00");

  changeElsewhere(i: number, change: Partial<Row>) {
    Object.assign(this.sites[i], change, { updated_at: this.tick() });
  }

  async standIn(context: BrowserContext) {
    await context.route("https://accounts.example/**", (r) => this.answer(r));
  }

  private async answer(r: Route) {
    if (this.down) return r.abort();
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const body = req.postData() ? req.postDataJSON() : {};
    const reply = (status: number, json?: unknown) => r.fulfill({ status, headers: CORS, ...(json === undefined ? {} : { json }) });

    if (url.pathname === "/auth/v1/otp") return reply(200, {});
    if (url.pathname === "/auth/v1/logout") return reply(204);
    if (url.pathname === "/auth/v1/verify") {
      if (body.token !== "123456") return reply(403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
      const id = this.people.get(body.email) ?? randomUUID();
      this.people.set(body.email, id);
      return reply(200, { access_token: id, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, email: body.email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" } });
    }

    const who = (req.headers().authorization ?? "").replace("Bearer ", "");
    if (![...this.people.values()].includes(who)) return reply(401, { code: "42501", message: "permission denied for table sites" });
    if (url.pathname === "/rest/v1/subscriptions") return reply(200, []);
    if (url.pathname === "/rest/v1/rpc/delete_my_account") {
      this.sites = this.sites.filter((s) => s.owner !== who);
      this.deleted++;
      return reply(204);
    }
    if (url.pathname !== "/rest/v1/sites") return reply(404, { message: `not stood in for: ${url.pathname}` });

    const is = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, "");
    const found = this.sites.filter((s) => s.owner === who && (!is("id") || s.id === is("id")) && (!is("updated_at") || s.updated_at === is("updated_at")));
    switch (req.method()) {
      case "GET":
        return reply(200, [...found].sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
      case "POST": {
        if (this.sites.some((s) => s.owner === who)) return reply(400, { code: "P0001", message: "free_site_limit" });
        const row = { id: randomUUID(), owner: who, ...body, updated_at: this.tick() } as Row;
        this.sites.push(row);
        return reply(201, row);
      }
      case "PATCH":
        for (const s of found) Object.assign(s, body, { updated_at: this.tick() });
        return reply(200, found);
      case "DELETE":
        this.sites = this.sites.filter((s) => !found.includes(s));
        return reply(204);
    }
  }
}
