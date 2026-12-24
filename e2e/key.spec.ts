// A visitor's own feed key: kept in the browser, sent only to the feed.
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, count, mockFeed, watchErrors } from "./feed";

const KEY = "ffm_test-key-0123456789";

/** Every aircraft request, with the key it carried. */
function watchRequests(page: Page) {
  const seen: { url: string; key: string | undefined }[] = [];
  page.on("request", (request) => {
    if (request.method() === "OPTIONS") return;
    if (!/freeflightmap\.com\/v1\/positions|avioadsb\.org\/v1/.test(request.url())) return;
    seen.push({ url: request.url(), key: request.headers()["x-api-key"] });
  });
  return seen;
}

async function openPanel(page: Page) {
  await page.getByRole("button", { name: /^Flight data feed/ }).click();
  return page.getByRole("dialog", { name: "Flight data feed" });
}

async function save(page: Page, key: string) {
  const panel = await openPanel(page);
  // Typed, not pasted: the app's letter shortcuts must leave the field alone.
  await panel.getByLabel("Your FreeFlightMap key (optional)").pressSequentially(key);
  await panel.getByRole("button", { name: "Save key" }).click();
  return panel;
}

const radius = (url: string) => Number(/radiusNm=(\d+)/.exec(url)?.[1]);

test("key: saved, used for a wider view, kept over a reload, and removed", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  const seen = watchRequests(page);
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  expect(seen[0].key).toBeUndefined();

  const panel = await save(page, KEY);
  await expect(panel).toContainText("Using your key");
  await expect.poll(() => seen.at(-1)!.key, { timeout: 20_000 }).toBe(KEY);
  expect(radius(seen.at(-1)!.url)).toBeGreaterThan(25);
  expect(seen.some((s) => s.url.includes(KEY))).toBe(false);
  // Other pages of the site, and the hub's backup, read localStorage.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(KEY);

  const before = seen.length;
  await page.reload();
  await expect.poll(() => seen.length, { timeout: 20_000 }).toBeGreaterThan(before);
  // The first request after a reload already carries it.
  expect(seen[before].key).toBe(KEY);

  const again = await openPanel(page);
  await again.getByRole("button", { name: "Remove key" }).click();
  await expect(again.getByLabel("Your FreeFlightMap key (optional)")).toBeVisible();
  await expect.poll(() => seen.at(-1)!.key, { timeout: 40_000 }).toBeUndefined();
  expect(radius(seen.at(-1)!.url)).toBe(25);
  noErrors();
});

test("key: a refused key is said so, and the map carries on without it", async ({ page }) => {
  const feeds = await mockFeed(page);
  const seen = watchRequests(page);
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  feeds.main = () =>
    seen.at(-1)?.key ? { status: 401, body: { error: { code: "invalid_key" } } } : null;
  const panel = await save(page, KEY);
  await expect(panel).toContainText("did not accept your key", { timeout: 20_000 });
  await expect.poll(() => seen.at(-1)!.key, { timeout: 40_000 }).toBeUndefined();
  await expect(count(page)).toHaveText("4");
});

test("key: a value that is not a key is not saved", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  const panel = await save(page, "no spaces allowed");
  await expect(panel).toContainText("That does not look like a key");
});
