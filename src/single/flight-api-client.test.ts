import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  fetchFlightByHex,
  fetchFlightsByCallsign,
  fetchFlightsByHex,
  fetchFlightsByPoint,
  fetchFlightsByRegistration,
  fromFreeFlightMap,
  getFeedStatus,
  getHidePrivate,
  noteInput,
  pollIntervalMs,
  rateLimitBackoffMs,
  resetFeedsForTests,
  retryMainNow,
  setFeedKey,
  setHidePrivate,
} from "./flight-api-client";

const MAIN = "https://api.freeflightmap.com/v1";
const BACKUP = "https://avioadsb.org/v1";

const realFetch = globalThis.fetch;
const store = new Map<string, string>();
let storageBroken = false;
let calls: string[] = [];
/** The headers of each call, in step with `calls`. */
let sent: (RequestInit["headers"] | undefined)[] = [];
type Reply = () => Response | Promise<Response>;
let main: (url: string) => Response | Promise<Response>;
let backup: (url: string) => Response | Promise<Response>;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const craft = (hex: string, extra: Record<string, unknown> = {}) => ({
  hex,
  callsign: "RYR1",
  registration: "EI-ABC",
  type: "B738",
  lat: 51.5,
  lon: -0.1,
  altitude: 3000,
  onGround: false,
  track: 90,
  groundSpeed: 200,
  verticalRate: 64,
  military: false,
  observed: new Date(Date.now() - 4000).toISOString(),
  reported: false,
  ...extra,
});
const mainBody = (aircraft = [craft("4ca123")]) => ({
  updated: new Date(Date.now()).toISOString(),
  aircraft,
  credits: [{ source: "Net One", terms: "CC BY 4.0" }],
});
const backupBody = (dbFlags: number[] = [0]) => ({
  ac: dbFlags.map((flags, i) => ({
    hex: `4ca20${i}`, flight: "EZY2", lat: 51.5, lon: -0.1, alt_baro: 3000, gs: 200, track: 90, seen_pos: 1, dbFlags: flags,
  })),
  now: Date.now(),
});
const quota = (remaining: number) => ({ "x-ratelimit-remaining": String(remaining), "x-ratelimit-reset": "3600" });
const fail: Reply = () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: 1_000_000_000 });
  store.clear();
  calls = [];
  sent = [];
  storageBroken = false;
  main = () => json(mainBody());
  backup = () => json(backupBody(), 200, quota(90));
  const guard = () => {
    if (storageBroken) throw new Error("SecurityError");
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => (guard(), store.get(k) ?? null),
      setItem: (k: string, v: string) => (guard(), void store.set(k, v)),
      removeItem: (k: string) => (guard(), void store.delete(k)),
    },
  });
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const url = String(input);
    sent.push(init?.headers);
    calls.push(url);
    return url.startsWith(MAIN) ? main(url) : backup(url);
  }) as typeof fetch;
  delete process.env.AERIS_SINGLE_BACKUP;
  resetFeedsForTests();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

/** Moves the clock past any gap between requests, then asks about London. */
const later = (seconds = 30) => mock.timers.tick(seconds * 1000);
const point = () => {
  later();
  return fetchFlightsByPoint(51.5, -0.12, 2.5);
};
const toBackup = async () => {
  main = fail;
  await assert.rejects(point);
  await assert.rejects(point);
  return point();
};

describe("reading the main feed", () => {
  it("turns its fields into the app's", () => {
    const [a] = fromFreeFlightMap(mainBody([craft("4ca123", { military: true })]));
    assert.deepEqual(
      [a.hex, a.flight, a.r, a.t, a.alt_baro, a.gs, a.baro_rate, a.track, a.seen_pos, a.dbFlags],
      ["4ca123", "RYR1", "EI-ABC", "B738", 3000, 200, 64, 90, 4, 1],
    );
  });

  it("says ground, leaves unknowns out and skips pilot reports", () => {
    const [a, ...rest] = fromFreeFlightMap(
      mainBody([
        craft("4ca123", { onGround: true, callsign: null, groundSpeed: null }),
        craft("4ca124", { reported: true }),
      ]),
    );
    assert.equal(a.alt_baro, "ground");
    assert.equal(a.flight, undefined);
    assert.equal(a.gs, undefined);
    assert.equal(rest.length, 0);
  });

  it("asks 25 nm, however wide the city is", async () => {
    const result = await point();
    assert.deepEqual(calls, [`${MAIN}/positions?lat=51.5000&lon=-0.1200&radiusNm=25`]);
    assert.equal(result.flights.length, 1);
    assert.equal(result.source, "freeflightmap");
    assert.deepEqual(getFeedStatus().credits, [{ source: "Net One", terms: "CC BY 4.0" }]);
  });
});

describe("pace", () => {
  it("is 30 s, 60 s after five minutes without input, and 30 s again on input", () => {
    assert.equal(pollIntervalMs(), 30_000);
    later(301);
    assert.equal(pollIntervalMs(), 60_000);
    noteInput();
    assert.equal(pollIntervalMs(), 30_000);
  });

  it("waits a minute after being told it is busy", async () => {
    main = () => json({ error: { code: "rate_limited" } }, 429);
    assert.equal((await point()).rateLimited, true);
    assert.equal(getFeedStatus().problem, "busy");
    assert.equal(rateLimitBackoffMs(), 60_000);
    later(5);
    assert.equal((await fetchFlightsByPoint(51.5, -0.12, 1)).rateLimited, true);
    assert.equal(calls.length, 1);
  });
});

describe("losing the main feed", () => {
  it("moves to the backup on the third failure, at half the pace", async () => {
    const result = await toBackup();
    assert.equal(result.source, "avioadsb");
    assert.equal(getFeedStatus().feed, "avioadsb");
    assert.equal(getFeedStatus().remaining, 90);
    assert.equal(pollIntervalMs(), 60_000);
    assert.equal(calls.at(-1), `${BACKUP}/point/51.5000/-0.1200/100`);
  });

  it("tries the main feed again after five minutes and returns to it", async () => {
    await toBackup();
    calls = [];
    await point();
    assert.ok(calls.every((url) => url.startsWith(BACKUP)));
    main = () => json(mainBody());
    later(300);
    noteInput();
    assert.equal((await point()).source, "freeflightmap");
    assert.equal(pollIntervalMs(), 30_000);
  });

  it("stays on the backup when the retry fails", async () => {
    await toBackup();
    later(300);
    calls = [];
    assert.equal((await point()).source, "avioadsb");
    assert.equal(calls.length, 2);
  });

  it("counts failures in a row only", async () => {
    main = fail;
    await assert.rejects(point);
    await assert.rejects(point);
    main = () => json(mainBody());
    await point();
    main = fail;
    await assert.rejects(point);
    assert.ok(calls.every((url) => url.startsWith(MAIN)));
  });

  it("says both are down", async () => {
    backup = fail;
    await assert.rejects(toBackup);
    assert.equal(getFeedStatus().problem, "down");
  });

  it("stops polling the backup with 10 requests left", async () => {
    backup = () => json(backupBody(), 200, quota(10));
    await toBackup();
    calls = [];
    assert.equal((await point()).rateLimited, true);
    assert.equal(calls.length, 0);
    assert.equal(getFeedStatus().problem, "quota");
    // The rest are kept for searches.
    later();
    assert.equal((await fetchFlightsByCallsign("EZY2")).flights.length, 1);
  });

  it("uses no backup when the build has it off", async () => {
    process.env.AERIS_SINGLE_BACKUP = "off";
    main = fail;
    for (let i = 0; i < 4; i++) await assert.rejects(point);
    assert.equal((await fetchFlightsByCallsign("EZY2")).flights.length, 0);
    assert.ok(calls.every((url) => url.startsWith(MAIN)));
    assert.equal(getFeedStatus().problem, "down");
  });
});

describe("looking one aircraft up", () => {
  it("asks the main feed by address, and takes 'unknown' for an answer", async () => {
    main = () => json({ ...mainBody(), aircraft: craft("4ca123") });
    assert.equal((await fetchFlightsByHex("4CA123")).flights[0].icao24, "4ca123");
    main = () => json({ error: { code: "not_found" } }, 404);
    later();
    assert.equal((await fetchFlightsByHex("4ca999")).flights.length, 0);
    assert.deepEqual(calls, [`${MAIN}/positions/4ca123`, `${MAIN}/positions/4ca999`]);
    assert.equal(getFeedStatus().problem, null);
  });

  it("turns a tail number into an address there, then looks it up", async () => {
    main = (url) =>
      url.includes("registration=")
        ? json({ aircraft: [{ hex: "4ca123" }] })
        : json({ ...mainBody(), aircraft: craft("4ca123") });
    const result = fetchFlightsByRegistration("ei-abc");
    // The second request waits out the two second gap.
    mock.timers.reset();
    assert.equal((await result).flights.length, 1);
    assert.deepEqual(calls, [`${MAIN}/aircraft?registration=EI-ABC`, `${MAIN}/positions/4ca123`]);
  });

  it("finds a flight number only at the backup", async () => {
    assert.equal((await fetchFlightsByCallsign("EZY2")).flights.length, 1);
    assert.deepEqual(calls, [`${BACKUP}/callsign/EZY2`]);
  });
});

describe("privacy toggle", () => {
  // 0 ordinary, 1 military, 4 PIA, 8 LADD
  const shown = async () => (await toBackup()).flights.length;

  it("is off by default, so everything public is shown", async () => {
    backup = () => json(backupBody([0, 1, 4, 8]), 200, quota(90));
    assert.equal(getHidePrivate(), false);
    assert.equal(await shown(), 4);
  });

  it("hides aircraft whose owners asked for it, and is remembered", async () => {
    backup = () => json(backupBody([0, 1, 4, 8]), 200, quota(90));
    setHidePrivate(true);
    assert.equal(await shown(), 2);
    resetFeedsForTests();
    assert.equal(getHidePrivate(), true);
    later();
    assert.equal((await fetchFlightsByCallsign("EZY2")).flights.length, 2);
  });

  it("works for the session when storage is blocked", () => {
    storageBroken = true;
    setHidePrivate(true);
    assert.equal(getHidePrivate(), true);
  });
});

describe("old key", () => {
  it("is deleted, and nothing is asked of its feed", async () => {
    store.set("aeris:flyitaly-key", "abc123");
    resetFeedsForTests();
    await point();
    assert.equal(store.has("aeris:flyitaly-key"), false);
    assert.ok(!calls.some((url) => url.includes("flyitaly")));
  });
});

describe("after the whole-branch review", () => {
  it("does not let a spent backup put off the main feed", async () => {
    main = fail;
    backup = () => json(backupBody(), 200, quota(10));
    for (let i = 0; i < 3; i++) {
      await fetchFlightsByPoint(51.5, -0.1, 1).catch(() => {});
      mock.timers.tick(30_000);
    }
    const held = await fetchFlightsByPoint(51.5, -0.1, 1);
    assert.equal(held.rateLimited, true);
    assert.ok(rateLimitBackoffMs() <= 5 * 60_000, String(rateLimitBackoffMs()));
  });

  it("does not call a failed or refused lookup an unknown aircraft", async () => {
    main = fail;
    await assert.rejects(fetchFlightByHex("4ca123"));
    mock.timers.tick(30_000);
    main = () => json({}, 429);
    await assert.rejects(fetchFlightByHex("4ca123"));
    mock.timers.tick(120_000);
    main = () => json({}, 404);
    assert.deepEqual(await fetchFlightByHex("4ca123"), { flight: null });
  });

  it("holds a tail number while the main feed says wait, and records a refusal", async () => {
    main = () => json({}, 429, { "retry-after": "120" });
    assert.equal((await fetchFlightsByRegistration("EI-ABC")).rateLimited, true);
    assert.equal(getFeedStatus().problem, "busy");
    mock.timers.tick(30_000);
    calls = [];
    assert.equal((await fetchFlightsByRegistration("EI-ABC")).rateLimited, true);
    assert.deepEqual(calls, []);
  });

  it("works in a browser without AbortSignal.any", async () => {
    const any = AbortSignal.any;
    Object.defineProperty(AbortSignal, "any", { configurable: true, writable: true, value: undefined });
    try {
      const result = await fetchFlightsByPoint(51.5, -0.1, 1, new AbortController().signal);
      assert.equal(result.flights.length, 1);
    } finally {
      Object.defineProperty(AbortSignal, "any", { configurable: true, writable: true, value: any });
    }
  });
});

describe("the network coming back", () => {
  it("tries the main feed at once instead of staying on the backup", async () => {
    await toBackup();
    main = () => json(mainBody());
    retryMainNow();
    calls = [];
    await point();
    assert.ok(calls[0].startsWith(MAIN), calls[0]);
  });

  it("goes back to the backup after one failure when the main feed is still down", async () => {
    await toBackup();
    retryMainNow();
    mock.timers.tick(30_000);
    calls = [];
    await point();
    assert.ok(calls.at(-1)!.startsWith(BACKUP), String(calls));
  });
});

const KEY = "ffm_test-key-0123456789";

describe("a visitor's own key", () => {
  it("is not sent until one is given, and the view stays at 25 nm", async () => {
    await point();
    assert.equal(sent[0], undefined);
    assert.match(calls[0], /radiusNm=25$/);
    assert.equal(getFeedStatus().key, "none");
  });

  it("goes in a header to the main feed only, and widens the view", async () => {
    assert.equal(setFeedKey(`  ${KEY} `), true);
    await point();
    assert.deepEqual(sent[0], { "X-API-Key": KEY });
    assert.match(calls[0], /radiusNm=150$/);
    assert.equal(getFeedStatus().key, "used");
    await toBackup();
    calls.forEach((url, i) => {
      assert.ok(!url.includes(KEY), "never in an address");
      if (url.startsWith(BACKUP)) assert.equal(sent[i], undefined);
    });
  });

  it("is dropped when the feed refuses it, which the status says", async () => {
    setFeedKey(KEY);
    main = () => json({ error: { code: "invalid_key" } }, 401);
    assert.equal((await point()).rateLimited, true);
    assert.equal(getFeedStatus().key, "rejected");
    assert.equal(getFeedStatus().problem, null);
    main = () => json(mainBody());
    assert.equal((await point()).flights.length, 1);
    assert.equal(sent.at(-1), undefined);
    assert.match(calls.at(-1)!, /radiusNm=25$/);
  });

  it("lifts the wait the keyless limit set", async () => {
    main = () => json({}, 429, { "retry-after": "600" });
    await point();
    main = () => json(mainBody());
    setFeedKey(KEY);
    assert.equal((await point()).flights.length, 1);
  });

  it("can be taken back", async () => {
    setFeedKey(KEY);
    assert.equal(setFeedKey(null), true);
    await point();
    assert.equal(sent[0], undefined);
    assert.equal(getFeedStatus().key, "none");
  });

  it("must look like a key: nothing a header cannot carry", async () => {
    for (const bad of ["", "short", "has a space in it", "line\nbreak-123456", "clé-12345678", "x".repeat(201)]) {
      assert.equal(setFeedKey(bad), false, JSON.stringify(bad));
    }
    await point();
    assert.equal(sent[0], undefined);
  });
});
