// R22: phones drop a page's 3D graphics; the view comes back by itself.
import { expect, test, type Page } from "@playwright/test";
import { SUB_PATH, count, mockFeed } from "./feed";

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const TILED_STYLE = {
  version: 8,
  sources: { t: { type: "raster", tiles: ["https://tiles.openfreemap.org/{z}/{x}/{y}.png"], tileSize: 256 } },
  layers: [{ id: "t", type: "raster", source: "t" }],
};

/** A map with tiles, so the tiles asked for say where the camera is. */
async function open(page: Page) {
  const feeds = await mockFeed(page);
  const tiles: string[] = [];
  const headers = { "access-control-allow-origin": "*" };
  await page.route(
    (url) => {
      const asked = new URL(url);
      return (
        asked.pathname.endsWith("style.json") ||
        (asked.hostname === "tiles.openfreemap.org" && asked.pathname.startsWith("/styles/"))
      );
    },
    (route) => route.fulfill({ headers, json: TILED_STYLE }),
  );
  await page.route(
    (url) => {
      const asked = new URL(url);
      return asked.hostname === "tiles.openfreemap.org" && !asked.pathname.startsWith("/styles/");
    },
    (route) => {
      tiles.push(new URL(route.request().url()).pathname);
      return route.fulfill({ headers, contentType: "image/png", body: PIXEL });
    },
  );
  await page.goto(SUB_PATH);
  await expect(count(page)).toHaveText("4", { timeout: 20_000 });
  return { feeds, tiles };
}

/** Drops the graphics of the map, the aircraft layer, or both, as a phone does. */
const lose = (page: Page, which: "map" | "aircraft" | "both") =>
  page.evaluate((which) => {
    for (const canvas of document.querySelectorAll("canvas")) {
      canvas.dataset.old = "1";
      const isMap = canvas.classList.contains("maplibregl-canvas");
      if (which === "map" ? !isMap : which === "aircraft" ? isMap : false) continue;
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }, which);

/** A new map is up and no graphics on the page are lost. */
const restored = (page: Page) =>
  page.waitForFunction(
    () => {
      const map = document.querySelector<HTMLCanvasElement>(".maplibregl-canvas");
      if (!map || map.dataset.old) return false;
      const all = [...document.querySelectorAll("canvas")];
      return all.length > 1 && all.every((c) => !c.getContext("webgl2")?.isContextLost());
    },
    null,
    { timeout: 3_000 },
  );

/** The tiles of the closest zoom among those asked for. */
function closest(tiles: string[]) {
  const zoom = Math.max(...tiles.map((t) => Number(t.split("/")[1])));
  return { zoom, at: new Set(tiles.filter((t) => t.startsWith(`/${zoom}/`))) };
}

/** Waits out the app's opening flight (2.8 s), which would undo an early zoom. */
async function settled(page: Page, tiles: string[]) {
  let seen = 0;
  while (seen === 0 || seen !== tiles.length) {
    seen = tiles.length;
    await page.waitForTimeout(3_000);
  }
}

async function moveCamera(page: Page) {
  const { width, height } = page.viewportSize()!;
  await page.mouse.dblclick(width * 0.25, height * 0.3);
  await page.waitForTimeout(700);
  await page.mouse.dblclick(width * 0.25, height * 0.3);
  await page.waitForTimeout(1500);
}

for (const which of ["map", "aircraft", "both"] as const) {
  test(`graphics: losing the ${which} graphics brings the same view back`, async ({ page }) => {
    const { feeds, tiles } = await open(page);
    const start = closest(tiles).zoom;
    await settled(page, tiles);
    // A double-tap that lands while the map is busy is lost, so try again.
    await expect(async () => {
      await moveCamera(page);
      expect(closest(tiles).zoom).toBeGreaterThan(start);
    }).toPass({ timeout: 30_000 });
    // The closer tiles are asked for after the zoom ends: wait for them all.
    await settled(page, tiles);
    const before = closest(tiles);
    const asked = feeds.asked.length;
    const drawnAt = tiles.length;

    await lose(page, which);
    await restored(page);
    await page.waitForTimeout(4_000);

    const after = closest(tiles.slice(drawnAt));
    expect(after.zoom).toBe(before.zoom);
    const shared = [...after.at].filter((t) => before.at.has(t)).length;
    expect(shared / after.at.size).toBeGreaterThan(0.6);
    await expect(count(page)).toHaveText("4");
    expect(feeds.asked.length).toBe(asked);
  });
}

test("graphics: a selected aircraft stays selected", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Flights" }).click();
  await page.getByRole("combobox").fill("TST101");
  await page.getByRole("combobox").press("Enter");
  await expect(page.getByText("N101TS").first()).toBeVisible();
  await lose(page, "both");
  await restored(page);
  await expect(page.getByText("N101TS").first()).toBeVisible();
});

test("graphics: lost in the background, restarted on return", async ({ page }) => {
  await open(page);
  const visibility = (state: string) =>
    page.evaluate((state) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await visibility("hidden");
  await lose(page, "both");
  await page.waitForTimeout(1_500);
  await expect(page.locator(".maplibregl-canvas[data-old]")).toHaveCount(1);
  await visibility("visible");
  await restored(page);
});

test("graphics: without 3D graphics the page says so in plain words", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith("webgl") ? null : original.call(this, type, ...(rest as []));
    } as typeof original;
  });
  await mockFeed(page);
  await page.goto(SUB_PATH);
  await expect(page.getByRole("alert")).toContainText("This browser can't show 3D maps", { timeout: 20_000 });
  await expect(page.getByRole("alert")).not.toContainText("{");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("camera: flying to my location ends at the person, not at the nearest airport", async ({ page }) => {
  // Out at sea, some 230 km from the nearest airport.
  const me = { lat: 37.0, lon: -125.0 };
  await page.addInitScript((me) => {
    navigator.geolocation.getCurrentPosition = (ok) =>
      ok({ coords: { latitude: me.lat, longitude: me.lon, accuracy: 10 } } as GeolocationPosition);
  }, me);
  const { tiles } = await open(page);
  await settled(page, tiles);
  const from = tiles.length;
  await page.getByRole("button", { name: "Map controls" }).click();
  await page.getByRole("button", { name: "Fly to my location" }).click();
  await page.waitForTimeout(3_000);
  await settled(page, tiles);
  // The tile under the person, at whatever zoom the view ended on.
  const under = (z: number) => {
    const rad = (me.lat * Math.PI) / 180;
    const x = Math.floor(((me.lon + 180) / 360) * 2 ** z);
    const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z);
    return `/${z}/${x}/${y}.png`;
  };
  const seen = tiles.slice(from);
  expect(
    seen.some((t) => Number(t.split("/")[1]) >= 8 && t === under(Number(t.split("/")[1]))),
    `tiles asked for after the tap: ${seen.slice(-6).join(" ")}`,
  ).toBe(true);
});
