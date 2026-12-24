// The main phone journeys, and what phones do to a page: turn, block storage, go away.
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, SKY, count, mainReply, mockFeed, watchErrors } from "./feed";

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

test("journeys: ?city= opens the airport card, and ICAO is rewritten", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH + "?city=ksfo");
  await expect(page.getByRole("region", { name: "Airport details" })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.url()).toContain("city=sfo");
});

test("journeys: selecting a flight keeps the airport and writes hex", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH + "?city=sfo");
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  await select(page, "TST101");
  await expect.poll(() => page.url()).toContain("hex=a00001");
  expect(page.url()).toContain("city=sfo");
  await expect(page.getByText("TST101").first()).toBeVisible();
});

test("journeys: ?hex= reopens the aircraft card without first person", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH + "?city=sfo&hex=a00001");
  await expect(page.getByText("TST101").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Exit first person view" })).toHaveCount(0);
  expect(page.url()).toContain("hex=a00001");
});

test("journeys: phone Follow keeps a thin bar", async ({ page }) => {
  await mockFeed(page);
  await open(page);
  await select(page, "TST101");
  await page.getByRole("button", { name: "Follow aircraft" }).click();
  await expect(page.getByText(/Following TST101/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop following" })).toBeVisible();
});

test("journeys: a lost aircraft keeps its last card", async ({ page }) => {
  test.setTimeout(90_000);
  const feeds = await mockFeed(page);
  await open(page);
  await select(page, "TST101");
  await expect(page.getByText("TST101").first()).toBeVisible();
  feeds.sky = SKY.filter((craft) => craft.hex !== "a00001");
  await expect(page.getByText("No longer receiving this aircraft")).toBeVisible({ timeout: 50_000 });
  await expect(page.getByText("TST101").first()).toBeVisible();
});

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

test("journeys: a shared link the feed could not answer is asked again", async ({ page }) => {
  test.slow();
  let lookups = 0;
  const feeds = await mockFeed(page, {
    main: (url) => {
      if (!url.pathname.endsWith("/positions/a00009")) return null;
      if (++lookups === 1) return { status: 500, body: {} };
      const aircraft = {
        ...mainReply([{ hex: "a00009", callsign: "TST909", dlat: 0.01, dlon: 0.01 }], 37.6213, -122.379).aircraft[0],
      };
      feeds.sky = [...SKY, { hex: "a00009", callsign: "TST909", dlat: 0.01, dlon: 0.01 }];
      return { status: 200, body: { updated: new Date().toISOString(), aircraft, credits: [] } };
    },
  });
  await page.goto(SUB_PATH + "?fpv=a00009");
  await expect.poll(() => lookups, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(count(page)).toHaveText("4");
  await expect(page.getByText("That shared aircraft was not found")).toHaveCount(0);
  expect(page.url()).toContain("fpv=a00009");
  // The next update asks again, and first person view opens.
  await expect(page.getByRole("link", { name: /Flight data: FreeFlightMap/ })).toBeVisible({ timeout: 60_000 });
  expect(page.url()).toContain("fpv=a00009");
});

test("a second tap on the feed name closes its panel", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  const feed = page.getByRole("button", { name: /Flight data feed/ });
  const panel = page.getByRole("dialog", { name: "Flight data feed" });
  await feed.click();
  await expect(panel).toBeVisible();
  // The panel listens for outside presses from the next tick on.
  await page.waitForTimeout(300);
  await feed.click();
  await expect(panel).toHaveCount(0);
});

test("search does not say nothing was found before it has looked", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Locations" }).click();
  await page.getByRole("combobox").fill("Qqzzy");
  await expect(page.getByRole("button", { name: "Search places worldwide" })).toBeVisible();
  await expect(page.getByText("No results found")).toHaveCount(0);
  await expect(page.getByText("Not on screen")).toBeVisible();
});

test("an aircraft card gives no room to a photo this build cannot show", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill("TST202");
  await page.getByRole("combobox").press("Enter");
  await expect(page.getByText("N202TS").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/No photo/)).toHaveCount(0);
});

test("sideways, the side panel's close button covers no words of the aircraft", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await mockFeed(page, { sky: [{ hex: "a00007", callsign: "TST707", type: "B38M", registration: "N707TS" }] });
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("1", { timeout: 20_000 });
  await select(page, "TST707");
  const close = page.getByRole("button", { name: "Close aircraft details" });
  await expect(close).toBeVisible();
  await page.waitForTimeout(700);
  const words = await page
    .locator("header", { has: page.getByRole("heading", { level: 2 }) })
    .locator("h2")
    .evaluate((el) => el.parentElement!.parentElement!.getBoundingClientRect().right -
      parseFloat(getComputedStyle(el.parentElement!.parentElement!).paddingRight));
  expect(words).toBeLessThanOrEqual((await close.boundingBox())!.x + 1);
});

test("journeys: one tap finds me, without opening the map controls", async ({ page }) => {
  // The test server is not a secure origin, so the browser itself would refuse.
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok) =>
      ok({ coords: { latitude: 51.47, longitude: -0.45, accuracy: 10 } } as GeolocationPosition);
  });
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await page.getByRole("button", { name: "Fly to my location" }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "map's providers can tell" })).toBeVisible();
  await expect(page.getByText("London").first()).toBeVisible();
});

test("journeys: a link leads back to Ōmnevum", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await expect(page.getByRole("link", { name: "Ōmnevum" })).toHaveAttribute("href", "https://shfqrkhn.github.io/");
});

test("journeys: the airport card links to the weather there", async ({ page }) => {
  // One aircraft, well north of the dot: a tap on an aircraft over it is its own.
  await mockFeed(page, { sky: [{ ...SKY[0], dlat: 0.2 }] });
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("1", { timeout: 20_000 });
  // The city's airport dot is in the middle of the view.
  const card = page.getByRole("region", { name: "Airport details" });
  const { width, height } = page.viewportSize()!;
  // Pointing at the dot names it, which shows the map is ready for the tap.
  await expect(async () => {
    // The camera may still be on its way: leave the dot and come back.
    await page.mouse.move(2, height / 3);
    await page.mouse.move(width / 2, height / 2);
    await expect(page.locator(".maplibregl-popup")).toContainText("SFO", { timeout: 500 });
  }).toPass({ timeout: 30_000 });
  await page.mouse.click(width / 2, height / 2);
  await expect(card).toBeVisible({ timeout: 15_000 });
  // In the header, so it is there on every tab without looking for it.
  const link = card.getByRole("link", { name: "Forecast in DrizzleDiva" });
  for (const tab of ["Flights", "Weather", "Info"]) {
    await card.getByRole("tab", { name: tab }).click();
    await expect(link).toBeInViewport();
  }
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await expect(link).toHaveAttribute(
    "href",
    /^https:\/\/shfqrkhn\.github\.io\/apps\/drizzlediva-weather\/#at=[-\d.]+,[-\d.]+&name=San%20Francisco[^&]*&cc=US&iata=SFO$/,
  );
  await expect(link).toHaveAttribute("rel", "noreferrer");
});
