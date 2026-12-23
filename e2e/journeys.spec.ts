// The main phone journeys, and what phones do to a page: turn, block storage, go away.
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, SKY, count, mockFeed, watchErrors } from "./feed";

async function open(page: Page) {
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
}

async function select(page: Page, callsign: string) {
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill(callsign);
  await page.getByRole("combobox").press("Enter");
  await expect(page.getByRole("dialog", { name: "Search" })).toBeHidden();
}

const airport = (icao: string, iata: string, municipality: string) => ({
  icao_code: icao,
  iata_code: iata,
  municipality,
  name: `${municipality} airport`,
  latitude: 37,
  longitude: -122,
});

/** adsbdb knows one route, whose town name holds markup. */
async function knowRoute(page: Page) {
  await page.route(/api\.adsbdb\.com\/v0\/callsign\//, (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        response: {
          flightroute: {
            callsign: "TST101",
            origin: airport("ZZZA", "QQA", "<img src=x onerror=alert(1)>"),
            destination: airport("ZZZB", "QQB", "Somewhere"),
          },
        },
      },
    }),
  );
}

test("journeys: search, select, route, first person and back", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  await knowRoute(page);
  await open(page);
  await select(page, "TST101");
  const route = page.getByRole("region", { name: "Route" });
  await expect(route).toContainText("QQB", { timeout: 20_000 });
  // Outside text stays text.
  await expect(route).toContainText("<img src=x");
  expect(await route.locator("img").count()).toBe(0);
  await page.getByRole("button", { name: "First person view" }).click();
  await page.getByRole("button", { name: "Exit first person view" }).click();
  await expect(count(page)).toHaveText("4");
  noErrors();
});

test("journeys: weather radar tiles come straight from RainViewer", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  const tiles: string[] = [];
  const headers = { "access-control-allow-origin": "*" };
  await page.route(/api\.rainviewer\.com/, (route) =>
    route.fulfill({ headers, json: { radar: { past: [{ time: 1_700_000_000, path: "/v2/radar/1700000000" }] } } }),
  );
  await page.route(/tilecache\.rainviewer\.com/, (route) => {
    tiles.push(route.request().url());
    return route.abort();
  });
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const radar = page.getByRole("switch", { name: /Weather radar/ });
  // On by default or not, turn it off and on again to see it ask.
  if (await radar.isChecked()) await radar.click();
  await radar.click();
  await expect.poll(() => tiles.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(tiles[0]).toContain("/v2/radar/1700000000/256/");
  noErrors();
});

test("journeys: the feed panel opens and closes", async ({ page }) => {
  await mockFeed(page);
  await open(page);
  await page.getByRole("button", { name: /Flight data feed/ }).click();
  const panel = page.getByRole("dialog", { name: "Flight data feed" });
  await expect(panel).toContainText("Source code");
  await panel.getByRole("button", { name: "Close feed panel" }).click();
  await expect(panel).toBeHidden();
});

test("journeys: turning the phone keeps the map filling the screen", async ({ page }) => {
  await mockFeed(page);
  await open(page);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: height, height: width });
  await expect
    .poll(() => page.locator(".maplibregl-canvas").boundingBox().then((b) => [b?.width, b?.height]))
    .toEqual([height, width]);
  await expect(count(page)).toHaveText("4");
});

test("journeys: with storage blocked everything still works", async ({ page }) => {
  const noErrors = watchErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await mockFeed(page, { sky: SKY });
  await open(page);
  await page.getByRole("button", { name: /Flight data feed/ }).click();
  await page.getByRole("checkbox", { name: "Hide private aircraft" }).check();
  await expect(page.getByRole("checkbox", { name: "Hide private aircraft" })).toBeChecked();
  // Turning it on clears the sky until the feed answers again.
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  await select(page, "TST202");
  await expect(page.getByText("N202TS").first()).toBeVisible();
  noErrors();
});
