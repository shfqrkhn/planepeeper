// The page's content policy: known hosts only, and nothing of the app blocked.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { APP_FILE, SUB_PATH, count, mockFeed } from "./feed";

test("policy: a host that is not listed is refused", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  const refused = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener("securitypolicyviolation", (event) =>
          resolve(event.effectiveDirective),
        );
        fetch("https://example.com/").catch(() => {});
        setTimeout(() => resolve("nothing"), 3000);
      }),
  );
  expect(refused).toBe("connect-src");
});

test("policy: the page carries no dropped service", () => {
  const html = readFileSync(APP_FILE, "utf8");
  expect(html).toContain('http-equiv="Content-Security-Policy"');
  expect(html).not.toContain("liveatc.net/play");
  expect(html).not.toContain("api.github.com");
});
