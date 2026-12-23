// R20: the airport card shows the latest weather report, asked for once.
import { expect, test } from "@playwright/test";
import { SUB_PATH, count, mockFeed, watchErrors } from "./feed";

const RAW = "METAR KSFO 231456Z 30015KT 10SM FEW008 13/09 A2992";

test("weather: the airport card shows the report, asked for once", async ({ page }) => {
  const noErrors = watchErrors(page);
  await mockFeed(page);
  let asked = 0;
  await page.route(/\/v1\/airports\/KSFO\/weather$/, (route) => {
    asked += 1;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { available: true, observation: { raw: RAW, category: "VFR", clouds: [] } },
    });
  });
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  const card = page.getByText(/San Francisco International/i).first();
  // The airport's dot sits in the middle of the map.
  await page.waitForTimeout(3000);
  await expect(async () => {
    const size = page.viewportSize()!;
    await page.mouse.click(size.width / 2, size.height / 2);
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  const tab = page.getByRole("tab", { name: "Weather" });
  await tab.click();
  await expect(page.getByText(RAW)).toBeVisible();
  expect(asked).toBe(1);
  noErrors();
});
