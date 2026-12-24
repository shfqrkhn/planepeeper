// Phone layout and access: the map stays in view, every control can be hit, and
// each panel passes axe. Sizes are set here, so one profile per engine is enough.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, SKY, count, mockFeed, watchErrors } from "./feed";

test.beforeEach(({}, info) => {
  test.skip(!info.project.name.endsWith("-360"), "sizes are set by the test");
});

const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
];

async function open(page: Page) {
  await mockFeed(page, { sky: SKY });
  await page.route(/wikipedia\.org|wikimedia\.org/, (route) =>
    route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, json: {} }),
  );
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
}

// The credit is also closed before it first opens, so wait for it to open first.
const foldedCredit = async (page: Page) => {
  await page.waitForFunction(() => performance.now() > 6_000);
  await expect(page.getByRole("button", { name: "Show map attribution" })).toBeVisible({ timeout: 15_000 });
};

const fold = (page: Page) => page.getByRole("button", { name: "Map controls" });

/** Share of the screen where a tap does not reach the map. */
const covered = (page: Page) =>
  page.evaluate(() => {
    let taken = 0;
    let all = 0;
    for (let x = 2; x < innerWidth; x += 4)
      for (let y = 2; y < innerHeight; y += 4) {
        all++;
        const hit = document.elementFromPoint(x, y);
        if (hit && !hit.closest(".aeris-map-surface")) taken++;
      }
    return taken / all;
  });

/** Controls that are too small, off screen, or under something else. */
const bad = (page: Page, root = "body") =>
  page.evaluate((root) => {
    const found: string[] = [];
    const all = document.querySelector(root)!.querySelectorAll("button, a[href], input, [role=switch]");
    for (const el of all) {
      // Links inside a line of credits are text, not controls.
      if (el.closest("[data-testid=map-credit], .aeris-map-surface, [inert]")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
      const name = el.getAttribute("aria-label") || el.textContent!.trim().slice(0, 30);
      if (r.width < 39.5 || r.height < 39.5)
        found.push(`${name}: ${Math.round(r.width)}x${Math.round(r.height)}`);
      else if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
        found.push(`${name}: off screen`);
      else {
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!hit || !(el.contains(hit) || hit.contains(el))) found.push(`${name}: covered`);
      }
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push("page scrolls sideways");
    return found;
  }, root);

/** Controls in an open panel that a thumb would miss. A slider counts by its track. */
const tiny = (page: Page, root = "[role=dialog]") =>
  page.evaluate((root) =>
    [...document.querySelectorAll(`${root} :is(button, a[href], input, [role=switch], [role=slider])`)]
      .map((el) => {
        if (el.closest("[data-testid=map-credit], .aeris-map-surface, [inert]")) return null;
        const box = el.getAttribute("role") === "slider" ? el.closest("[dir]")! : el;
        const r = box.getBoundingClientRect();
        const name = el.getAttribute("aria-label") || el.textContent!.trim().slice(0, 30);
        const thin = r.width && r.height && (r.width < 39.5 || r.height < 39.5);
        return thin && el.tagName !== "INPUT" ? `${name}: ${Math.round(r.width)}x${Math.round(r.height)}` : null;
      })
      .filter(Boolean),
  root);

async function axe(page: Page, where: string) {
  // Let entrances finish, or half-faded text fails the contrast rule.
  await page.waitForTimeout(700);
  const { violations } = await new AxeBuilder({ page } as never).analyze();
  const grave = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    grave.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(" ")}`),
    where,
  ).toEqual([]);
}

test("a11y: the map comes first at 360x640", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await open(page);
  await foldedCredit(page);
  // 22%: room for the find-me button and the way back to Ōmnevum; fonts differ by machine.
  expect(await covered(page)).toBeLessThanOrEqual(0.22);
});

test("a11y: every control can be hit, upright and sideways", async ({ page }) => {
  const noErrors = watchErrors(page);
  await open(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(500);
    // Wide screens keep the credit open.
    if (size.width < 640) await foldedCredit(page);
    await expect.poll(() => bad(page), { message: `${size.width}x${size.height}` }).toEqual([]);
    await fold(page).click();
    await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Altitude color scale/ })).toBeVisible();
    await expect.poll(() => bad(page), { message: `${size.width}x${size.height} open` }).toEqual([]);
    // Phones show no tooltips, so what location sharing tells is written out.
    await expect(page.getByText(/map's providers can tell/)).toBeVisible();
    await fold(page).click();
    await expect(page.getByRole("button", { name: "Zoom in" })).toBeHidden();
  }
  noErrors();
});

test("a11y: the map credit does not cover the status bar", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await open(page);
  await expect(page.getByTestId("map-credit")).toBeVisible();
  await expect
    .poll(() => bad(page))
    .toEqual([]);
});

test("a11y: axe finds nothing serious on any panel", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await open(page);
  await axe(page, "at rest");
  await fold(page).click();
  await axe(page, "map controls");
  await fold(page).click();
  for (const panel of ["Search", "Map Style", "Settings"]) {
    await page.getByRole("button", { name: panel, exact: true }).click();
    await axe(page, panel);
    expect(await tiny(page), panel).toEqual([]);
    if (panel === "Settings")
      await expect(page.getByText("Airspace")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByRole("button", { name: /Flight data feed/ }).click();
  await axe(page, "feed panel");
  expect(await tiny(page), "feed panel").toEqual([]);
  await page.getByRole("button", { name: /Flight data feed/ }).click();
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill("TST202");
  await page.getByRole("combobox").press("Enter");
  await expect(page.getByText("N202TS").first()).toBeVisible();
  // A panel still fading out reads as low contrast.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await axe(page, "aircraft card");
  expect(await tiny(page, "body"), "aircraft card").toEqual([]);
});

test("a11y: the airport card has no empty photo frame", async ({ page }) => {
  await open(page);
  const card = page.getByText(/San Francisco International/i).first();
  // The airport's dot sits in the middle of the map.
  await page.waitForTimeout(3000);
  await expect(async () => {
    const size = page.viewportSize()!;
    await page.mouse.click(size.width / 2, size.height / 2);
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText("No photo of this airport")).toHaveCount(0);
  await expect(page.locator("figure")).toHaveCount(0);
  await axe(page, "airport card");
  expect(await tiny(page, "body"), "airport card").toEqual([]);
});

test("a11y: the search field stays above the keyboard", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await open(page);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.setViewportSize({ width: 360, height: 340 });
  await expect(page.getByRole("combobox")).toBeInViewport({ ratio: 1 });
});

test("a11y: reduced motion keeps panels still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByRole("button", { name: "Search" }).click();
  const input = page.getByRole("combobox");
  await expect(input).toBeVisible();
  // One frame for the panel to jump to its place; a slide would take far longer.
  await page.waitForTimeout(100);
  const early = await input.boundingBox();
  await page.waitForTimeout(700);
  expect(await input.boundingBox()).toEqual(early);
});

test("a11y: notch areas stay clear", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium can fake the notch");
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride" as never, {
    insets: { top: 47, left: 20, right: 20, bottom: 34 },
  } as never);
  await expect
    .poll(async () => (await page.getByRole("button", { name: "Settings" }).boundingBox())!.y)
    .toBeGreaterThanOrEqual(47);
  const search = (await page.getByRole("button", { name: "Settings" }).boundingBox())!;
  expect(search.x + search.width).toBeLessThanOrEqual(page.viewportSize()!.width - 20);
  const feed = (await page.getByRole("button", { name: /Flight data feed/ }).boundingBox())!;
  expect(feed.y + feed.height).toBeLessThanOrEqual(page.viewportSize()!.height - 34);
  await page.getByRole("button", { name: "Settings" }).click();
  const close = page.getByRole("dialog").getByRole("button", { name: /close/i }).first();
  await expect
    .poll(async () => {
      const box = (await page.getByRole("dialog").locator("> *").last().boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(page.viewportSize()!.height - 34);
  await expect(close).toBeVisible();
});

// A busy phone can hold the first frame back past the fold.
test("a11y: the credit still folds when the first frame comes late", async ({ page }) => {
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) =>
      performance.now() > 8_000
        ? frame(run)
        : window.setTimeout(() => frame(run), 8_000 - performance.now());
  });
  await page.setViewportSize(SIZES[0]);
  await open(page);
  await page.waitForFunction(() => performance.now() > 15_000, null, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Show map attribution" })).toBeVisible({ timeout: 10_000 });
});
