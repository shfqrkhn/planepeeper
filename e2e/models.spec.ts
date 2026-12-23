import { expect, test } from "@playwright/test";
import { SUB_PATH, type Craft, count, mockFeed, watchErrors } from "./feed";

// One aircraft for each model the app has, around the airport.
const KINDS: [string | null, string?][] = [
  ["A388"], ["B744"], ["B77W"], ["B738"], ["A320"], ["CRJ9"], ["AT76"],
  ["GLF5"], ["C172"], ["EC35"], ["F16"], [null, "B1"], [null, "B6"], [null],
];
const sky: Craft[] = KINDS.map(([type, category], i) => ({
  hex: `b${String(i).padStart(5, "0")}`,
  callsign: `MDL${i + 1}`,
  type,
  category,
  dlat: (Math.floor(i / 4) - 1.5) * 0.035,
  dlon: ((i % 4) - 1.5) * 0.045,
  altitude: 8000,
}));

test("models: every aircraft shape draws without an error", async ({ page }) => {
  const noErrors = watchErrors(page);
  const complaints: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /glb|gltf|model|scenegraph|deck|luma/i.test(m.text())) complaints.push(m.text());
  });
  await mockFeed(page, { sky });
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText(String(sky.length), { timeout: 20_000 });
  // The shapes load after the count appears.
  await page.waitForTimeout(5_000);
  await page.screenshot({ path: test.info().outputPath("models.png") });
  expect(complaints).toEqual([]);
  noErrors();
});
