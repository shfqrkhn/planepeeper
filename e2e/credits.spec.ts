import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, count, mockFeed, watchErrors } from "./feed";
import { shippedPackages } from "../tools/single/shipped.mjs";

test.use({ viewport: { width: 360, height: 640 } });

async function open(page: Page, query = "") {
  await mockFeed(page);
  await page.goto(SUB_PATH + query);
}

const mapCredit = (page: Page) => page.getByTestId("map-credit");

test("credits: the page says what it is and whose work it shows", async ({ page }) => {
  const noErrors = watchErrors(page);
  await open(page);
  await expect(count(page)).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveTitle("PlanePeeper");
  await expect(page.getByRole("heading", { name: "PlanePeeper" })).toBeVisible();
  await expect(page.getByText(/unofficial build of Aeris/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Flight data feed: FreeFlightMap/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "data: FreeFlightMap" })).toHaveAttribute("href", "https://freeflightmap.com");
  await expect(mapCredit(page)).toContainText("Dark map");
  await expect(mapCredit(page)).toContainText("OpenStreetMap");
  await expect(mapCredit(page)).toContainText("OpenFreeMap");
  await expect(mapCredit(page)).not.toContainText("CARTO");
  await expect(mapCredit(page)).not.toContainText(/OpenSky|adsb\.fi/);
  // It folds away by itself.
  await expect(mapCredit(page)).toBeHidden({ timeout: 9_000 });
  await expect(page.getByRole("button", { name: "Show map attribution" })).toBeVisible();

  await page.getByRole("button", { name: /Flight data feed/ }).click();
  const feed = page.getByRole("dialog", { name: "Flight data feed" });
  await expect(feed).toContainText("Test Network One");
  await expect(feed).toContainText("Test Network Two");
  noErrors();
});

test("credits: first person view keeps both credits", async ({ page }) => {
  await open(page, "?fpv=a00001");
  await expect(page.getByRole("link", { name: /Flight data: FreeFlightMap/ })).toBeVisible({ timeout: 25_000 });
  await expect(mapCredit(page)).toContainText("OpenStreetMap");
});

test("credits: About names the feeds used, the source and every licence", async ({ page }) => {
  await open(page);
  await expect(count(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Map Style" }).click();
  await expect(page.getByRole("button", { name: "Dark map style" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Satellite|Topo) map style/ })).toHaveCount(0);
  await page.getByRole("button", { name: "About", exact: true }).click();

  const about = page.getByRole("dialog");
  await expect(about).toContainText("FreeFlightMap");
  await expect(about).toContainText("AvioADSB");
  await expect(about.getByRole("link", { name: "CC BY-NC 4.0" })).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by-nc/4.0/",
  );
  await expect(about).toContainText("7 days");
  await expect(about).toContainText("Changed from Aeris since December 2026");
  await expect(about.getByRole("link", { name: "Aeris", exact: true })).toHaveAttribute(
    "href",
    "https://github.com/kewonit/aeris",
  );
  await expect(about).toContainText("callsign");
  await expect(about.getByRole("link", { name: "adsbdb" })).toHaveAttribute("href", "https://www.adsbdb.com");
  await expect(about.getByRole("link", { name: "Virtual Radar Server standing data" })).toHaveAttribute(
    "href",
    "https://github.com/vradarserver/standing-data",
  );
  await expect(about).not.toContainText(/adsb\.lol|adsb\.fi|airplanes\.live|OpenSky/);
  await expect(about.getByRole("link", { name: "Source code" })).toHaveAttribute("href", /github\.com/);
  await expect(about.getByRole("link", { name: "Report a problem" })).toHaveAttribute("href", /\/issues$/);

  await about.getByText("Licences", { exact: true }).click();
  const text = (await about.textContent()) ?? "";
  const packages = await shippedPackages(process.cwd());
  // Code the bundler cannot see: packed inside MapLibre's build, or turned into CSS.
  expect(packages.map((p) => p.name)).toEqual(
    expect.arrayContaining(["earcut", "kdbush", "pbf", "potpack", "quickselect", "tinyqueue", "@mapbox/point-geometry", "tailwindcss"]),
  );
  expect(packages.filter((p) => !text.includes(`${p.name} ${p.version}`)).map((p) => p.name)).toEqual([]);
  for (const notice of [
    "GNU AFFERO GENERAL PUBLIC LICENSE",
    "Version 2, June 1991",
    "amvlab/aircraft-models",
    "wiedehopf/tar1090",
    "Instrument Sans",
    "Fragment Mono",
    "OurAirports",
  ]) {
    expect(text).toContain(notice);
  }
});

test("credits: nothing on screen names a feature this build lacks", async ({ page }) => {
  await open(page);
  await expect(count(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: "Changelog", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Shortcuts", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("North up");
  await expect(page.getByRole("dialog")).not.toContainText("ATC");
  await page.getByRole("button", { name: "About", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("A place search goes to OpenStreetMap");
});

test("credits: every packed package shows its licence text", async ({ page }) => {
  await open(page);
  const empty = await page.evaluate(() =>
    (JSON.parse(document.getElementById("licences")!.textContent!).packages as { name: string; text: string }[])
      .filter((p) => !p.text.trim())
      .map((p) => p.name),
  );
  expect(empty).toEqual([]);
});

test("credits: a credit opened by hand stays open past the first fold", async ({ page }) => {
  await open(page);
  // Sent straight to the button: a slow engine can fold it before a tap settles.
  await page.getByRole("button", { name: "Collapse attribution" }).dispatchEvent("click");
  await page.getByRole("button", { name: "Show map attribution" }).click();
  await expect(mapCredit(page)).toBeVisible();
  await page.waitForTimeout(6_000);
  await expect(mapCredit(page)).toBeVisible();
});

test("credits: a folding credit does not drop onto what is under it", async ({ page }) => {
  await mockFeed(page);
  await page.goto(SUB_PATH);
  const credit = page.getByTestId("map-credit");
  await expect(credit).toBeVisible();
  // Opened by hand once the first-load fold is over, so nothing takes it away
  // before it is measured, and no tap lands as it folds.
  await expect(credit).toBeHidden({ timeout: 15_000 });
  await page.getByRole("button", { name: "Show map attribution" }).click();
  await expect(credit).toBeVisible();
  // Let the opening animation settle, then follow the credit while it closes.
  await page.waitForTimeout(1_000);
  const drop = await credit.evaluate(
    (el) =>
      new Promise<number>((resolve) => {
        const start = el.getBoundingClientRect().top;
        let lowest = start;
        const follow = () => {
          if (!el.isConnected) return resolve(lowest - start);
          lowest = Math.max(lowest, el.getBoundingClientRect().top);
          requestAnimationFrame(follow);
        };
        el.querySelector("button")!.click();
        requestAnimationFrame(follow);
      }),
  );
  expect(drop).toBeLessThan(20);
});

test("credits: the map controls stay put when the credit folds", async ({ page }) => {
  await open(page);
  await expect(mapCredit(page)).toBeVisible();
  const controls = page.getByRole("button", { name: "Map controls" });
  // Let the opening animations settle before measuring.
  await page.waitForTimeout(1_500);
  const before = (await controls.boundingBox())!;
  await expect(mapCredit(page)).toBeHidden({ timeout: 10_000 });
  await page.waitForTimeout(500);
  expect((await controls.boundingBox())!.y).toBeCloseTo(before.y, 0);
});

// An animation that never ends, as on a stalled phone, must not keep the credit open.
test("credits: folding does not wait for an animation to finish", async ({ page }) => {
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) =>
      (window as unknown as { held?: boolean }).held ? 0 : frame(run);
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if ((window as unknown as { held?: boolean }).held) animation.pause();
      return animation;
    };
  });
  await open(page);
  await expect(mapCredit(page)).toBeVisible();
  await page.evaluate(() => ((window as unknown as { held: boolean }).held = true));
  await page.getByRole("button", { name: "Collapse attribution" }).dispatchEvent("click");
  await expect(page.getByRole("button", { name: "Show map attribution" })).toBeAttached();
  await expect(mapCredit(page)).toHaveCount(0);
});
