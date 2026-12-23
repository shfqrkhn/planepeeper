// A slow phone connection: 1.6 Mbit/s down and 150 ms delay, served for real
// because intercepted requests are not slowed.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { APP_FILE, count, mockFeed } from "./feed";

test("speed: text at once, controls soon after", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium-390", "one measurement is enough");
  const body = gzipSync(readFileSync(APP_FILE));
  const server = createServer((_request, response) => {
    setTimeout(() => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-encoding": "gzip" });
      let sent = 0;
      const step = () => {
        if (sent >= body.length) return response.end();
        response.write(body.subarray(sent, (sent += 10_000)));
        setTimeout(step, 50); // 10 kB every 50 ms is 1.6 Mbit/s
      };
      step();
    }, 150);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    await mockFeed(page);
    // Registered last, so it wins: the page itself comes from the slow server.
    await page.route(/^http:\/\/127\.0\.0\.1/, (route) => route.continue());
    const start = Date.now();
    void page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, { waitUntil: "commit" });
    await expect(page.getByText("Loading live flights…")).toBeVisible({ timeout: 30_000 });
    const text = Date.now() - start;
    await expect(count(page)).toBeVisible({ timeout: 30_000 });
    const controls = Date.now() - start;
    console.log(`first text ${text} ms, controls ${controls} ms`);
    expect(text).toBeLessThan(2000);
    await expect(page.getByText("Loading live flights…")).toBeHidden();
    expect(controls).toBeLessThan(13_000);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
