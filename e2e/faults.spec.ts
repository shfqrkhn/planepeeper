import { expect, test, type Page } from "@playwright/test";
import { SKY, SUB_PATH, count, mockFeed, watchErrors } from "./feed";

const open = async (page: Page) => {
  await page.goto(SUB_PATH);
  await expect(page.getByRole("button", { name: "Search" })).toBeVisible();
};

test("faults: a feed that sends junk is said to be silent, never 0 aircraft", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page, { main: () => ({ status: 200, body: "<html>oops</html>" }) });
  await open(page);
  await expect(page.getByText("Feed not answering")).toBeVisible({ timeout: 20_000 });
  await expect(count(page)).toHaveText("–");
  noErrors();
});

test("faults: a busy feed says so and is asked again after 60 s", async ({ page }) => {
  await page.clock.install();
  const feeds = await mockFeed(page, { main: () => ({ status: 429, body: {} }) });
  await open(page);
  await page.clock.runFor(2_000);
  await expect(page.getByText(/Feed busy, trying again/)).toBeVisible();
  await expect(count(page)).toHaveText("–");
  expect(feeds.asked.length).toBe(1);
  await page.clock.fastForward(50_000);
  await page.waitForTimeout(100);
  expect(feeds.asked.length).toBe(1);
  await page.clock.fastForward(10_000);
  await expect.poll(() => feeds.asked.length).toBe(2);
});

test("faults: a spent search day says how many hours are left", async ({ page }) => {
  await mockFeed(page, {
    backup: () => ({
      status: 429,
      body: {},
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "39989" },
    }),
  });
  await open(page);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill("ZZZ999");
  await page.getByRole("combobox").press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Search" }).getByText(/flight-number searches are used up.*12 hours/),
  ).toBeVisible({ timeout: 30_000 });
});

test("faults: an empty place says so and offers another city", async ({ page }) => {
  const feeds = await mockFeed(page, { sky: [] });
  await open(page);
  await expect(page.getByText("No aircraft heard within 25 nm")).toBeVisible({ timeout: 20_000 });
  const before = feeds.asked.length;
  feeds.sky = SKY;
  await page.getByRole("button", { name: "Try another city" }).click();
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  expect(feeds.asked.length).toBeGreaterThan(before);
  await expect(page.getByText("No aircraft heard within 25 nm")).toHaveCount(0);
});
