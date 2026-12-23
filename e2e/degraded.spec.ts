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
    route.fulfill({ headers: CORS, json: { radar: { past: [{ time: 1_700_000_000 }] } } }),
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
