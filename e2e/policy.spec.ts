// The page's content policy: known hosts only, and nothing of the app blocked.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { APP_FILE, SUB_PATH, count, mockFeed } from "./feed";

/** Makes the page try something, and names the rule that refused it. */
async function refusedBy(page: Page, attempt: string) {
  return page.evaluate(
    (attempt) =>
      new Promise<string>((resolve) => {
        document.addEventListener("securitypolicyviolation", (event) =>
          resolve(event.effectiveDirective),
        );
        const tries: Record<string, () => unknown> = {
          host: () => fetch("https://example.com/"),
          bucket: () => fetch("https://s3.amazonaws.com/another-bucket/a.png"),
          repository: () => fetch("https://raw.githubusercontent.com/someone/else/main/a.csv"),
          image: () => (new Image().src = "https://example.com/a.png"),
          script: () => document.head.append(Object.assign(document.createElement("script"), { textContent: "1" })),
          style: () => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "https://example.com/a.css" })),
          font: () => new FontFace("x", "url(https://example.com/a.woff2)").load(),
          // A data: worker, since another site's worker is refused before the policy is asked.
          worker: () => new Worker("data:text/javascript,1"),
          base: () => document.head.append(Object.assign(document.createElement("base"), { href: "https://example.com/" })),
          form: () => {
            const form = Object.assign(document.createElement("form"), { action: "https://example.com/" });
            document.body.append(form);
            form.requestSubmit();
          },
          frame: () => document.body.append(Object.assign(document.createElement("iframe"), { src: "https://example.com/" })),
        };
        try {
          Promise.resolve(tries[attempt]()).catch(() => {});
        } catch {}
        setTimeout(() => resolve("nothing"), 3000);
      }),
    attempt,
  );
}

for (const [attempt, rule] of [
  ["host", "connect-src"],
  ["bucket", "connect-src"],
  ["repository", "connect-src"],
  ["image", "img-src"],
  ["script", "script-src-elem"],
  ["style", "style-src-elem"],
  ["font", "font-src"],
  ["worker", "worker-src"],
  ["base", "base-uri"],
  ["form", "form-action"],
  ["frame", "frame-src"],
]) {
  test(`policy: ${attempt} from outside the list is refused`, async ({ page }) => {
    await mockFeed(page);
    await page.goto(SUB_PATH);
    await expect(count(page)).toHaveText("4", { timeout: 20_000 });
    expect(await refusedBy(page, attempt)).toBe(rule);
  });
}

test("policy: the page carries no dropped service", () => {
  const html = readFileSync(APP_FILE, "utf8");
  expect(html).toContain('http-equiv="Content-Security-Policy"');
  expect(html).not.toContain("liveatc.net/play");
  expect(html).not.toContain("api.github.com");
});
