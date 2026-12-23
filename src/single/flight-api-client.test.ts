import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  fetchFlightsByHex,
  fetchFlightsByPoint,
  getFeedStatus,
  pollIntervalMs,
  rateLimitBackoffMs,
  resetFeedsForTests,
  setKey,
} from "./flight-api-client";

const realFetch = globalThis.fetch;
const store = new Map<string, string>();
let calls: { url: string; headers: Record<string, string> }[] = [];
let storageBroken = false;
let reply: () => Response | Promise<Response>;

const body = () => ({
  ac: [
    { hex: "4ca123", flight: "RYR1", lat: 51.5, lon: -0.1, alt_baro: 3000, gs: 200, track: 90, seen_pos: 1 },
  ],
  msg: "No error",
  now: Date.now(),
  total: 1,
});
const ok = (headers: Record<string, string> = {}) => () =>
  new Response(JSON.stringify(body()), {
    headers: { "content-type": "application/json", ...headers },
  });
const status = (code: number, headers: Record<string, string> = {}) => () =>
  new Response("{}", { status: code, headers });

beforeEach(() => {
  store.clear();
  calls = [];
  storageBroken = false;
  reply = ok({ "x-ratelimit-remaining": "99", "x-ratelimit-reset": "3600" });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => {
        if (storageBroken) throw new Error("SecurityError");
        return store.get(k) ?? null;
      },
      setItem: (k: string, v: string) => {
        if (storageBroken) throw new Error("SecurityError");
        store.set(k, v);
      },
      removeItem: (k: string) => {
        if (storageBroken) throw new Error("SecurityError");
        store.delete(k);
      },
    },
  });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
    return reply();
  }) as typeof fetch;
  resetFeedsForTests();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

const point = () => fetchFlightsByPoint(51.5, -0.12, 1);

describe("single-file feed client", () => {
  it("asks AvioADSB without a key", async () => {
    const result = await point();
    assert.equal(calls[0].url, "https://avioadsb.org/v1/point/51.5000/-0.1200/60");
    assert.equal(calls[0].headers["X-Api-Key"], undefined);
    assert.equal(result.flights.length, 1);
    assert.equal(result.source, "avioadsb");
    assert.equal(getFeedStatus().remaining, 99);
    assert.equal(pollIntervalMs(), 30_000);
  });

  it("asks FlyItalyADSB with the visitor's key", async () => {
    setKey("  abc123  ");
    await point();
    assert.equal(
      calls[0].url,
      "https://api.flyitalyadsb.com/api/aircraft/v2/lat/51.5000/lon/-0.1200/dist/60",
    );
    assert.equal(calls[0].headers["X-Api-Key"], "abc123");
    assert.equal(pollIntervalMs(), 10_000);
  });

  it("sends nothing more while told to wait", async () => {
    reply = status(429, { "retry-after": "30" });
    assert.equal((await point()).rateLimited, true);
    assert.equal((await point()).rateLimited, true);
    assert.equal(calls.length, 1);
    assert.ok(rateLimitBackoffMs() > 25_000 && rateLimitBackoffMs() <= 30_000);
  });

  it("waits for the reset when the day's requests are used up", async () => {
    reply = ok({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": "7200" });
    assert.equal((await point()).flights.length, 1);
    assert.equal(getFeedStatus().problem, "quota");
    assert.equal((await point()).rateLimited, true);
    assert.equal(calls.length, 1);
    assert.ok(rateLimitBackoffMs() > 7_100_000);
  });

  it("reports a refused key and recovers once it is removed", async () => {
    setKey("bad");
    reply = status(401);
    await assert.rejects(point, /refused the key/);
    await assert.rejects(point, /refused the key/);
    assert.equal(calls.length, 1);
    assert.equal(getFeedStatus().problem, "key");

    setKey(null);
    reply = ok();
    assert.equal((await point()).source, "avioadsb");
    assert.equal(getFeedStatus().problem, null);
  });

  it("holds a second request until the feed's gap has passed", async () => {
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
    await point();
    const second = fetchFlightsByHex("4ca123");
    await new Promise((r) => setImmediate(r));
    assert.equal(calls.length, 1);
    mock.timers.tick(10_500);
    await second;
    assert.equal(calls[1].url, "https://avioadsb.org/v1/hex/4ca123");
  });

  it("drops a held request that is aborted", async () => {
    await point();
    const controller = new AbortController();
    const second = fetchFlightsByPoint(51.5, -0.12, 1, controller.signal);
    controller.abort();
    await assert.rejects(second, { name: "AbortError" });
    assert.equal(calls.length, 1);
  });

  it("runs keyless when storage is blocked", async () => {
    storageBroken = true;
    assert.equal((await point()).source, "avioadsb");
  });

  it("says the feed is down when it cannot be reached", async () => {
    reply = () => Promise.reject(new TypeError("Failed to fetch"));
    await assert.rejects(point);
    assert.equal(getFeedStatus().problem, "down");
  });
});

describe("search radius", () => {
  it("stays within the keyless feed's 100 nm limit", async () => {
    const realFetch = globalThis.fetch;
    let asked = "";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked = String(input);
      return new Response(JSON.stringify({ ac: [], now: Date.now() }), {
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    try {
      resetFeedsForTests();
      await fetchFlightsByPoint(37.6, -122.4, 2.5);
      assert.ok(asked.endsWith("/100"), asked);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
