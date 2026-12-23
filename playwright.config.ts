import { defineConfig, devices } from "@playwright/test";

const phone = (engine: "Pixel 7" | "iPhone 14", width: number, height: number) => ({
  ...devices[engine],
  viewport: { width, height },
  deviceScaleFactor: 2,
});

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 2,
  reporter: "line",
  projects: [
    { name: "chromium-390", use: phone("Pixel 7", 390, 844) },
    { name: "chromium-360", use: phone("Pixel 7", 360, 640) },
    { name: "webkit-390", use: phone("iPhone 14", 390, 844) },
    { name: "webkit-360", use: phone("iPhone 14", 360, 640) },
  ],
});
