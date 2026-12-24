// Stands in for every outside service. Aircraft are made up and placed around
// whatever point the page asks about, so any airport has traffic.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, type Route } from "@playwright/test";

export const APP_FILE = resolve("dist/index.html");
export const SUB_PATH = "http://app.test/some/sub/path/";

export type Craft = {
  hex: string;
  callsign: string | null;
  registration?: string | null;
  type?: string | null;
  /** Emitter category as the feeds send it, such as "B6" for a drone. */
  category?: string | null;
  /** Offset from the asked point, in degrees. */
  dlat?: number;
  dlon?: number;
  altitude?: number | null;
  onGround?: boolean;
  /** Seen only by the backup: 1 military, 4 PIA, 8 LADD. */
  dbFlags?: number;
};

export const SKY: Craft[] = [
  { hex: "a00001", callsign: "TST101", registration: "N101TS", type: "A320", dlat: 0.05, dlon: 0.02 },
  { hex: "a00002", callsign: "TST202", registration: "N202TS", type: "B738", dlat: -0.06, dlon: 0.04 },
  { hex: "a00003", callsign: "TST303", registration: "N303TS", type: "C172", dlat: 0.02, dlon: -0.07, altitude: 4500 },
  { hex: "a00004", callsign: "TST404", type: "E75L", dlat: -0.03, dlon: -0.05, altitude: 12000 },
  { hex: "a00005", callsign: "TST505", type: "A21N", dlat: 0.01, dlon: 0.01, altitude: null, onGround: true },
];

export type Answer = { status: number; body: unknown; headers?: Record<string, string> };
export type Feeds = {
  /** Aircraft both feeds report. */
  sky: Craft[];
  main?: (url: URL) => Answer | null;
  backup?: (url: URL) => Answer | null;
  /** Every request to either feed, in order. */
  asked: { feed: "main" | "backup"; url: URL; at: number }[];
};

// The real feeds let a page read their limit headers too.
const CORS = { "access-control-allow-origin": "*", "access-control-expose-headers": "*" };
const json = (route: Route, answer: Answer) =>
  route.fulfill({
    status: answer.status,
    headers: { ...CORS, "content-type": "application/json", ...answer.headers },
    body: JSON.stringify(answer.body),
  });

const place = (c: Craft, lat: number, lon: number) => ({
  lat: lat + (c.dlat ?? 0),
  lon: lon + (c.dlon ?? 0),
});

export function mainReply(sky: Craft[], lat: number, lon: number) {
  const now = Date.now();
  return {
    updated: new Date(now).toISOString(),
    center: { lat, lon },
    radiusNm: 25,
    count: sky.length,
    partial: false,
    // The main feed never returns aircraft whose owners asked to be hidden.
    aircraft: sky
      .filter((c) => !((c.dbFlags ?? 0) & 12))
      .map((c) => ({
        hex: c.hex,
        callsign: c.callsign,
        registration: c.registration ?? null,
        type: c.type ?? null,
        category: c.category ?? null,
        squawk: null,
        military: Boolean((c.dbFlags ?? 0) & 1),
        ...place(c, lat, lon),
        altitude: c.altitude === undefined ? 30000 : c.altitude,
        onGround: c.onGround ?? false,
        track: 90,
        groundSpeed: 300,
        verticalRate: 0,
        observed: new Date(now - 1000).toISOString(),
        reported: false,
        source: "test",
        distanceNm: 3,
      })),
    note: "test",
    credits: [
      { source: "Test Network One", terms: "CC BY 4.0" },
      { source: "Test Network Two", terms: "ODbL" },
    ],
  };
}

export function backupReply(sky: Craft[], lat: number, lon: number) {
  return {
    ac: sky.map((c) => ({
      hex: c.hex,
      flight: c.callsign ?? undefined,
      r: c.registration ?? undefined,
      t: c.type ?? undefined,
      category: c.category ?? undefined,
      ...place(c, lat, lon),
      alt_baro: c.onGround ? "ground" : c.altitude === undefined ? 30000 : c.altitude,
      gs: 300,
      track: 90,
      seen_pos: 1,
      dbFlags: c.dbFlags,
    })),
    now: Date.now(),
    total: sky.length,
    msg: "No error",
  };
}

/** The point an earlier request asked about, so a lookup answers near it. */
let lastPoint = { lat: 37.6213, lon: -122.379 };

function defaultMain(url: URL, sky: Craft[]): Answer {
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[1] === "positions" && !parts[2]) {
    lastPoint = { lat: Number(url.searchParams.get("lat")), lon: Number(url.searchParams.get("lon")) };
    return { status: 200, body: mainReply(sky, lastPoint.lat, lastPoint.lon) };
  }
  if (parts[1] === "positions") {
    const hit = mainReply(sky, lastPoint.lat, lastPoint.lon).aircraft.find((a) => a.hex === parts[2]);
    return hit
      ? { status: 200, body: { updated: new Date().toISOString(), aircraft: hit, credits: [] } }
      : { status: 404, body: { error: { code: "not_found", message: "Unknown aircraft" } } };
  }
  if (parts[1] === "aircraft") {
    const tail = url.searchParams.get("registration");
    const hit = sky.find((c) => c.registration === tail);
    return hit
      ? { status: 200, body: { aircraft: [{ hex: hit.hex, registration: tail }] } }
      : { status: 404, body: { error: { code: "not_found", message: "Unknown aircraft" } } };
  }
  return { status: 404, body: { error: { code: "not_found", message: "Not here" } } };
}

function defaultBackup(url: URL, sky: Craft[]): Answer {
  const [, kind, a, b] = url.pathname.split("/").filter(Boolean);
  const headers = { "x-ratelimit-remaining": "90", "x-ratelimit-reset": "3600" };
  let hits = sky;
  let at = lastPoint;
  if (kind === "point") at = lastPoint = { lat: Number(a), lon: Number(b) };
  if (kind === "hex") hits = sky.filter((c) => c.hex === a);
  if (kind === "callsign") hits = sky.filter((c) => c.callsign === a);
  return { status: 200, body: backupReply(hits, at.lat, at.lon), headers };
}

/** A blank map: the tests are about aircraft and controls, not map tiles. */
const STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#101014" } }],
};

export async function mockFeed(page: Page, options: Partial<Feeds> = {}): Promise<Feeds> {
  const feeds: Feeds = { sky: SKY, asked: [], ...options };
  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(SUB_PATH)) {
      return url.pathname.endsWith("/")
        ? route.fulfill({ contentType: "text/html", body: readFileSync(APP_FILE) })
        : route.abort();
    }
    if (url.hostname === "api.freeflightmap.com") {
      feeds.asked.push({ feed: "main", url, at: Date.now() });
      const answer = feeds.main?.(url) ?? defaultMain(url, feeds.sky);
      return json(route, answer);
    }
    if (url.hostname === "avioadsb.org") {
      feeds.asked.push({ feed: "backup", url, at: Date.now() });
      const answer = feeds.backup?.(url) ?? defaultBackup(url, feeds.sky);
      return json(route, answer);
    }
    if (url.pathname.endsWith("style.json") || (url.hostname === "tiles.openfreemap.org" && url.pathname.startsWith("/styles/"))) {
      return json(route, { status: 200, body: STYLE });
    }
    return route.abort();
  });
  return feeds;
}

/** The number of aircraft the status bar reports. */
export const count = (page: Page) => page.getByTestId("flight-count");

/** Fails the test on any script error. */
export function watchErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Anything the content policy blocks is a fault too.
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      errors.push(message.text());
    }
  });
  return () => expect(errors).toEqual([]);
}
