// R17 and R10: search stays within the feeds' limits; a shared link opens or says why not.
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, backupReply, count, mainReply, mockFeed, watchErrors, type Craft, type Feeds } from "./feed";

async function open(page: Page, query = "") {
  await page.goto(SUB_PATH + query);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
}

async function type(page: Page, text: string) {
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill(text);
  await page.getByRole("combobox").press("Enter");
}

/** Requests made for a search, not for the area around the airport. */
const lookups = (feeds: Feeds) =>
  feeds.asked
    .map((a) => a.url.pathname + a.url.search)
    .filter((path) => !path.startsWith("/v1/positions?") && !path.startsWith("/v1/point/"));

const dialog = (page: Page) => page.getByRole("dialog", { name: "Search" });
const FAR: Craft = { hex: "b00001", callsign: "AXB2680", type: "B738", dlat: 3, dlon: 3 };

/** The backup knows one flight far from the airport, under its radio callsign. */
const knowsFar = (url: URL) =>
  url.pathname.startsWith("/v1/callsign/")
    ? { status: 200, body: backupReply(url.pathname.endsWith("/AXB2680") ? [FAR] : [], 40, -100) }
    : null;

test("search: a second spelling is found, in at most 3 requests with Enter", async ({ page }) => {
  const feeds = await mockFeed(page, { backup: knowsFar });
  await open(page);
  await type(page, "IX2680");
  await expect(dialog(page).getByRole("option", { name: /AXB2680/ })).toBeVisible({ timeout: 40_000 });
  await page.getByRole("combobox").press("Enter");
  await expect(dialog(page)).toBeHidden();
  expect(lookups(feeds).length).toBeLessThanOrEqual(3);
});

test("search: a miss costs at most 3 requests, also when Enter is pressed again", async ({ page }) => {
  const feeds = await mockFeed(page);
  await open(page);
  await type(page, "IX9999");
  await expect(dialog(page).getByRole("option", { name: /Search worldwide/ })).toBeVisible({ timeout: 40_000 });
  await page.getByRole("combobox").press("Enter");
  await expect(dialog(page).getByRole("alert")).toBeVisible({ timeout: 40_000 });
  expect(lookups(feeds).length).toBeLessThanOrEqual(3);
});

test("search: an aircraft on screen costs no request", async ({ page }) => {
  const feeds = await mockFeed(page);
  await open(page);
  await type(page, "TST101");
  await expect(dialog(page)).toBeHidden();
  expect(lookups(feeds)).toEqual([]);
});

test("search: an address and a tail number are asked of FreeFlightMap first", async ({ page }) => {
  const feeds = await mockFeed(page);
  await open(page);
  await type(page, "c00001");
  await expect.poll(() => lookups(feeds)[0], { timeout: 20_000 }).toBe("/v1/positions/c00001");
  const before = lookups(feeds).length;
  await page.getByRole("combobox").fill("N999ZZ");
  await page.getByRole("combobox").press("Enter");
  await expect.poll(() => lookups(feeds).slice(before), { timeout: 30_000 }).toContain("/v1/aircraft?registration=N999ZZ");
});

test("search: a shared link opens its aircraft when the area is empty", async ({ page }) => {
  const at = { lat: 38.5, lon: -121.5 };
  const craft = () => mainReply([{ hex: "b00002", callsign: "FAR002" }], at.lat, at.lon).aircraft[0];
  await mockFeed(page, {
    sky: [],
    // Nothing round the airport; the shared aircraft flies elsewhere.
    main: (url) => {
      if (url.pathname === "/v1/positions/b00002")
        return { status: 200, body: { updated: new Date().toISOString(), aircraft: craft(), credits: [] } };
      return Math.abs(Number(url.searchParams.get("lat")) - at.lat) < 1
        ? { status: 200, body: mainReply([{ hex: "b00002", callsign: "FAR002" }], at.lat, at.lon) }
        : null;
    },
  });
  await page.goto(SUB_PATH + "?fpv=b00002");
  await expect(page.getByText("FAR002").first()).toBeVisible({ timeout: 30_000 });
});

test("search: a shared link to an unknown aircraft says it was not found", async ({ page }) => {
  await mockFeed(page, { sky: [] });
  await page.goto(SUB_PATH + "?fpv=b00003");
  await expect(page.getByText(/shared aircraft was not found/i)).toBeVisible({ timeout: 30_000 });
});

test("search: a callsign holding HTML stays text", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page, { sky: [{ hex: "a00009", callsign: "<img src=x onerror=alert(1)>", type: "<b>x</b>" }] });
  let alerted = false;
  page.on("dialog", (d) => { alerted = true; void d.dismiss(); });
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("1", { timeout: 20_000 });
  await type(page, "a00009");
  await expect(dialog(page)).toBeHidden();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(alerted).toBe(false);
  noErrors();
});

test("search: changing tabs sends nothing until search is pressed again", async ({ page }) => {
  const feeds = await mockFeed(page);
  const places: string[] = [];
  await page.route(/nominatim/, (route) => {
    places.push(route.request().url());
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: [] });
  });
  await open(page);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("combobox").fill("ZZY987");
  await page.getByRole("combobox").press("Enter");
  await expect.poll(() => places.length).toBe(1);
  await page.getByRole("button", { name: "Flights" }).click();
  await page.waitForTimeout(2_000);
  expect(lookups(feeds)).toEqual([]);
  await page.getByRole("button", { name: "Locations" }).click();
  await page.waitForTimeout(2_000);
  expect(places.length).toBe(1);
});

test("search: tapping the tab already open keeps the search going", async ({ page }) => {
  await mockFeed(page, { backup: knowsFar });
  await open(page);
  await type(page, "IX2680");
  await page.getByRole("button", { name: "Flights" }).click();
  await expect(dialog(page).getByRole("option", { name: /AXB2680/ })).toBeVisible({ timeout: 40_000 });
});

test("search: a shared link to a landed aircraft says it is on the ground", async ({ page }) => {
  const craft = mainReply([{ hex: "b00004", callsign: "GND001", altitude: null, onGround: true }], 38.5, -121.5).aircraft[0];
  await mockFeed(page, {
    sky: [],
    main: (url) =>
      url.pathname === "/v1/positions/b00004"
        ? { status: 200, body: { updated: new Date().toISOString(), aircraft: craft, credits: [] } }
        : null,
  });
  await page.goto(SUB_PATH + "?fpv=b00004");
  await expect(page.getByText("That shared aircraft is on the ground")).toBeVisible({ timeout: 30_000 });
});

test("search: a place search that got no answer does not say there is no such place", async ({ page }) => {
  await mockFeed(page);
  await page.route(/nominatim\.openstreetmap\.org/, (route) => route.abort());
  await page.goto(SUB_PATH);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Locations" }).click();
  await page.getByRole("combobox").fill("Qqzzy");
  await page.getByRole("combobox").press("Enter");
  await expect(page.getByText("Search could not get an answer")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("No results found")).toHaveCount(0);
});

test("search: a live miss can show the usual route and a FlightAware link", async ({ page }) => {
  await mockFeed(page);
  await page.route(/api\.adsbdb\.com\/v0\/callsign\//, (route) => {
    const url = route.request().url();
    if (!url.endsWith("/ACA123") && !url.endsWith("/AC123")) {
      return route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        status: 404,
        json: { response: "unknown callsign" },
      });
    }
    return new Promise((resolve) => setTimeout(resolve, 2_500)).then(() =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: {
          response: {
            flightroute: {
              callsign: "ACA123",
              origin: {
                icao_code: "CYYZ",
                iata_code: "YYZ",
                municipality: "Toronto",
                name: "Toronto Pearson",
                latitude: 43.68,
                longitude: -79.63,
              },
              destination: {
                icao_code: "CYVR",
                iata_code: "YVR",
                municipality: "Vancouver",
                name: "Vancouver",
                latitude: 49.19,
                longitude: -123.18,
              },
            },
          },
        },
      }),
    );
  });
  await open(page);
  await type(page, "AC123");
  await expect(dialog(page).getByRole("option", { name: /Search worldwide/ })).toBeVisible({ timeout: 40_000 });
  await page.getByRole("combobox").press("Enter");
  await expect(dialog(page).getByRole("alert")).toContainText(/not in the air yet|out of coverage/, { timeout: 40_000 });
  await expect(dialog(page).getByRole("alert")).not.toContainText("YYZ");
  await expect(dialog(page).getByRole("alert")).toContainText("YYZ", { timeout: 40_000 });
  const status = dialog(page).getByRole("link", { name: "Status on FlightAware" });
  await expect(status).toHaveAttribute("href", "https://www.flightaware.com/live/flight/ACA123");
  await expect(status).toHaveAttribute("rel", "noreferrer");
  expect(page.url()).toContain("call=AC123");
});

test("search: a flight search that got no answer says so, not that there is no flight", async ({ page }) => {
  await mockFeed(page, { sky: [], main: () => ({ status: 500, body: {} }), backup: () => ({ status: 500, body: {} }) });
  await page.goto(SUB_PATH);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill("ZZY987");
  await page.getByRole("option", { name: /Search worldwide/ }).click();
  await expect(page.getByText("Search could not get an answer").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/No live flight match/)).toHaveCount(0);
});
