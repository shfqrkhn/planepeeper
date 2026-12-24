// Outside services that stop: flights still show and the loss is named.
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, count, mockFeed, watchErrors } from "./feed";

const CORS = { "access-control-allow-origin": "*" };

async function open(page: Page) {
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
}

test("degraded: without CARTO the backup map shows, named and credited", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  let asked = 0;
  await page.route(/cartocdn\.com/, (route) => route.abort());
  await page.route(/tiles\.openfreemap\.org\/styles\/dark/, (route) => {
    asked += 1;
    return route.fulfill({
      headers: CORS,
      json: {
        version: 8,
        sources: {
          ground: { type: "raster", tiles: ["https://tiles.openfreemap.org/t/{z}/{x}/{y}.png"] },
        },
        layers: [{ id: "ground", type: "raster", source: "ground" }],
      },
    });
  });
  // The backup has to be drawn, not only fetched.
  let tiles = 0;
  await page.route(/tiles\.openfreemap\.org\/t\//, (route) => {
    tiles += 1;
    return route.abort();
  });
  await open(page);
  await expect(page.getByText("Main map not available. Showing a backup map.")).toBeVisible();
  const credit = page.getByTestId("map-credit");
  if (!(await credit.isVisible())) {
    await page.getByRole("button", { name: "Show map attribution" }).click();
  }
  await expect(credit).toContainText("OpenFreeMap");
  await expect(credit).not.toContainText("CARTO");
  await expect.poll(() => tiles).toBeGreaterThan(0);
  expect(asked).toBe(1);
  noErrors();
});

test("degraded: a failed weather radar is named and the flights stay", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  await page.route(/api\.rainviewer\.com/, (route) => route.abort());
  await open(page);
  const notice = page.getByText("Weather radar not available");
  await expect(notice).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  const radar = page.getByRole("switch", { name: /Weather radar/ });
  if (await radar.isChecked()) await radar.click();
  await radar.click();
  await expect(notice).toBeVisible();
  await radar.click();
  await expect(notice).toHaveCount(0);
  await expect(count(page)).toHaveText("4");
  noErrors();
});

test("degraded: radar pictures that fail are named too", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  await page.route(/api\.rainviewer\.com/, (route) =>
    route.fulfill({ headers: CORS, json: { radar: { past: [{ time: 1_700_000_000, path: "/v2/radar/0123456789ab" }] } } }),
  );
  await page.route(/tilecache\.rainviewer\.com/, (route) => route.abort());
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const radar = page.getByRole("switch", { name: /Weather radar/ });
  if (await radar.isChecked()) await radar.click();
  await radar.click();
  await expect(page.getByText("Weather radar not available")).toBeVisible();
  noErrors();
});

test("degraded: opened with no map service, the map comes back with the network", async ({ page }) => {
  await mockFeed(page);
  const gone = /cartocdn\.com|openfreemap\.org/;
  const abort = (route: { abort(): Promise<void> }) => route.abort();
  await page.route(gone, abort);
  await open(page);
  await expect(page.getByText("Main map not available. Showing a backup map.")).toBeVisible();
  // The aircraft layer is a second canvas, made only once a map has loaded.
  await expect(page.locator("canvas")).toHaveCount(1);
  await page.unroute(gone, abort);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("canvas")).toHaveCount(2);
  await expect(page.getByText("Main map not available. Showing a backup map.")).toHaveCount(0);
});

test("degraded: the weather radar is credited with a link while it shows", async ({ page }) => {
  await mockFeed(page);
  await page.route(/api\.rainviewer\.com/, (route) =>
    route.fulfill({ headers: CORS, json: { radar: { past: [{ time: 1_700_000_000, path: "/v2/radar/0123456789ab" }] } } }),
  );
  await open(page);
  const radar = page.getByRole("switch", { name: /Weather radar/ });
  const link = page.locator('a[href="https://www.rainviewer.com/"]');
  // Phones fold the credit a few seconds after load, so each look waits for that and opens it.
  const credit = async (flip: boolean) => {
    await page.getByRole("button", { name: "Settings" }).click();
    if (flip || (await radar.isChecked())) await radar.click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const folded = page.getByRole("button", { name: "Show map attribution" });
    await expect(folded).toBeVisible({ timeout: 10_000 });
    await folded.click();
    await expect(page.getByTestId("map-credit")).toBeVisible();
  };
  await credit(false);
  await expect(link).toHaveCount(0);
  await credit(true);
  await expect(link).toHaveCount(1);
  await expect(link).toContainText("RainViewer");
});

test("degraded: a refused location says so", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({ code: 1, message: "denied" } as GeolocationPositionError);
  });
  await mockFeed(page);
  await open(page);
  await page.getByRole("button", { name: "Map controls" }).click();
  await page.getByRole("button", { name: "Fly to my location" }).click();
  const message = page.locator("[data-sonner-toast]").filter({ hasText: "Your location is not available" });
  await expect(message).toBeVisible();
  // Bare words over the map cannot be read.
  await expect(message).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});
