// Drives the built app in a real browser the way a person would: finds the
// things type checks can't, like a screen that crashes when it opens.
//
//   npm run build && npm run test:screens
//
// Outside services are stood in for, so it runs anywhere with Chrome. The
// account tests need a build that has accounts on:
//
//   NEXT_PUBLIC_SUPABASE_URL=https://accounts.example NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=stand-in npm run build

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { readFileSync } from "node:fs";
import { packHeights } from "../src/lib/ground/types";
import { decodeHashToSiteState, decodeStoredSiteState, DEFAULT_MONEY, encodeSiteStateToHash, type SiteState } from "../src/lib/siteState";
import { DARK_BASE, LIGHT_BASE } from "../src/map/baseMap/look";
import { AccountServer } from "./account-stand-in";
import { EXAMPLE_SITES } from "./example-sites";
import { square } from "./map-stand-in";

const fernRise = JSON.parse(readFileSync("test-sites/ground/fern-rise-neyland.json", "utf8"));
const PORT = 3217;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
process.on("exit", () => server.kill());
for (let i = 0; ; i++) {
  if (await fetch(`${BASE}/design`).then((r) => r.ok, () => false)) break;
  if (i > 60) throw new Error("The app didn't start. Run npm run build first.");
  await new Promise((r) => setTimeout(r, 500));
}

const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const DESIGNED = 90_000;
let failed = 0;

/** A browser of its own: nothing saved in it, and every outside service stood in for. */
async function newBrowser({ phone = false, council = "Pembrokeshire", webgl = true, roads = null as [number, number][][][] | null, buildings = [] as object[], checks = { status: "ok", nation: "W", hits: [], clear: ["monument"], failed: [] } as object, ground = true, nature = { hedges: [], trees: [], woods: [], ponds: [] } as object | null, flood = [] as object[], titles = [] as number[][][][] | null, accounts = new AccountServer() } = {}): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 900 },
    hasTouch: phone,
    isMobile: phone,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await accounts.standIn(context);
  await context.route("**/api.os.uk/**", (r) => r.abort());
  await context.route("**/api.postcodes.io/**", (r) => {
    const row = { postcode: "SA62 3AA", eastings: 193540, northings: 210950, admin_district: council, codes: { admin_district: { Pembrokeshire: "W06000009", Leeds: "E08000035", Preston: "E07000123", "North Norfolk": "E07000147", Fylde: "E07000119", "West Lancashire": "E07000127" }[council] ?? "S12000017" }, country: "Wales", parish: "Johnston" };
    const result = r.request().url().includes("/places") ? [{ name_1: "Johnston", local_type: "Village", county_unitary: council, eastings: 193540, northings: 210950 }] : r.request().url().includes("lon=") ? [row] : row;
    return r.fulfill({ json: { result }, headers: { "access-control-allow-origin": "*" } });
  });
  await context.route("**/api/roads**", (r) => r.fulfill({ json: roads ? { status: "ok", roads, buildings } : { status: "unavailable", reason: "refused" } }));
  await context.route("**/api/site-layers**", (r) =>
    r.fulfill({ json: { status: "ok", flood: { anyPct: flood.length > 0 ? 30 : 0, zones: flood }, sources: { flood: { name: "Flood map", date: "2026" } } } })
  );
  // Real heights for Fern Rise, and a steady 1 in 25 everywhere else.
  await context.route("**/api/ground**", (r) => {
    const [west, south, east, north] = new URL(r.request().url()).searchParams.get("box")!.split(",").map(Number);
    if (!ground) return r.fulfill({ json: { status: "unavailable", reason: "upstream-failed" } });
    if (west === fernRise.west && south === fernRise.south) return r.fulfill({ json: fernRise });
    const [cols, rows] = [(east - west) / 4 + 1, (north - south) / 4 + 1];
    return r.fulfill({ json: { status: "ok", west, south, stepM: 4, cols, rows, ...packHeights(Array.from({ length: cols * rows }, (_, k) => 40 + Math.floor(k / cols) * 0.16)), source: { name: "Stand-in ground", date: "2026" } } });
  });
  await context.route("**/api/nature**", (r) => r.fulfill({ json: nature ? { status: "ok", ...nature } : { status: "unavailable" } }));
  await context.route("**/api/site-checks**", (r) => r.fulfill({ json: checks }));
  await context.route("**/api/titles**", (r) => r.fulfill({ json: titles ? { status: "ok", titles } : { status: "unavailable" } }));
  if (!webgl) {
    await context.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
  }
  return context;
}

async function test(name: string, run: (page: Page) => Promise<void>, options: Parameters<typeof newBrowser>[0] = {}) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const context = await newBrowser(options);
  const page = await context.newPage();
  const crashes: string[] = [];
  page.on("pageerror", (e) => crashes.push(e.message));
  try {
    await page.goto(`${BASE}/design`);
    await page.waitForFunction(() => document.querySelector(".ol-viewport canvas") !== null || document.querySelector(".ol-viewport") !== null);
    await run(page);
    assert.deepEqual(crashes, []);
    console.log(`PASS  ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${(e as Error).message.split("\n").slice(0, 10).join("\n      ")}${crashes.length ? `\n      crashed: ${crashes.join("; ")}` : ""}`);
    await page.screenshot({ path: `/tmp/screen-test-${failed}.png` }).catch(() => {});
  } finally {
    await context.close();
  }
}

const homes = async (page: Page) => Number(await page.locator("dl dd").first().innerText());
const designed = (page: Page) => page.waitForFunction(() => /^\d+$/.test(document.querySelector("dl dd")?.textContent ?? ""), null, { timeout: DESIGNED });
const settled = async (page: Page) => {
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.querySelector("dl dd[data-working]"), null, { timeout: DESIGNED });
};

/** The search is over, so no better design will turn up and change the figures. */
const finished = async (page: Page) => {
  await designed(page);
  await page.waitForFunction(() => !/Trying for/.test(document.body.innerText), null, { timeout: DESIGNED });
  await settled(page);
};

const EMPTY: Omit<SiteState, "boundary"> = {
  ...{ entrance: null, mixMode: "nearby", sizeMix: { Small: 2, Medium: 5, Large: 3, XL: 0 }, bungalows: 0, garages: false, faceRoad: null, money: DEFAULT_MONEY },
  ...{ restrictions: [], pipes: [], floodOverrides: {}, roadEnd: null, roadBend: null, sideRoads: [], secondEntrance: null, aim: null },
};
/** A real site, opened from a link with nothing designed on it yet. */
async function openSite(page: Page, name: string) {
  const e = EXAMPLE_SITES.find((x) => x.name === name)!;
  const restrictions = e.zones.map((z) => ({ ...z, label: z.bars === "buildings" ? "No homes here" : "Nothing here", hardness: "hard" as const, reason: "choice" as const }));
  // From somewhere else, because on the page already a new address after the # doesn't open it again.
  await page.goto("about:blank");
  await page.goto(`${BASE}/design#${encodeSiteStateToHash({ ...EMPTY, boundary: e.boundary, entrance: e.entrance, restrictions })}`);
  await page.getByLabel("Site name").fill(`${e.name}, ${e.place}`);
}

/** Search for the place, then click a 110 x 90 m rectangle round the middle of the map. */
async function drawSite(page: Page) {
  await page.getByRole("searchbox").fill("Johnston");
  await page.getByRole("search").getByRole("button", { name: /Johnston/ }).click();
  await page.waitForTimeout(900); // the map glides there
  await page.getByRole("button", { name: "Draw it myself" }).click();
  const box = (await page.locator("main").boundingBox())!;
  // The search shows a village at 2.5 m a pixel; go in to about 0.6.
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.waitForTimeout(400);
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const at: [number, number][] = [[-90, -75], [90, -75], [90, 75], [-90, 75]];
  for (const [dx, dy] of at) await page.mouse.click(cx + dx, cy + dy, { delay: 30 });
  return { corner: (i: number) => [cx + at[i][0], cy + at[i][1]] as const };
}

await test("the front page turns a field into homes, and its button opens the tool", async (page) => {
  await page.goto(`${BASE}/`);
  const now = (name: string) => page.locator("button[aria-pressed=true]", { hasText: name }).waitFor({ timeout: 20_000 });
  await now("The field");
  await now("The homes");
  await page.getByRole("button", { name: "The field" }).click();
  await now("The field");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.getByRole("link", { name: "Design a site" }).first().click();
  await page.waitForURL(`${BASE}/design`);
  await page.getByText("Find your land", { exact: true }).waitFor();
});

await test("the app opens dark, and remembers when somebody would rather have it light", async (page) => {
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(await theme(), "dark");
  await page.getByRole("button", { name: "Use light colours" }).click();
  await page.reload();
  assert.equal(await theme(), "light");
  await page.getByRole("button", { name: "Use dark colours" }).click();
  await page.reload();
  assert.equal(await theme(), "dark");
});

await test("the map is in our own colours, pays for detail only close in, and never for paper", async (page) => {
  const asked: number[] = [];
  await page.context().route("**/api/map/**", (r) => {
    const zoom = Number(new URL(r.request().url()).pathname.split("/").at(-3));
    asked.push(zoom);
    return r.fulfill({ body: square(zoom === 13), contentType: "application/vnd.mapbox-vector-tile" });
  });
  await page.reload();
  /** Every colour in the map's own canvas, commonest first. */
  const colours = () =>
    page.locator(".base-map canvas").first().evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
      const seen: Record<string, number> = {};
      for (let i = 0; i < data.length; i += 4 * 97) {
        const at = `#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        seen[at] = (seen[at] ?? 0) + 1;
      }
      return Object.keys(seen).sort((a, b) => seen[b] - seen[a]);
    });
  const mostly = async (colour: string) => {
    for (let i = 0; i < 40 && (await colours())[0] !== colour; i++) await page.waitForTimeout(150);
    assert.equal((await colours())[0], colour);
  };
  await mostly(DARK_BASE.land);
  assert.ok(asked.length > 0 && !asked.includes(13), `asked for ${asked}`);
  await page.getByRole("button", { name: "Use light colours" }).click();
  await mostly(LIGHT_BASE.land);

  await openSite(page, "Fern Rise");
  await designed(page);
  await page.waitForTimeout(800);
  assert.ok(asked.includes(13), "the detailed map comes close in");
  assert.ok((await colours()).includes(LIGHT_BASE.road.small), "with its roads");

  await page.getByRole("tab", { name: "Report" }).click();
  asked.length = 0;
  await page.getByRole("button", { name: "Open the report" }).last().click();
  await page.locator("image, img[src^='data:image/jpeg']").first().waitFor({ state: "attached" });
  assert.ok(asked.length > 0 && !asked.includes(13), "OS doesn't allow the map we pay for on paper");
  assert.equal(await page.getByText("The background map isn’t set up here").count(), 0);
});

await test("search, draw a site, close it on the first point, get a design", async (page) => {
  const { corner } = await drawSite(page);
  await page.getByText(/^[\d.]+ ha$/).waitFor();
  await page.mouse.click(...corner(0));
  await designed(page);
  assert.ok((await homes(page)) > 5);
  await page.getByPlaceholder("Land at Johnston").waitFor();
});

await test("while drawing: Backspace takes back a point, Enter finishes, Escape starts over", async (page) => {
  await drawSite(page);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.getByText("Keep clicking").waitFor();
  await page.keyboard.press("Escape");
  await page.getByText("Tap any land to see its edge").waitFor();
  await page.getByRole("button", { name: "Draw it myself" }).click();
  await page.getByText("Click round your land").waitFor();
  const box = (await page.locator("main").boundingBox())!;
  for (const [x, y] of [[400, 300], [560, 300], [560, 440]]) await page.mouse.click(box.x + x, box.y + y);
  await page.keyboard.press("Enter");
  await page.getByRole("tab", { name: "Design", selected: true }).waitFor();
});

/** Put a spot in the middle of the map, a metre to the pixel, and tap it. */
async function tapAt(page: Page, spot: string) {
  await page.getByRole("searchbox").fill(spot);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  const box = (await page.locator(".ol-viewport").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
const card = (page: Page) => page.getByRole("region", { name: "Land you tapped" });

/** Where the keys are, by name. */
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
const press = async (page: Page, key: string, times = 1) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};

await test("with only a keyboard: search, pick land, draw a site and get a design", async (page) => {
  await page.getByRole("searchbox").focus();
  await page.keyboard.type("193540, 210950");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  assert.equal(await focused(page), "Map");
  await page.getByText("Enter picks this land", { exact: true }).waitFor();
  await page.keyboard.press("Enter");
  await card(page).waitFor();
  await card(page).getByRole("button", { name: "Let go of this land" }).focus();
  await page.keyboard.press("Enter");
  await card(page).waitFor({ state: "detached" });
  assert.equal(await focused(page), "Map");

  await page.getByRole("button", { name: "Draw it myself" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(await focused(page), "Map");
  await page.getByText("Space adds a point", { exact: true }).waitFor();
  // Round a field, 8 px a press.
  await page.keyboard.press("Space");
  await press(page, "Shift+ArrowRight", 15);
  await page.keyboard.press("Space");
  await press(page, "Shift+ArrowDown", 12);
  await page.keyboard.press("Space");
  await press(page, "Shift+ArrowLeft", 15);
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await finished(page);
  const n = await homes(page);
  assert.ok(n > 5);
  // The settled figure is read out, once.
  await page.getByRole("status").filter({ hasText: new RegExp(`^${n} homes, land value`) }).waitFor({ state: "attached" });
});

await test("arrows go along the tabs and the pick-one lists, and each is one stop for Tab", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Design" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("tab", { name: "Planning", selected: true }).waitFor();
  assert.equal(await focused(page), "Planning");
  await page.keyboard.press("End");
  await page.getByRole("tab", { name: "Report", selected: true }).waitFor();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("tab", { name: "Land", selected: true }).waitFor();
  assert.equal(await page.locator("[role=tab][tabindex='0']").count(), 1);
  await page.getByRole("tab", { name: "Design" }).click();
  const lists = page.getByRole("radiogroup");
  assert.ok((await lists.count()) > 0);
  for (const list of await lists.all()) assert.equal(await list.locator("[role=radio][tabindex='0']").count(), 1);
  const first = lists.first();
  const was = await first.locator("[aria-checked=true]").innerText();
  await first.locator("[aria-checked=true]").focus();
  await page.keyboard.press("ArrowRight");
  assert.notEqual(await first.locator("[aria-checked=true]").innerText(), was);
  assert.equal(await focused(page), await first.locator("[aria-checked=true]").innerText());
});

for (const [paper, opens] of [["report", "Open the report"], ["planning pack", "Open the planning pack"]]) {
  await test(`the ${paper} keeps the keys while it's open, and gives them back`, async (page) => {
    await openSite(page, "Fern Rise");
    await finished(page);
    await page.getByRole("tab", { name: "Report" }).click();
    const opener = page.getByRole("button", { name: opens }).last();
    await opener.focus();
    await page.keyboard.press("Enter");
    const open = page.locator("[data-report]");
    await open.waitFor();
    assert.equal(await focused(page), "Pages");
    await page.keyboard.press("PageDown");
    await page.waitForFunction(() => document.activeElement!.scrollTop > 0);
    // Leaving the page for the browser's own bar is fine. Reaching what's behind isn't.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      assert.ok(await page.evaluate(() => document.activeElement === document.body || document.activeElement!.closest("[data-report]") !== null));
    }
    await page.keyboard.press("Escape");
    await open.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.querySelectorAll("[inert]").length), 0);
    assert.ok(await opener.evaluate((el) => el === document.activeElement));
  });
}

await test("a search nobody answers says so, rather than nothing", async (page) => {
  await page.context().route("**/api.postcodes.io/**", () => {});
  await page.getByRole("searchbox").fill("Johnston");
  await page.keyboard.press("Enter");
  await page.getByText(/Search isn’t working right now/).waitFor({ timeout: 12_000 });
});

/** The designs on offer: what each is called, and its homes. */
const choices = (page: Page) => page.getByRole("radiogroup", { name: "How many homes" });

await test("land a council has set aside: a tap says what for, and one press designs it for the council's number", async (page) => {
  await page.getByText("Tap any land to see its edge").waitFor();
  await tapAt(page, "212644, 205395");
  await card(page).getByText("1.13 ha, set aside for about 36 homes.").waitFor();
  await card(page).getByRole("link", { name: "Pembrokeshire Coast Local Development Plan 2, 2020" }).waitFor();
  await card(page).getByRole("button", { name: "Design this land" }).click();
  await finished(page);
  assert.equal(await page.getByLabel("Site name").inputValue(), "Penny Farm, Saundersfoot");
  await choices(page).getByRole("radio", { name: "Allocated 36", checked: true }).waitFor();
  const was = await homes(page);
  assert.ok(was <= 36 && was > 28, `${was} homes where the council wants 36`);
  await page.getByRole("tab", { name: "Land" }).click();
  await page.locator("#panel").getByText("36 homes").waitFor();
  // Other land can be looked at without losing this, and the way back is one press.
  await page.getByRole("button", { name: "Find other land" }).click();
  await page.getByRole("button", { name: "Back to my site" }).click();
  await settled(page);
  assert.equal(await homes(page), was);
});

await test("the council's number, what's worth most, and back: each is one press, and a link keeps the one on screen", async (page) => {
  // Blakeney, where the council wants 30 and far more fit.
  await tapAt(page, "602545, 343386");
  await card(page).getByRole("button", { name: "Design this land" }).click();
  await finished(page);
  assert.equal(await homes(page), 30);
  const best = choices(page).getByRole("radio", { name: /^Best value \d+$/ });
  await best.waitFor({ timeout: DESIGNED });
  assert.equal(await page.getByText("Expect to lose some in planning").count(), 0);
  const more = Number((await best.innerText()).match(/\d+/)![0]);
  assert.ok(more > 33, `${more} should be well over 30`);
  await best.click();
  await settled(page);
  assert.equal(await homes(page), more);
  await page.getByText("Expect to lose some in planning").waitFor();
  await choices(page).getByRole("radio", { name: "Allocated 30" }).click();
  await settled(page);
  assert.equal(await homes(page), 30);
  await page.getByRole("button", { name: "Share" }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => localStorage.clear());
  await page.goto("about:blank");
  await page.goto(url);
  await designed(page);
  await settled(page);
  assert.equal(await homes(page), 30);
}, { council: "North Norfolk", checks: { status: "ok", nation: "E", hits: [], clear: [], failed: [] } });

await test("land that's already built says so, and isn't offered", async (page) => {
  await tapAt(page, "351000, 464823");
  await card(page).getByText("Homes already stand here.").waitFor();
  assert.equal(await card(page).getByRole("button", { name: /Design|Draw/ }).count(), 0);
});

const FIELD = [[[193440, 210870], [193640, 210870], [193640, 211030], [193440, 211030]], [[193460, 210890], [193480, 210890], [193480, 210910], [193460, 210910]]];
await test(
  "any other land shows its registered edge, and what isn't part of it is kept clear",
  async (page) => {
    await tapAt(page, "193540, 210950");
    await card(page).getByText("3.16 ha in one title. Not set aside for homes in the council’s draft plan.").waitFor();
    await card(page).getByRole("button", { name: "Design this land" }).click();
    await finished(page);
    await page.getByRole("tab", { name: "Land" }).click();
    await page.locator("#panel").getByText("Not part of this land").waitFor();
  },
  { titles: [FIELD] }
);

// Former Hakin Junior School: 1.46 ha in the council's list. Its pin is at 189480, 205815.
const schoolOf = (size: number) => [[[189480 - size, 205815 - size], [189480 + size, 205815 - size], [189480 + size, 205815 + size], [189480 - size, 205815 + size]]];
await test(
  "a site the council lists without its edge is a pin: a tap says how many homes, and the design knows it too",
  async (page) => {
    await tapAt(page, "189480, 205815");
    await card(page).getByRole("heading", { name: "Former Hakin Junior School, Milford Haven" }).waitFor();
    await card(page).getByText("1.46 ha set aside for about 43 homes. Publicly owned.").waitFor();
    await card(page).getByText("draft").waitFor();
    await card(page).getByText("We placed this pin ourselves").waitFor();
    await card(page).getByRole("button", { name: "Design this land" }).click();
    await finished(page);
    await choices(page).getByRole("radio", { name: "Draft plan 43", checked: true }).waitFor();
  },
  { titles: [schoolOf(60)] }
);

await test(
  "a pin on a much bigger title is only part of it, so there's nothing to take whole",
  async (page) => {
    await tapAt(page, "189480, 205815");
    await card(page).getByText("The registered land there is 9.00 ha.").waitFor();
    assert.equal(await card(page).getByRole("button", { name: "Design this land" }).count(), 0);
  },
  { titles: [schoolOf(150)] }
);

await test(
  "where we don't have the council's plan, the card says so instead of guessing",
  async (page) => {
    await tapAt(page, "318000, 180000");
    await card(page).getByText("3.16 ha in one title. We don’t have the plan for Cardiff.").waitFor();
  },
  { titles: [FIELD], council: "Cardiff" }
);

await test(
  "a farm isn't one site: its edge is there to draw along, and a point near a corner lands on it",
  async (page) => {
    await tapAt(page, "193540, 210950");
    await card(page).getByText("48 ha in one title, too big for one design.").waitFor();
    assert.equal(await card(page).getByRole("button", { name: "Design this land" }).count(), 0);
    await page.waitForTimeout(700);
    await card(page).getByRole("button", { name: "Draw part of it" }).click();
    // The whole farm is in view, 600 m by 800 m. Its bottom left corner, missed by a few pixels.
    const at = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>(".find-land canvas")!;
      const b = c.getBoundingClientRect();
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let [w, s] = [Infinity, 0];
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4] > 200 && d[(y * c.width + x) * 4 + 3] > 200) [w, s] = [Math.min(w, x), Math.max(s, y)];
      return { x: b.x + (w * b.width) / c.width, y: b.y + (s * b.height) / c.height };
    });
    for (const [dx, dy] of [[5, -4], [110, -3], [110, -100], [4, -100]]) await page.mouse.click(at.x + dx, at.y + dy, { delay: 30 });
    await page.keyboard.press("Enter");
    await designed(page);
    const { boundary } = decodeStoredSiteState((await page.evaluate(() => localStorage.getItem("plotline.siteState.v1")))!)!;
    assert.deepEqual(boundary[0], [193240, 210550], "the first point is the farm's own corner");
    assert.equal(boundary[1][1], 210550, "the second is on its edge");
    assert.equal(boundary[3][0], 193240, "and so is the last");
  },
  { titles: [[[[193240, 210550], [193840, 210550], [193840, 211350], [193240, 211350]]]] }
);

await test(
  "when the Land Registry's map doesn't answer it says so, and drawing still works",
  async (page) => {
    await tapAt(page, "193540, 210950");
    await card(page).getByText("The Land Registry’s map didn’t answer.").waitFor();
    await card(page).getByRole("button", { name: "Draw round it" }).click();
    await page.getByText("Click round your land").waitFor();
  },
  { titles: null }
);

await test("money changes reprice the same layout, and can be put back", async (page) => {
  await openSite(page, "Fern Rise");
  await finished(page);
  const before = await homes(page);
  await page.getByRole("tab", { name: "Costs" }).click();
  const land = page.locator("dl dd").nth(1);
  const was = await land.innerText();
  await page.getByLabel("Sale price").fill("3500");
  await page.keyboard.press("Enter");
  assert.notEqual(await land.innerText(), was);
  assert.equal(await homes(page), before);
  await page.getByRole("button", { name: /^Back to £2,\d{3}/ }).click();
  assert.equal(await land.innerText(), was);
});

await test("the full appraisal is the Costs tab with every line in it: it adds up, any rate can change, and Escape closes it", async (page) => {
  await openSite(page, "Beaconing Fields");
  await finished(page);
  await page.getByRole("tab", { name: "Costs" }).click();
  const pounds = (t: string) => Number(t.replace("−", "-").replace(/[£,]/g, ""));
  const short = await page.locator("#panel [data-figure]").allInnerTexts();
  const figures = short.map(pounds).filter((n) => Number.isFinite(n));
  const total = figures.pop()!;
  assert.equal(figures.reduce((t, n) => t + n, 0), total);
  await page.getByRole("button", { name: "Full appraisal" }).click();
  const table = page.getByRole("dialog").getByRole("table");
  const last = () => table.locator("tr").last().locator("td").innerText().then(pounds);
  const all = await last();
  assert.ok(Math.abs(all - total) <= 1000, `${all}, not ${total}`);
  await page.getByLabel("Contingency").fill("10");
  await page.keyboard.press("Enter");
  assert.ok((await last()) < all);
  await page.getByRole("button", { name: "Back to 5%" }).click();
  assert.equal(await last(), all);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
});

/** How many pixels the answer to a question is painting on the map. */
const answering = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".site-answer canvas");
    if (!c?.width) return 0;
    const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
    return n;
  });

await test("tap a cost and the plan shows what it pays for; Escape, another tab or a change puts it away", async (page) => {
  await openSite(page, "Fern Rise");
  await finished(page);
  assert.equal(await answering(page), 0);
  await page.getByRole("tab", { name: "Costs" }).click();
  const sales = page.getByRole("button", { name: /^Sales/ });
  await sales.click();
  await page.getByText(/^£\d+k to £\d+k a home/).waitFor();
  assert.equal(await sales.getAttribute("aria-pressed"), "true");
  await page.waitForTimeout(1200);
  assert.ok((await answering(page)) > 20_000, "nothing on the plan changed");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  assert.equal(await sales.getAttribute("aria-pressed"), "false");
  assert.equal(await answering(page), 0);
  await page.getByRole("button", { name: /^Roads and outside works/ }).click();
  await page.getByText(/^\d+ m of new road, plus/).waitFor();
  await page.getByRole("tab", { name: "Design" }).click();
  await page.waitForTimeout(100);
  assert.equal(await answering(page), 0);
  // Contributions, fees and profit aren't on the drawing, so there's nothing to press.
  await page.getByRole("tab", { name: "Costs" }).click();
  assert.equal(await page.getByRole("button", { name: /^(Council contributions|Fees|Finance|Profit)/ }).count(), 0);
});

await test("a rule says its number, and the tape measure goes to the tightest spot and back", async (page) => {
  await openSite(page, "Beaconing Fields");
  await designed(page);
  await settled(page);
  const scale = () => page.evaluate(() => document.querySelector("main")!.innerText.match(/(\d+) m\b/)?.[1]);
  const wide = await scale();
  await page.getByRole("tab", { name: "Planning" }).click();
  const row = page.getByRole("button", { name: /Between backs/ });
  const m = Number(/([\d.]+) m/.exec(await row.innerText())![1]);
  assert.ok(m >= 21, `${m} m between backs`);
  await row.click();
  await page.getByText(`Closest backs, ${m.toFixed(1)} m. Councils usually want 21 m`).waitFor();
  await page.waitForTimeout(1300);
  assert.notEqual(await scale(), wide, "the map didn't go in for a closer look");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  // However long a busy machine takes over it.
  for (let i = 0; i < 40 && (await scale()) !== wide; i++) await page.waitForTimeout(200);
  assert.equal(await scale(), wide, "the map didn't come back");
});

await test("the bin lorry goes round, comes back and says how many moves; a better design waits until it's done", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await settled(page);
  assert.equal(await page.getByText("Bin lorry").count(), 0, "the lorry is out of the way of the design");
  await page.getByRole("tab", { name: "Planning" }).click();
  await page.getByRole("button", { name: /Bin lorry/ }).click();
  await page.getByText("The bin lorry is on its round").waitFor({ timeout: 30_000 });
  // Read once it's going: on a slow machine a better design can still land just before.
  const fit = await homes(page);
  assert.equal(await page.getByRole("button", { name: "Again" }).count(), 0);
  await page.getByText(/A bin lorry turns round in|A bin lorry never has to turn round/).waitFor({ timeout: 40_000 });
  assert.equal(await homes(page), fit);
  assert.match(await page.getByRole("button", { name: /Met Bin lorry/ }).innerText(), /moves|No turning/);
  await page.getByRole("button", { name: "Again" }).click();
  await page.getByText("The bin lorry is on its round").waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForTimeout(100);
  assert.equal(await answering(page), 0);
});

await test("a change says what it was worth, and a better design turning up doesn't", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await settled(page);
  const worth = page.getByTitle("From your last change");
  assert.equal(await worth.count(), 0);
  await finished(page);
  assert.equal(await worth.count(), 0);
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByLabel("Sale price").fill("3500");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  assert.match(await worth.innerText(), /^\+£/);
  // One press of Undo puts it back, straight from the box.
  await page.getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(200);
  assert.match(await worth.innerText(), /^−£/);
  await worth.waitFor({ state: "detached", timeout: 10_000 });
});

await test("undo and redo", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  const which = (name: string) => page.getByRole("radio", { name, checked: true });
  await page.getByRole("radio", { name: "My own" }).click();
  // Garages are part of picking your own, and nowhere else.
  await page.getByRole("switch", { name: /Garages/ }).click();
  assert.equal(await page.getByRole("switch", { name: /Garages/ }).getAttribute("aria-checked"), "true");
  await page.getByRole("button", { name: "Undo" }).click();
  assert.equal(await page.getByRole("switch", { name: /Garages/ }).getAttribute("aria-checked"), "false");
  await page.getByRole("button", { name: "Undo" }).click();
  await which("Built locally").waitFor();
  assert.equal(await page.getByRole("switch", { name: /Garages/ }).count(), 0);
  await page.keyboard.press("Control+Shift+z");
  await which("My own").waitFor();
});

await test("dragging a corner: the homes keep up, and going back brings back the same design", async (page) => {
  await openSite(page, "Beaconing Fields");
  await finished(page);
  await page.getByRole("tab", { name: "Land" }).click();
  const before = await homes(page);
  await page.evaluate(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = [] as string[]);
    const land = document.querySelectorAll("dl dd")[1];
    new MutationObserver(() => seen.at(-1) !== land.textContent && seen.push(land.textContent ?? "")).observe(land, { subtree: true, childList: true, characterData: true });
  });
  // A corner halfway down the left side, where the map puts it at this window size.
  const box = (await page.locator("main").boundingBox())!;
  const [x, y] = [box.x + 137, box.y + 571];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(x + i * 2, y);
    await page.waitForTimeout(50);
  }
  const updates = await page.evaluate(() => (window as unknown as { seen: string[] }).seen.length);
  await page.mouse.up();
  assert.ok(updates >= 5, `the figures only changed ${updates} times during the drag`);
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Undo" }).click();
  await settled(page);
  assert.equal(await homes(page), before);
});

/** A road right across the map, along or below the foot of the site `drawSite` draws round Johnston (193540, 210950). */
const across = (topM: number): [number, number][][] => [[[193000, topM - 6], [194200, topM - 6], [194200, topM], [193000, topM]]];

await test("a first sketch is never passed off as a design, even when the maps answer halfway through", async (page) => {
  // Found on the live app, 29 Dec 2026: the flood map answered during the first look, and the sketch behind it, 41 homes on one road, was shown with its figures.
  const corner: [number, number][] = [[192060, 207515], [192095, 207515], [192095, 207540], [192060, 207540]];
  await page.route("**/api/site-layers**", async (r) => {
    await new Promise((go) => setTimeout(go, 700));
    await r.fulfill({ json: { status: "ok", flood: { anyPct: 2, zones: [{ id: "rivers-3", source: "rivers", zone: 3, percent: 2, areaM2: 800, polygons: [[corner]], cover: [corner] }] }, sources: { flood: { name: "Flood map", date: "2026" } } } });
  });
  await openSite(page, "Beaconing Fields");
  const seen = new Set<number>();
  const first = Date.now();
  for (let done = false; !done && Date.now() - first < DESIGNED; ) {
    const [figure, looking] = await page.evaluate(() => [document.querySelector("dl dd")?.textContent ?? "", document.body.innerText.includes("Trying for a better design")] as const);
    if (/^\d+$/.test(figure)) seen.add(Number(figure));
    done = seen.size > 0 && !looking;
    await page.waitForTimeout(60);
  }
  await settled(page);
  const last = await homes(page);
  assert.ok([...seen].every((n) => n > last / 2), `showed ${[...seen].join(", ")} on the way to ${last}`);
});

await test("a road on both sides: where the design runs through, it says the council must agree the second way in", async (page) => {
  const { corner } = await drawSite(page);
  await page.mouse.click(...corner(0));
  await finished(page);
  await page.getByRole("button", { name: "Share" }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  const isThrough = decodeHashToSiteState(url.split("#")[1])!.secondEntrance !== null;
  assert.equal(await page.getByText("The council must agree the second way in").count(), isThrough ? 1 : 0);
}, { roads: [across(210904), across(211002)] });

await test("no road against the land: it says the way in stops short", async (page) => {
  const { corner } = await drawSite(page);
  await page.mouse.click(...corner(0));
  await designed(page);
  await page.getByText(/The way in is \d+ m short of a road/).waitFor();
}, { roads: [across(210880)] });

// North of The Kilns, Llangwm, and the inside kerb of the road round it, rounded. Found on the live app, 30 Dec 2026: the road map took
// longer than we wait, so the way in was a guess, and it stayed 17 m short of a road that runs along the red line.
const KILNS = [[198690, 209781], [198701, 209768], [198712, 209757], [198721, 209750], [198737, 209742], [198746, 209764], [198789, 209759], [198790, 209728], [198827, 209724], [198817, 209827], [198813, 209926], [198640, 209929], [198642, 209880], [198656, 209841], [198664, 209829], [198675, 209815], [198677, 209794]];
const KILNS_KERB: [number, number][] = [[198831, 209668], [198778, 209710], [198740, 209734], [198720, 209746], [198705, 209758], [198676, 209786], [198657, 209810], [198649, 209827], [198635, 209864], [198633, 209926]];
await test(
  "roads that turn up late still put the way in on one",
  async (page) => {
    await page.route("**/api/roads**", async (r) => {
      await new Promise((go) => setTimeout(go, 6000));
      await r.fulfill({ json: { status: "ok", roads: [[[...KILNS_KERB, ...[...KILNS_KERB].reverse().map(([e, n]) => [e - 5, n - 4])]]], buildings: [] } });
    });
    await tapAt(page, "198730, 209850");
    await card(page).getByRole("button", { name: "Design this land" }).click();
    await page.getByText(/short of a road/).waitFor({ state: "detached" });
    await designed(page);
    await page.waitForTimeout(5000);
    await finished(page);
    assert.equal(await page.getByText(/short of a road/).count(), 0);
    assert.ok((await homes(page)) > 40);
  },
  { titles: [[KILNS]] }
);

await test("a road dragged somewhere it can't go stops, says why, and never loses the homes", async (page) => {
  const { corner } = await drawSite(page);
  await page.mouse.click(...corner(0));
  await finished(page);
  await page.waitForTimeout(600);
  // Any handle well inside the site: the one on the edge is the way in.
  const box = (await page.locator("main").boundingBox())!;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const perM = Math.min((box.width - 130) / 110, (box.height - 120) / 90);
  const tried: [number, number][] = [];
  const nextHandle = async (): Promise<[number, number] | null> => {
    for (let y = -45 * perM + 40; y <= 45 * perM - 40; y += 18) {
      for (let x = -55 * perM + 40; x <= 55 * perM - 40; x += 18) {
        const at: [number, number] = [cx + x, cy + y];
        if (tried.some((t) => Math.hypot(t[0] - at[0], t[1] - at[1]) < 50)) continue;
        await page.mouse.move(...at);
        if (await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main div")].some((d) => d.style.cursor === "grab"))) return at;
      }
    }
    return null;
  };
  // Where a side road meets its parent it only slides along, and nothing stops that. So go on until a handle that can be stopped is.
  let stopped = false;
  while (!stopped && tried.length < 6) {
    const found = await nextHandle();
    assert.ok(found, `none of ${tried.length} road handles could be stopped`);
    tried.push(found);
    await page.mouse.down();
    const counts: number[] = [];
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(found[0] + Math.sin(i / 4) * i * 12, found[1] - i * 14);
      await page.waitForTimeout(40);
      counts.push(await homes(page));
    }
    stopped = await page.getByText(/It can’t go there/).waitFor({ timeout: 3000 }).then(() => true, () => false);
    await page.mouse.up();
    assert.ok(Math.min(...counts) > 0, `the homes vanished mid-drag: ${counts}`);
    await settled(page);
    assert.ok((await homes(page)) > 0);
    assert.equal(await page.locator("main").getByRole("alert").count(), 0);
  }
  assert.ok(stopped, "no road was ever stopped");
});

await test("the engine fails to load: says so, and Try again works", async (page) => {
  let blocked = true;
  // A worker's own script is the only one asked for by a worker.
  await page.context().route("**/_next/static/**", (r) => (blocked && r.request().resourceType() === "script" && /worker/i.test(r.request().url()) ? r.abort() : r.fallback()));
  await page.reload();
  await openSite(page, "Fern Rise");
  await page.getByText("The design didn’t finish.").waitFor({ timeout: 20_000 });
  blocked = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await designed(page);
  assert.ok((await homes(page)) > 5);
});

await test("land marked as off limits is kept, listed and can be removed", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Land" }).click();
  const zones = page.getByRole("button", { name: /^Remove:/ });
  const had = await zones.count();
  await page.getByRole("button", { name: /^No homes here/ }).click();
  const box = (await page.locator("main").boundingBox())!;
  for (const [x, y] of [[420, 420], [520, 420], [520, 480]]) await page.mouse.click(box.x + x, box.y + y);
  await page.getByRole("button", { name: "Finish" }).click();
  assert.equal(await zones.count(), had + 1);
  await zones.last().click();
  assert.equal(await zones.count(), had);
});

await test("what the open maps find is said in plain words, and so is what they can't", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Planning" }).click();
  // A job to sort out in planning, not a stop sign over the design.
  assert.equal(await page.getByText("could hold this up").count(), 0);
  assert.deepEqual(await page.locator("#panel h2").allInnerTexts(), ["Every council checks", "Depends on the site"]);
  // Three answers, each with its list: somebody to ring, money in the costs, or nothing to do.
  assert.deepEqual(await page.locator("#panel h3").allInnerTexts(), ["To do", "In the costs", "Sorted"]);
  assert.match(await page.locator("#in-the-costs").innerText(), /Nitrogen credits\s+£\d+k/);
  assert.match(await page.locator("#to-do").innerText(), /The council\s+Nitrogen limits\s+No date yet/);
  await page.getByRole("button", { name: /^Sorted/ }).click();
  await page.getByText("Unlikely here").waitFor();
  await page.getByText("Goes in with every application").click();
  // The council's own fee: £667 a home in Wales, up to 25.
  const fee = page.locator("li", { hasText: "Form, fee and ownership certificate" });
  assert.equal((Number((await fee.innerText()).match(/£([\d,]+)/)![1].replaceAll(",", "")) / 667) % 1, 0);
  await page.getByText("Nitrogen limits", { exact: true }).click();
  await page.getByText("No homes get approved unless they add none overall.").waitFor();
  await page.getByText("hopes to start taking names for them").waitFor();
  // Common land, and the buildings that come with the roads.
  await page.locator("#panel").getByText("2 maps didn’t answer").waitFor();
  await page.getByText("Ask about these").click();
  await page.getByText("An ecologist, on the land").waitFor();
}, {
  checks: { status: "ok", nation: "W", hits: [{ id: "nitrogen", onSite: true, withinM: 0, names: ["Milford Haven Inner"] }, { id: "radon", onSite: true, withinM: 0, names: [], grade: "10 to 30%" }], clear: ["monument", "listed"], failed: ["common-land"] },
});

const JUST_RADON = { status: "ok", nation: "W", hits: [{ id: "radon", onSite: true, withinM: 0, names: [], grade: "10 to 30%" }], clear: ["monument"], failed: [] };
const house = (w: number, south: number) => ({ outline: [[w, south], [w + 8, south], [w + 8, south + 8], [w, south + 8]], home: true });

await test("what's on this land depends on this land, and each thing shows itself on the plan", async (page) => {
  const { corner } = await drawSite(page);
  await page.mouse.click(...corner(0));
  await designed(page);
  await settled(page);
  await page.getByRole("tab", { name: "Planning" }).click();
  // Homes keep off the flood land, and most of the site is out of it.
  await page.getByText("Flooding", { exact: true }).click();
  await page.getByText("so the design keeps off it").waitFor();
  await page.getByText("Trees", { exact: true }).click();
  await page.getByText(/^There are trees over about \d+% of the site/).waitFor();
  await page.getByText("Bats", { exact: true }).click();
  await page.getByText(/^About \d+ m of hedge and trees on or beside the site/).waitFor();
  await page.getByText("Newts", { exact: true }).click();
  await page.getByText(/There’s a pond within 500 m, the nearest about \d+ m away|There’s a pond within 500 m, about \d+ m away/).waitFor();
  for (const [name, said] of [["Flooding", /30% of the site is in a flood zone/], ["Trees", /^Trees over about \d+% of the site/], ["Bats", /The hedges and trees bats would follow/], ["Newts", /1 pond, the nearest \d+ m away/]] as const) {
    const look = page.getByRole("button", { name: `Show it on the plan: ${name}` });
    await look.click();
    await page.getByText(said).waitFor();
    await page.waitForTimeout(1500);
    assert.ok((await answering(page)) > 5_000, `${name}: nothing on the plan changed`);
    assert.equal(await look.getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.waitForTimeout(900);
    assert.equal(await answering(page), 0);
  }
  await page.getByText("Unlikely here").click();
  await page.getByText(/^Buildings already here, Ancient monument\./).waitFor();
}, {
  roads: [across(210904)],
  checks: { status: "ok", nation: "W", hits: [], clear: ["monument"], failed: [] },
  nature: { hedges: [[[193440, 211000], [193640, 211000]]], trees: [[[193595, 210930], [193610, 210930], [193610, 210960], [193595, 210960]]], woods: [[[[193400, 210880], [193520, 210880], [193520, 211020], [193400, 211020]]]], ponds: [[[193700, 211080], [193712, 211080], [193712, 211092], [193700, 211092]]] },
  flood: [{ id: "rivers-3", source: "rivers", zone: 3, percent: 30, areaM2: 3000, polygons: [[[[193480, 210970], [193600, 210970], [193600, 211000], [193480, 211000]]]], cover: [[[193480, 210970], [193600, 210970], [193600, 211000], [193480, 211000]]] }],
});

await test("homes already on the land are pointed out before anything else", async (page) => {
  const { corner } = await drawSite(page);
  await page.mouse.click(...corner(0));
  await designed(page);
  await page.getByText("Buildings already here could hold this up").waitFor();
  await page.getByRole("tab", { name: "Planning" }).click();
  await page.getByText("Buildings already here", { exact: true }).click();
  await page.getByText("A building already stands on this land, and it’s a home.").waitFor();
}, { roads: [across(210904)], buildings: [house(193536, 210950)], checks: JUST_RADON });

await test("maps that don't answer are never taken for good news", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Planning" }).click();
  await page.getByText("so nothing here is checked").waitFor();
  await page.getByText("The open maps didn’t answer", { exact: true }).waitFor();
  assert.equal(await page.getByText("Every rule we check is met").count(), 0);
}, { checks: { status: "unavailable" } });

await test("the design stands on the real ground, and what the walls and earth cost can be changed", async (page) => {
  await openSite(page, "Fern Rise");
  await finished(page);
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByRole("button", { name: "Full appraisal" }).click();
  await page.getByLabel("Retaining walls").waitFor();
  const land = page.getByRole("dialog").locator("dl dd").first();
  const was = await land.innerText();
  await page.getByLabel(/^Earth (taken away|brought in)$/).fill("400");
  await page.keyboard.press("Enter");
  assert.notEqual(await land.innerText(), was);
});

await test("no ground heights: it says the layout is drawn as if flat", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Land" }).click();
  await page.getByText("drawn as if flat").waitFor();
}, { ground: false });

await test("a sewer drawn across the site keeps homes off it, and can be removed", async (page) => {
  await openSite(page, "Fern Rise");
  await finished(page);
  await page.getByRole("tab", { name: "Land" }).click();
  const before = await homes(page);
  await page.getByRole("button", { name: /^Sewer/ }).click();
  const box = (await page.locator("main").boundingBox())!;
  await page.mouse.click(box.x + 300, box.y + 300);
  await page.getByText("Keep clicking").waitFor();
  await page.mouse.click(box.x + 700, box.y + 560);
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByText("homes 3.5 m away").waitFor();
  await settled(page);
  assert.ok((await homes(page)) <= before);
  await page.getByRole("button", { name: "Remove: Sewer" }).click();
  await page.getByText("homes 3.5 m away").waitFor({ state: "detached" });
});

await test("a shared link opens the same homes for someone else", async (page) => {
  await openSite(page, "Beaconing Fields");
  // While it's still looking, homes are filled in quickly and can be one or two short.
  await finished(page);
  await page.getByRole("button", { name: "Share" }).click();
  const n = await homes(page);
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => localStorage.clear());
  await page.goto("about:blank");
  await page.goto(url);
  await designed(page);
  await settled(page);
  assert.equal(await homes(page), n);
});

/** Nothing on screen may be another council's. */
const noneOfPembrokeshires = async (page: Page) => assert.doesNotMatch(await page.locator("body").innerText(), /Pembrokeshire|FVR/);

await test("in Leeds it asks which part, since that sets the share of affordable homes, and one tap gives the land value", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByText("Needs one figure").waitFor();
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByText("Which part of Leeds?").waitFor();
  assert.equal(await page.getByRole("button", { name: "Full appraisal" }).count(), 0);
  await page.getByRole("radio", { name: "Outer north 35%" }).click();
  await page.getByText("Likely range").waitFor();
  assert.equal(await page.getByRole("radio", { name: "Outer north 35%" }).getAttribute("aria-checked"), "true");
  assert.equal(await page.getByText("viability test").count(), 0);
  await noneOfPembrokeshires(page);
  await page.getByRole("button", { name: "Full appraisal" }).click();
  await page.getByText("£435,000").waitFor();
  await page.getByText("Where every figure comes from").click();
  await page.getByText("Leeds Core Strategy, policy H5, 2019").waitFor();
  await noneOfPembrokeshires(page);
}, { council: "Leeds" });

await test("in Lancashire, Preston goes by its own study", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("radio", { name: "Built locally" }).waitFor();
  await noneOfPembrokeshires(page);
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByRole("radio", { name: "Towns and city 30%" }).click();
  await page.getByText("Council’s viability test").waitFor();
  // Less profit on the affordable ones: the rate shown is the one used.
  assert.match(await page.getByLabel("Profit").inputValue(), /^15\.\d$/);
  // The land value sits between the two ends shown under it, a loss included.
  const shown = await page.getByRole("tabpanel", { name: "Costs" }).innerText();
  const money = (words: RegExp) => {
    const [, minus, figure, unit] = shown.match(words)!;
    return (minus ? -1 : 1) * Number(figure.replace(/,/g, "")) * (unit === "m" ? 1e6 : unit === "k" ? 1e3 : 1);
  };
  const land = money(/Land value\s+(−?)£([\d.,]+)()/);
  const least = money(/Likely range\s+(−?)£([\d.,]+)([mk]?)/);
  const most = money(/Likely range\s+−?£[\d.,]+[mk]?\s+(?:to\s+)?(−?)£([\d.,]+)([mk]?)/);
  assert.ok(least <= land && land <= most, `${land} isn't between ${least} and ${most}`);
  assert.ok(least < 0, "Preston's worst case is a loss, and the range should say so");
  await page.getByRole("button", { name: "Full appraisal" }).click();
  await page.getByRole("rowheader", { name: "Community Infrastructure Levy" }).waitFor();
  await page.getByText("Where every figure comes from").click();
  await page.getByText(/£1,504 in Central Lancashire Local Plan viability report/).waitFor();
  await noneOfPembrokeshires(page);
}, { council: "Preston" });

await test("...Fylde has one share for everywhere, so nothing is asked", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await settled(page);
  assert.equal(await page.getByText("Needs one figure").count(), 0);
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByText("Likely range").waitFor();
  assert.equal(await page.getByLabel("Affordable homes").inputValue(), "30");
  await noneOfPembrokeshires(page);
}, { council: "Fylde" });

await test("...and where we don't hold the share yet, it says what's missing", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByText("Missing for West Lancashire").waitFor();
  await page.getByLabel("Affordable homes").fill("30");
  await page.keyboard.press("Enter");
  await page.getByText("Likely range").waitFor();
  await noneOfPembrokeshires(page);
}, { council: "West Lancashire" });

await test("where we hold no prices, it asks for one too", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByText("Needs a sale price").waitFor();
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByText("Missing for Highland").waitFor();
  await page.getByLabel("Sale price").fill("3400");
  await page.keyboard.press("Enter");
  await page.getByLabel("Affordable homes").fill("25");
  await page.keyboard.press("Enter");
  await page.getByText("Likely range").waitFor();
}, { council: "Highland" });

await test("the report opens with every page, and 3D opens", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("tab", { name: "Report" }).click();
  await page.getByRole("button", { name: "Open the report" }).last().click();
  for (const heading of ["The homes", "The land", "What could hold it up", "The money", "From sales to land", "Where the figures come from"]) await page.getByRole("heading", { name: heading }).waitFor();
  await page.getByRole("heading", { name: /^(Every rule met|Rules checked)$/ }).waitFor();
  const pages = await page.pdf({ preferCSSPageSize: true }).then((b) => b.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length);
  assert.equal(pages, 6);
  await page.keyboard.press("Escape");
  // Changing roads belongs to the plan: nothing about it is left on screen in 3D. The map is, so its credit stays.
  await page.getByRole("tab", { name: "Design" }).click();
  await page.getByRole("button", { name: "Add a road" }).click();
  await page.getByText("Drag from a road").waitFor();
  await page.getByRole("radio", { name: "3D" }).click();
  await page.getByRole("img", { name: "The site in 3D" }).waitFor();
  assert.equal(await page.getByText("Drag from a road").count(), 0);
  await page.getByText("Contains OS data © Crown copyright").first().waitFor();
  // The plan stays under it until the first picture is up, and is there again the moment you go back.
  // (3D draws its floor from maps of its own, out of sight.)
  await page.locator("main .ol-viewport").waitFor({ state: "hidden" });
  await page.getByRole("radio", { name: "Plan" }).click();
  await page.locator("main .ol-viewport").waitFor({ timeout: 1000 });
  assert.equal(await page.getByRole("img", { name: "The site in 3D" }).count(), 0);
});

await test("the planning pack: every sheet on its own paper, drawn to the scale it says, with no prices, and a CAD file", async (page) => {
  await openSite(page, "Fern Rise");
  await finished(page);
  const fit = await homes(page);
  await page.getByRole("tab", { name: "Report" }).click();
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download for CAD (DXF)" }).click();
  const cad = await saving;
  assert.match(cad.suggestedFilename(), /^[\w ,.-]+\.dxf$/);
  const dxf = readFileSync(await cad.path(), "latin1");
  assert.equal(dxf.split("POLYLINE\r\n  8\r\nHOUSE\r\n").length - 1, fit);

  await page.getByRole("button", { name: "Open the planning pack" }).click();
  for (const heading of ["Homes and parking", "Rules, and what this does", "Found on the land", "Still to get before you apply"]) await page.getByRole("heading", { name: heading, exact: true }).waitFor();
  const said = await page.locator("[data-report]").innerText();
  assert.doesNotMatch(said.replace(/£2,500 to £7,000|£4,750/g, ""), /£/, "a price in the council's pack");
  await page.getByText("A bin lorry turns round in 3 moves", { exact: false }).first().waitFor({ timeout: 30_000 });
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  const sheets = pdf.match(/\/Type\s*\/Page[^s]/g)!.length;
  assert.equal(sheets, Number(/1 of (\d+)/.exec(said)![1]), "a sheet runs over");
  assert.ok(new Set(pdf.match(/\/MediaBox\s*\[[^\]]+\]/g)).size >= 2, "every sheet came out the same size");
  // A millimetre on the paper is what the scale says it is on the ground.
  await page.emulateMedia({ media: "print" });
  for (const name of ["Location plan", "Proposed layout", "Bin lorry", "Levels"]) {
    const got = await page.getByRole("img", { name, exact: true }).evaluate((svg) => {
      const scale = Number(/1:([\d,]+) at/.exec(svg.closest("section")!.innerText)![1].replace(/,/g, ""));
      const view = (svg as SVGSVGElement).viewBox.baseVal;
      return { scale, metres: view.width, mm: svg.getBoundingClientRect().width / (96 / 25.4) };
    });
    assert.ok(Math.abs((got.mm * got.scale) / 1000 / got.metres - 1) < 0.004, `${name}: ${got.mm.toFixed(1)}mm at 1:${got.scale} shows ${got.metres.toFixed(1)}m`);
  }
});

await test("the site is drawn on the map in colour, and lines up with the red line", async (page) => {
  await openSite(page, "Fern Rise");
  await finished(page);
  /** How much of the drawing is painted, how much of that is grey or white, and the box it fills, in screen pixels. */
  const look = () =>
    page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>(".site-drawing canvas")!;
      const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
      let [painted, plain, left, right] = [0, 0, c.width, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 250) continue;
        painted++;
        if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 12) plain++;
        const x = (i / 4) % c.width;
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      return { painted: painted / (c.width * c.height), plain: plain / painted, left, right };
    });
  const colour = await look();
  assert.ok(colour.painted > 0.15, `only ${colour.painted} of the map is drawn on`);
  assert.ok(colour.plain < 0.5, "the plan should be in colour");
  // The red line (#ff6b6b in the dark look) is on its own canvas. If the two ever part company, the drawing is in the wrong place.
  const red = await page.evaluate(() => {
    const xs: number[] = [];
    for (const c of document.querySelectorAll<HTMLCanvasElement>(".ol-layers canvas")) {
      if (c.closest(".site-drawing") || !c.width) continue;
      const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < data.length; i += 4) if (data[i] > 250 && Math.abs(data[i + 1] - 107) < 12 && Math.abs(data[i + 2] - 107) < 12 && data[i + 3] > 250) xs.push((i / 4) % c.width);
    }
    return [Math.min(...xs.slice(0, 50000)), xs.reduce((m, x) => Math.max(m, x), 0)];
  });
  assert.ok(Math.abs(red[0] - colour.left) < 25 && Math.abs(red[1] - colour.right) < 25, `red line ${red}, drawing ${colour.left} to ${colour.right}`);
});

/** How many different drawings of the site there are in the half second after its figures are up. */
const frames = (page: Page) =>
  page.evaluate(async () => {
    const seen = new Set<string>();
    // Small copies: a full-size one takes so long that the design is over before the third.
    const small = new OffscreenCanvas(200, 200).getContext("2d", { willReadFrequently: true })!;
    while (!/^\d+$/.test(document.querySelector("dl dd")?.textContent ?? "")) await new Promise(requestAnimationFrame);
    for (const until = performance.now() + 500; performance.now() < until; await new Promise(requestAnimationFrame)) {
      small.clearRect(0, 0, 200, 200);
      small.drawImage(document.querySelector<HTMLCanvasElement>(".site-drawing canvas")!, 0, 0, 200, 200);
      seen.add(small.getImageData(0, 0, 200, 200).data.join());
    }
    return seen.size;
  });

await test("a design draws itself once, and only when it is new", async (page) => {
  await openSite(page, "Fern Rise");
  assert.ok((await frames(page)) > 3, "the first design draws itself");
  // A better design turning up changes the drawing too, so wait until none can.
  await finished(page);
  // Back from another view it's simply there.
  await page.getByRole("radio", { name: "3D" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("radio", { name: "Plan" }).click();
  await page.waitForTimeout(100);
  assert.equal(await frames(page), 1);
});

await test("somebody who has asked for less movement gets the design straight away", async (page) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSite(page, "Fern Rise");
  // One more only if a better design lands while we look.
  assert.ok((await frames(page)) < 3);
  assert.ok((await homes(page)) > 0);
});

await test("a browser that can't draw 3D says so and carries on", async (page) => {
  await openSite(page, "Fern Rise");
  await designed(page);
  await page.getByRole("radio", { name: "3D" }).click();
  await page.getByText("This browser can’t draw 3D").waitFor();
  await page.getByRole("radio", { name: "Plan" }).click();
  await page.locator(".ol-viewport").waitFor();
}, { webgl: false });

/**
 * The most words each tab gets on a phone, headline and everything on show
 * included (Callum, 30 Dec 2026: "a full scale ruthless waffle eradication
 * audit"). To put something in, take something out. Before this the six
 * came to 738 words on a real site, and now they come to under half.
 */
const MOST_WORDS = { Land: 40, Design: 30, Planning: 108, Costs: 43, Report: 29 };
const wordsIn = (text: string) => text.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;

await test("phone: no tab has more to read than it needs", async (page) => {
  const start = page.locator("#panel");
  const found = wordsIn(await start.innerText());
  assert.ok(found <= 8, `finding land takes ${found} words, and the most is 8`);
  await openSite(page, "Fern Rise");
  await page.waitForFunction(() => /^\d+$/.test(document.querySelector("dl dd")?.textContent ?? ""), null, { timeout: DESIGNED });
  await settled(page);
  for (const [name, most] of Object.entries(MOST_WORDS)) {
    await page.getByRole("tab", { name }).tap();
    const n = wordsIn(await page.getByRole("tabpanel", { name }).innerText());
    assert.ok(n <= most, `${name} takes ${n} words, and the most is ${most}`);
  }
}, {
  phone: true,
  checks: { status: "ok", nation: "W", hits: [{ id: "nitrogen", onSite: true, withinM: 0, names: ["Milford Haven Inner"] }, { id: "coal", onSite: true, withinM: 0, names: [] }, { id: "radon", onSite: true, withinM: 0, names: [], grade: "10 to 30%" }], clear: ["monument", "listed"], failed: [] },
});

await test("phone: open a site, pull the panel up by its tabs, tap the map to put it away", async (page) => {
  await openSite(page, "Fern Rise");
  await page.waitForFunction(() => /^\d+$/.test(document.querySelector("dl dd")?.textContent ?? ""), null, { timeout: DESIGNED });
  await settled(page);
  const top = async () => (await page.locator("aside").boundingBox())!.y;
  await page.waitForTimeout(400);
  const low = await top();
  await page.getByRole("tab", { name: "Costs" }).tap();
  await page.waitForTimeout(500);
  assert.ok((await top()) < low - 100, "the panel should come up");
  await page.touchscreen.tap(60, 120);
  await page.waitForTimeout(500);
  assert.equal(Math.round(await top()), Math.round(low));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  // Asking the plan something gets the panel out of the way, and closing it brings the panel back.
  await page.getByRole("tab", { name: "Costs" }).tap();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /^Building/ }).tap();
  await page.getByText(/m² of homes at £/).waitFor();
  await page.waitForTimeout(500);
  assert.equal(Math.round(await top()), Math.round(low));
  await page.getByRole("button", { name: "Close", exact: true }).tap();
  await page.waitForTimeout(500);
  assert.ok((await top()) < low - 100, "the panel should come back up");
}, { phone: true });

await test("phone: two roads that don't meet are joined with a finger, then finished", async (page) => {
  const at = (x: number, y: number): [number, number] => [193500 + x, 210900 + y];
  const site: SiteState = {
    ...EMPTY,
    boundary: [at(0, 0), at(160, 0), at(160, 150), at(0, 150)],
    entrance: at(80, 0),
    roadEnd: at(80, 60),
    secondEntrance: at(150, 0),
    sideRoads: [{ from: -1, at: 0, end: at(150, 90) }],
  };
  await page.goto(`${BASE}/design#${encodeSiteStateToHash(site)}`);
  await page.reload();
  await settled(page);
  await page.getByText("The roads don’t meet").waitFor({ timeout: DESIGNED });
  await page.waitForTimeout(900); // the map glides to the site
  const box = (await page.locator(".ol-viewport").boundingBox())!;
  // How the app fits a site to a phone: this much space above, beside and below.
  const [top, side, bottom] = [60, 24, 208];
  const mPerPx = Math.max(160 / (box.width - 2 * side), 150 / (box.height - top - bottom));
  const px = (x: number, y: number) => ({ x: box.x + box.width / 2 + (x - 80) / mPerPx, y: box.y + top + (box.height - top - bottom) / 2 - (y - 75) / mPerPx });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...fingers: { x: number; y: number }[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: fingers.map((p, id) => ({ ...p, id })) });

  // A thumb that only rests on a road changes nothing.
  const end = px(80, 60);
  await touch("touchStart", end);
  await touch("touchMove", { x: end.x + 3, y: end.y + 2 });
  await touch("touchEnd");
  await page.waitForTimeout(400);
  assert.equal(await page.getByRole("button", { name: "Undo" }).first().isDisabled(), true);

  // Another finger landing doesn't take what's held with it: first a corner, which is the Land tab's, then a road, which is Design's.
  const turnTo = async (name: string) => {
    for (let i = 0; i < 2; i++) await page.getByRole("tab", { name }).tap(); // Up with its panel, then the panel down again.
    await page.waitForTimeout(300);
  };
  await turnTo("Land");
  const [corner, to, other] = [px(0, 150), px(12, 140), px(110, 110)];
  await touch("touchStart", corner);
  for (let k = 1; k <= 5; k++) await touch("touchMove", { x: corner.x + ((to.x - corner.x) * k) / 5, y: corner.y + ((to.y - corner.y) * k) / 5 });
  await touch("touchStart", to, other);
  for (let k = 1; k <= 4; k++) await touch("touchMove", to, { x: other.x + 6 * k, y: other.y + 6 * k });
  await touch("touchEnd");
  await page.waitForTimeout(600);
  const moved = (await page.evaluate(() => Object.values(localStorage) as string[])).map((v) => decodeStoredSiteState(v)).find((v) => v !== null)!.boundary[3];
  assert.ok(Math.hypot(moved[0] - at(12, 140)[0], moved[1] - at(12, 140)[1]) < 3, `the corner is at ${moved}`);
  await page.getByRole("button", { name: "Undo" }).first().tap();
  await turnTo("Design");
  await page.getByText("The roads don’t meet").waitFor({ timeout: DESIGNED });
  await settled(page);

  // Pulled near the other road, not on it, it joins.
  const near = px(134, 58);
  await touch("touchStart", end);
  for (let k = 1; k <= 10; k++) {
    await touch("touchMove", { x: end.x + ((near.x - end.x) * k) / 10, y: end.y + ((near.y - end.y) * k) / 10 });
    await page.waitForTimeout(50);
  }
  await touch("touchStart", near, other);
  for (let k = 1; k <= 4; k++) {
    await touch("touchMove", near, { x: other.x + 6 * k, y: other.y + 6 * k });
    await page.waitForTimeout(50);
  }
  await touch("touchEnd");
  await page.getByText("1 dead end").waitFor({ timeout: DESIGNED });
  await settled(page);
  const before = await homes(page);

  await page.getByRole("button", { name: "Finish it for me" }).first().tap();
  await page.getByText("Finishing your roads").waitFor();
  await page.getByText("Finishing your roads").waitFor({ state: "detached", timeout: DESIGNED });
  await settled(page);
  const after = await homes(page);
  assert.ok(after > before * 1.5, `${before} homes to ${after}`);
  // It's one thing to undo.
  await page.getByRole("button", { name: "Undo" }).first().tap();
  await settled(page);
  assert.equal(await homes(page), before);
}, { phone: true });

await test("a phone on its side has the panel beside the map, and turning it fits the site again", async (page) => {
  await openSite(page, "Fern Rise");
  await settled(page);
  await page.waitForFunction(() => !/Trying for/.test(document.body.innerText), null, { timeout: DESIGNED });
  const box = (l: ReturnType<Page["locator"]>) => l.boundingBox().then((b) => b!);
  const scale = () => page.getByRole("img", { name: /^Scale/ }).getAttribute("aria-label");
  const upright = await scale();
  await page.setViewportSize({ width: 740, height: 360 });
  await page.waitForTimeout(900);
  const [map, panel, inside] = [await box(page.locator("main")), await box(page.locator("aside")), await box(page.getByRole("tabpanel"))];
  assert.ok(panel.x >= map.x + map.width - 1, "beside it, not over it");
  assert.ok(map.width >= 300 && inside.height >= 180, `${map.width} of map and ${inside.height} of panel`);
  assert.notEqual(await scale(), upright);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(900);
  assert.equal(await scale(), upright);
}, { phone: true });

for (const phone of [true, false]) {
  await test(`text twice the size${phone ? " on a phone" : ""}: nothing is cut short or off the side`, async (page) => {
    await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.documentElement.style.setProperty("font-size", "32px")));
    await page.reload();
    await openSite(page, "Fern Rise");
    await settled(page);
    await page.waitForFunction(() => !/Trying for/.test(document.body.innerText), null, { timeout: DESIGNED });
    for (const name of ["Design", "Planning", "Costs", "Report", "Land"]) {
      const tab = page.getByRole("tab", { name });
      if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
      await page.waitForTimeout(400);
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll("header button, header a, aside button, aside dt, aside dd, aside p, aside span, aside h2")]
          .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest(".sr-only"))
          .filter((el) => {
            const at = el.getBoundingClientRect();
            return at.width > 1 && (at.right > innerWidth + 1 || at.left < -1 || (getComputedStyle(el).display !== "inline" && el.scrollWidth > el.clientWidth + 1));
          })
          .map((el) => el.textContent)
      );
      assert.deepEqual(cut, [], name);
    }
  }, { phone });
}

// --- Accounts ---

const CODE = "123456";
async function signIn(page: Page, email = "sam@example.com") {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.getByLabel("Code").fill(CODE);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
const saved = (page: Page) => page.getByText("Saved", { exact: true }).waitFor({ timeout: 20_000 });

{
  const accounts = new AccountServer();
  await test("save: sign in on the spot, and it opens the same on another computer", async (page) => {
    await openSite(page, "Fern Rise");
    // A better design turning up here would be saved while the other computer is looking.
    await finished(page);
    await page.getByRole("button", { name: "Save" }).click();
    await signIn(page);
    await saved(page);
    const n = await homes(page);
    assert.equal(accounts.sites.length, 1);
    assert.equal(accounts.sites[0].homes, n);
    assert.match(page.url(), /\/design\?site=/);

    const other = await (await newBrowser({ accounts })).newPage();
    await other.goto(`${BASE}/sites`);
    await signIn(other);
    await other.getByRole("link", { name: /Fern Rise/ }).click();
    await designed(other);
    await settled(other);
    await saved(other);
    assert.equal(await homes(other), n);
    const { updated_at } = accounts.sites[0];
    await other.waitForTimeout(3000);
    assert.equal(accounts.sites[0].updated_at, updated_at, "opening a site must not change it");
    await other.context().close();
  }, { accounts });
}

{
  const accounts = new AccountServer();
  await test("a saved site saves its own changes, and keeps them while offline", async (page) => {
    await openSite(page, "Fern Rise");
    await designed(page);
    await page.getByRole("button", { name: "Save" }).click();
    await signIn(page);
    await saved(page);
    await page.getByLabel("Site name").fill("Mill Field");
    await page.waitForTimeout(2000);
    await saved(page);
    // Failed once on a slow machine, 30 Dec 2026, and not in 14 tries since. If it does it again, this says which side is wrong.
    assert.equal(accounts.sites[0].name, "Mill Field", `the account has ${accounts.sites.map((x) => x.name).join(" and ")}, and the screen says ${await page.getByLabel("Site name").inputValue()}`);

    accounts.down = true;
    await page.getByLabel("Site name").fill("Mill Field two");
    await page.getByText("Not saved yet").waitFor();
    await page.close();
    accounts.down = false;
    const again = await page.context().newPage();
    await again.goto(`${BASE}/design`);
    await designed(again);
    await saved(again);
    assert.equal(await again.getByLabel("Site name").inputValue(), "Mill Field two");
    await again.waitForTimeout(2500);
    assert.equal(accounts.sites[0].name, "Mill Field two");
  }, { accounts });
}

{
  const accounts = new AccountServer();
  await test("changed on two computers: neither version is lost without asking", async (page) => {
    await openSite(page, "Fern Rise");
    await designed(page);
    await page.getByRole("button", { name: "Save" }).click();
    await signIn(page);
    await saved(page);
    accounts.changeElsewhere(0, { name: "Their name" });
    await page.getByLabel("Site name").fill("My name");
    await page.getByRole("dialog", { name: /changed somewhere else/ }).waitFor();
    assert.equal(accounts.sites[0].name, "Their name");
    await page.getByRole("button", { name: "Keep what’s on screen" }).click();
    await saved(page);
    assert.equal(accounts.sites[0].name, "My name");

    accounts.changeElsewhere(0, { name: "Their name again" });
    await page.getByLabel("Site name").fill("My name again");
    await page.getByRole("button", { name: "Open the other version" }).click();
    await saved(page);
    assert.equal(await page.getByLabel("Site name").inputValue(), "Their name again");
    assert.equal(accounts.sites[0].name, "Their name again");
  }, { accounts });
}

{
  const accounts = new AccountServer();
  await test("one site is free: a second is refused, and opening new land never overwrites the first", async (page) => {
    await openSite(page, "Fern Rise");
    await designed(page);
    await page.getByRole("button", { name: "Save" }).click();
    await signIn(page);
    await saved(page);
    const first = accounts.sites[0].state;
    await page.goto(`${BASE}/design?new`);
    await openSite(page, "Beaconing Fields");
    await designed(page);
    await settled(page);
    await page.waitForTimeout(2000);
    assert.equal(accounts.sites[0].state, first);
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("dialog", { name: "You’ve already got a saved site" }).waitFor();
    await page.getByRole("link", { name: "Go to my sites" }).click();
    // Both are listed: the saved one, and the one only this browser has.
    await page.getByRole("link", { name: /Fern Rise/ }).waitFor();
    await page.getByRole("link", { name: /Beaconing Fields/ }).waitFor();
    // Looking at the saved one doesn't lose the unsaved one.
    await page.getByRole("link", { name: /Fern Rise/ }).click();
    await designed(page);
    await page.goto(`${BASE}/sites`);
    await page.getByRole("link", { name: /Beaconing Fields/ }).waitFor();
    // Going back and forth always opens the one that was pressed.
    await page.getByRole("link", { name: /Beaconing Fields/ }).click();
    await designed(page);
    await page.getByRole("link", { name: "My sites", exact: true }).first().click();
    await page.getByRole("link", { name: /Fern Rise/ }).click();
    await designed(page);
    assert.match(await page.getByLabel("Site name").inputValue(), /Fern Rise/);
    await page.getByRole("link", { name: "My sites", exact: true }).first().click();
    await page.getByRole("link", { name: /Beaconing Fields/ }).click();
    await designed(page);
    assert.match(await page.getByLabel("Site name").inputValue(), /Beaconing Fields/);
    assert.equal(accounts.sites[0].state, first);
    await page.getByRole("link", { name: "My sites", exact: true }).first().click();
    await page.getByRole("button", { name: /^Delete Fern Rise/ }).click();
    await page.getByRole("button", { name: "Delete it" }).click();
    await page.getByRole("link", { name: /Fern Rise/ }).waitFor({ state: "detached" });
    assert.equal(accounts.sites.length, 0);
    await page.getByRole("link", { name: /Beaconing Fields/ }).click();
    await designed(page);
    await page.getByRole("button", { name: "Save" }).click();
    await saved(page);
    assert.match(accounts.sites[0].name, /Beaconing Fields/);
  }, { accounts });
}

{
  const accounts = new AccountServer();
  await test("signing in: a wrong code, a used link, signing out and deleting the account", async (page) => {
    await page.goto(`${BASE}/sites#error=access_denied&error_code=otp_expired`);
    await page.getByText("That link has run out").waitFor();
    await page.getByLabel("Email").fill("sam@example.com");
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await page.getByLabel("Code").fill("000000");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("That code is wrong or has run out").waitFor();
    await page.getByLabel("Code").fill(CODE);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Signed in as").waitFor();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    await signIn(page);
    await page.getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    assert.equal(accounts.deleted, 1);
  }, { accounts });
}

{
  const accounts = new AccountServer();
  await test("someone else’s saved site can’t be opened, and says so", async (page) => {
    await page.goto(`${BASE}/design?site=00000000-0000-4000-8000-000000000009`);
    await page.getByRole("dialog", { name: "Sign in to open this site" }).waitFor();
    await signIn(page);
    await page.getByRole("dialog", { name: "That site isn’t in your account" }).waitFor();
  }, { accounts });
}

await browser.close();
console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
