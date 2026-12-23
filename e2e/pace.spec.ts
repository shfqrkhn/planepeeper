import { expect, test, type Page } from "@playwright/test";
import { SKY, SUB_PATH, count, mockFeed, watchErrors } from "./feed";

/** Moves the page's clock on, letting each answer arrive on the way. */
async function pass(page: Page, seconds: number) {
  for (let s = 0; s < seconds; s += 5) {
    await page.clock.fastForward(5_000);
    await page.waitForTimeout(60);
  }
}

async function open(page: Page) {
  await page.clock.install();
  await page.goto(SUB_PATH);
  // A slow engine may still be starting; nothing hears events before this.
  await expect(page.getByRole("button", { name: "Search" })).toBeVisible();
  await pass(page, 5);
}

/** Finds a flight by its number, as a reader would, and opens it. */
async function findFlight(page: Page, callsign: string) {
  // Dialogs open on page frames, so let the clock run from here on.
  await page.clock.resume();
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill(callsign);
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: new RegExp(callsign) }).first().click();
}

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

/** Puts the reader near another airport, which the app then shows. */
const flyTo = (page: Page, lng: number, lat: number) =>
  page.evaluate(
    (coordinates) =>
      window.dispatchEvent(new CustomEvent("aeris:geolocate", { detail: { coordinates } })),
    [lng, lat] as [number, number],
  );

test("one request on opening, about one each 30 s, none while hidden", async ({ page }) => {
  const feeds = await mockFeed(page);
  await open(page);
  await expect(count(page)).toHaveText("4");
  expect(feeds.asked.length).toBe(1);
  await pass(page, 295);
  expect(feeds.asked.length).toBeGreaterThanOrEqual(9);
  expect(feeds.asked.length).toBeLessThanOrEqual(11);
  expect(feeds.asked.every((a) => a.feed === "main")).toBe(true);

  await setHidden(page, true);
  const before = feeds.asked.length;
  await pass(page, 180);
  expect(feeds.asked.length).toBe(before);
  await setHidden(page, false);
  await pass(page, 5);
  expect(feeds.asked.length).toBe(before + 1);
});

// Real clock: the closing card and dialog need it.
test("private aircraft show by default and nowhere with the toggle on", async ({ page }) => {
  const noErrors = watchErrors(page);
  const feeds = await mockFeed(page, {
    sky: [...SKY, { hex: "a00008", callsign: "PRIV8", dbFlags: 8, dlat: 0.03 }],
  });
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill("PRIV8");
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: /PRIV8/ }).first().click();
  await expect(page.getByRole("dialog", { name: "Search" })).toHaveCount(0);
  await expect(page.getByText("PRIV8").first()).toBeVisible();

  // The open card covers the feed button on a phone, so press it directly.
  await page.getByRole("button", { name: /^Flight data feed/ }).dispatchEvent("click");
  const toggle = page.getByRole("checkbox", { name: "Hide private aircraft" });
  await expect(toggle).not.toBeChecked();
  await toggle.dispatchEvent("click");
  await expect(toggle).toBeChecked();
  await expect(page.getByText("PRIV8")).toHaveCount(0);
  expect(feeds.asked.some((a) => a.url.hostname.includes("flyitaly"))).toBe(false);
  noErrors();
});

test("a new airport never shows the old one's aircraft, even if the feed fails", async ({ page }) => {
  let failing = false;
  await mockFeed(page, {
    main: () => (failing ? { status: 500, body: {} } : null),
    backup: () => (failing ? { status: 500, body: {} } : null),
  });
  await open(page);
  await expect(count(page)).toHaveText("4");
  failing = true;
  await flyTo(page, -0.4614, 51.47);
  await pass(page, 5);
  await expect(count(page)).toHaveText("0");
});

test("a searched aircraft stays the centre of what is asked", async ({ page }) => {
  const feeds = await mockFeed(page, {
    sky: [{ hex: "a00009", callsign: "GOER1", registration: "N9GO", type: "B738" }],
  });
  await open(page);
  await findFlight(page, "GOER1");
  feeds.sky[0].dlon = 0.2;
  const asked = () => feeds.asked.filter((a) => a.url.pathname === "/v1/positions");
  await pass(page, 40);
  const moved = Number(asked().at(-1)!.url.searchParams.get("lon"));
  await pass(page, 40);
  expect(Number(asked().at(-1)!.url.searchParams.get("lon"))).toBeGreaterThan(moved);
});
