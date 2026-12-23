import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { APP_FILE, SKY, SUB_PATH, count, mockFeed, watchErrors } from "./feed";

const airborne = SKY.filter((c) => !c.onGround).length;

for (const [name, address] of [
  ["from disk", pathToFileURL(APP_FILE).href],
  ["from a sub-path", SUB_PATH],
]) {
  test(`smoke: every airborne aircraft is counted, ${name}`, async ({ page }) => {
    const noErrors = watchErrors(page);
    const siblings: string[] = [];
    page.on("request", (r) => {
      if (r.url() !== address && /^(file:|http:\/\/app\.test)/.test(r.url())) siblings.push(r.url());
    });
    await mockFeed(page);
    await page.goto(address);
    await expect(count(page)).toHaveText(String(airborne), { timeout: 20_000 });
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    expect(siblings).toEqual([]);
    noErrors();
  });
}
