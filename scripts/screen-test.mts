// Drives the built app in a real browser the way a person would: finds the
// things type checks can't, like a screen that crashes when it opens.
//
//   npm run build && npm run test:screens
//
// Outside services are stood in for, so it runs anywhere with Chrome.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, type Page } from "playwright-core";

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

async function test(name: string, run: (page: Page) => Promise<void>, { phone = false, council = "Pembrokeshire", webgl = true } = {}) {
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 900 },
    hasTouch: phone,
    isMobile: phone,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await context.route("**/api.os.uk/**", (r) => r.abort());
  await context.route("**/api.postcodes.io/**", (r) => {
    const row = { postcode: "SA62 3AA", eastings: 193540, northings: 210950, admin_district: council, country: "Wales", parish: "Johnston" };
    const result = r.request().url().includes("/places") ? [{ name_1: "Johnston", local_type: "Village", county_unitary: council, eastings: 193540, northings: 210950 }] : r.request().url().includes("lon=") ? [row] : row;
    return r.fulfill({ json: { result }, headers: { "access-control-allow-origin": "*" } });
  });
  await context.route("**/api/site-layers**", (r) =>
    r.fulfill({ json: { status: "ok", siteAreaM2: 9000, elevation: { minM: 40, maxM: 44 }, slope: { steeperThan1in15Pct: 2, steeperThan1in10Pct: 0 }, flood: { anyPct: 0, zones: [] }, sources: { lidar: { name: "LiDAR", date: "2022" }, flood: { name: "Flood map", date: "2026" } } } })
  );
  if (!webgl) {
    await context.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
  }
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
    console.log(`FAIL  ${name}\n      ${(e as Error).message.split("\n").slice(0, 6).join("\n      ")}${crashes.length ? `\n      crashed: ${crashes.join("; ")}` : ""}`);
    await page.screenshot({ path: `/tmp/screen-test-${failed}.png` }).catch(() => {});
  } finally {
    await context.close();
  }
}

const homes = async (page: Page) => Number(await page.locator("dl dd").first().innerText());
const designed = (page: Page) => page.getByText("homes fit").waitFor({ timeout: DESIGNED });
const settled = async (page: Page) => {
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.querySelector("dl dd.working"), null, { timeout: DESIGNED });
};

/** Search for the place, then click a 110 x 90 m rectangle round the middle of the map. */
async function drawSite(page: Page) {
  await page.getByRole("searchbox").fill("Johnston");
  await page.getByRole("search").getByRole("button", { name: /Johnston/ }).click();
  await page.waitForTimeout(900); // the map glides there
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

await test("search, draw a site, close it on the first point, get a design", async (page) => {
  const { corner } = await drawSite(page);
  await page.getByText(/ha\. Click the first point/).waitFor();
  await page.mouse.click(...corner(0));
  await designed(page);
  assert.ok((await homes(page)) > 5);
  await page.getByPlaceholder("Land at Johnston").waitFor();
});

await test("while drawing: Backspace takes back a point, Enter finishes, Escape starts over", async (page) => {
  await drawSite(page);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.getByText("Keep clicking round the edge").waitFor();
  await page.keyboard.press("Escape");
  await page.getByText("Find your land, then click round its edge").waitFor();
  const box = (await page.locator("main").boundingBox())!;
  for (const [x, y] of [[400, 300], [560, 300], [560, 440]]) await page.mouse.click(box.x + x, box.y + y);
  await page.keyboard.press("Enter");
  await page.getByRole("tab", { name: "Design", selected: true }).waitFor();
});

await test("money changes reprice the same layout, and can be put back", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).click();
  await designed(page);
  await settled(page);
  const before = await homes(page);
  await page.getByRole("tab", { name: "Costs" }).click();
  const land = page.locator("dl dd").nth(1);
  const was = await land.innerText();
  await page.getByLabel("Homes sell for").fill("3500");
  await page.keyboard.press("Enter");
  assert.notEqual(await land.innerText(), was);
  assert.equal(await homes(page), before);
  await page.getByRole("button", { name: "Back to £2,600" }).click();
  assert.equal(await land.innerText(), was);
});

await test("undo and redo", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).click();
  await designed(page);
  await page.getByRole("switch", { name: /Garages/ }).click();
  assert.equal(await page.getByRole("switch", { name: /Garages/ }).getAttribute("aria-checked"), "true");
  await page.getByRole("button", { name: "Undo" }).click();
  assert.equal(await page.getByRole("switch", { name: /Garages/ }).getAttribute("aria-checked"), "false");
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await page.getByRole("switch", { name: /Garages/ }).getAttribute("aria-checked"), "true");
});

await test("land marked as off limits is kept, listed and can be removed", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).click();
  await designed(page);
  await page.getByRole("tab", { name: "Site" }).click();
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

await test("a shared link opens the same homes for someone else", async (page) => {
  await page.getByRole("button", { name: /Beaconing Fields/ }).click();
  await designed(page);
  await settled(page);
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

await test("outside Pembrokeshire there is no land value until there is a price", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).click();
  await designed(page);
  await page.getByText("Needs a price").waitFor();
  await page.getByRole("tab", { name: "Costs" }).click();
  await page.getByText("What do new homes sell for in Leeds?").waitFor();
  await page.getByLabel("Homes sell for").fill("3400");
  await page.keyboard.press("Enter");
  await page.getByText("What the land could be worth").waitFor();
  assert.equal(await page.getByText("viability test").count(), 0);
}, { council: "Leeds" });

await test("the report opens with every page, and 3D opens", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).click();
  await designed(page);
  await page.getByRole("tab", { name: "Report" }).click();
  await page.getByRole("button", { name: "Open the report" }).last().click();
  for (const heading of ["The homes", "The land", "Rules checked", "The money", "Where the figures come from"]) await page.getByRole("heading", { name: heading }).waitFor();
  const pages = await page.pdf({ preferCSSPageSize: true }).then((b) => b.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length);
  assert.equal(pages, 5);
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "3D" }).click();
  await page.locator("main canvas").waitFor();
});

await test("a browser that can't draw 3D says so and carries on", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).click();
  await designed(page);
  await page.getByRole("radio", { name: "3D" }).click();
  await page.getByText("This browser can’t draw 3D").waitFor();
  await page.getByRole("radio", { name: "Plan" }).click();
  await page.locator(".ol-viewport").waitFor();
}, { webgl: false });

await test("phone: open a site, pull the panel up by its tabs, tap the map to put it away", async (page) => {
  await page.getByRole("button", { name: /Fern Rise/ }).tap();
  await page.getByText("Every rule we check is met").waitFor({ timeout: DESIGNED });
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
}, { phone: true });

await browser.close();
console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
