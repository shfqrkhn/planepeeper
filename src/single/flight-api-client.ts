// Feed client of the single-file build. It takes the place of
// src/lib/flight-api-client.ts: a static page has no proxy, so it asks only
// feeds that allow browser access.

import type { FlightState } from "../lib/opensky-types";
import type { ReadsbApiResponse } from "../lib/flight-api-types";
import { MAX_RADIUS_NM, NM_PER_DEG_LAT } from "../lib/flight-api-types";
import { parseAircraftList, type ParseOptions } from "../lib/flight-api-parsing";

export type ProviderName =
  | "airplanes"
  | "adsb"
  | "adsbfi"
  | "opensky"
  | "auto";

export const PROVIDER_CHANGE_EVENT = "aeris:provider-change";
export const FEED_STATUS_EVENT = "aeris:feed-status";
const KEY_STORAGE = "aeris:flyitaly-key";
const TIMEOUT_MS = 12_000;

export interface FlightApiFetchResult {
  flights: FlightState[];
  rateLimited: boolean;
  source?: string;
}

export type CircuitState = "closed" | "open" | "half-open";

export type FeedId = "avioadsb" | "flyitaly";

export type FeedStatus = {
  feed: FeedId;
  /** Requests left today, when the feed says. */
  remaining: number | null;
  /** Nothing is sent before this time (ms since the epoch). */
  blockedUntil: number | null;
  problem: "quota" | "key" | "down" | null;
};

type Feed = {
  label: string;
  pollMs: number;
  /** Least time between two requests. */
  gapMs: number;
  /** Widest search the feed accepts, in nautical miles. */
  maxNm: number;
  area: (lat: string, lon: string, nm: number) => string;
  base: string;
};

const FEEDS: Record<FeedId, Feed> = {
  avioadsb: {
    label: "AvioADSB",
    pollMs: 30_000,
    gapMs: 10_100,
    maxNm: 100, // the keyless tier answers 422 beyond this
    base: "https://avioadsb.org/v1",
    area: (lat, lon, nm) => `/point/${lat}/${lon}/${nm}`,
  },
  flyitaly: {
    label: "FlyItalyADSB",
    pollMs: 10_000,
    gapMs: 2_100,
    maxNm: MAX_RADIUS_NM,
    base: "https://api.flyitalyadsb.com/api/aircraft/v2",
    area: (lat, lon, nm) => `/lat/${lat}/lon/${lon}/dist/${nm}`,
  },
};

type FeedState = Omit<FeedStatus, "feed"> & { nextAt: number };

const freshState = (): FeedState => ({
  remaining: null,
  blockedUntil: null,
  problem: null,
  nextAt: 0,
});

let states: Record<FeedId, FeedState> = {
  avioadsb: freshState(),
  flyitaly: freshState(),
};
// Used when the browser blocks storage; lasts until the page closes.
let memoryKey: string | null = null;

export function getKey(): string | null {
  try {
    return localStorage.getItem(KEY_STORAGE) || memoryKey;
  } catch {
    return memoryKey;
  }
}

export function setKey(key: string | null): void {
  memoryKey = key?.trim() || null;
  try {
    if (memoryKey) localStorage.setItem(KEY_STORAGE, memoryKey);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    // Storage is blocked: the key stays in memory.
  }
  states.flyitaly = freshState();
  announce(FEED_STATUS_EVENT);
  announce(PROVIDER_CHANGE_EVENT);
}

function activeFeed(): FeedId {
  return getKey() ? "flyitaly" : "avioadsb";
}

export function getFeedStatus(): FeedStatus {
  const feed = activeFeed();
  const { remaining, blockedUntil, problem } = states[feed];
  return { feed, remaining, blockedUntil, problem };
}

export function pollIntervalMs(): number {
  return FEEDS[activeFeed()].pollMs;
}

export function rateLimitBackoffMs(): number {
  const until = states[activeFeed()].blockedUntil ?? 0;
  return until > Date.now() ? until - Date.now() : 15_000;
}

export function resetFeedsForTests(): void {
  states = { avioadsb: freshState(), flyitaly: freshState() };
  memoryKey = null;
}

function announce(name: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(name));
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

/** Waits for this feed's next free slot, so polls and lookups never collide. */
async function takeSlot(id: FeedId, signal?: AbortSignal): Promise<void> {
  for (;;) {
    if (signal?.aborted) throw abortError();
    const wait = states[id].nextAt - Date.now();
    if (wait <= 0) break;
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer);
        reject(abortError());
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, wait);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
  states[id].nextAt = Date.now() + FEEDS[id].gapMs;
}

function headerNumber(response: Response, name: string): number | null {
  const value = response.headers.get(name);
  if (value === null || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/** Null while the feed has told us to wait. */
async function request(
  path: (feed: Feed) => string,
  signal?: AbortSignal,
  options?: ParseOptions,
): Promise<{ flights: FlightState[]; source: FeedId } | null> {
  const id = activeFeed();
  const feed = FEEDS[id];
  const key = id === "flyitaly" ? getKey() : null;
  const refused = () => new Error(`${feed.label} refused the key`);

  const waiting = () => (states[id].blockedUntil ?? 0) > Date.now();
  const rejected = () => states[id].problem === "key";
  if (rejected()) throw refused();
  if (waiting()) return null;
  await takeSlot(id, signal);
  // The request ahead of this one may have been refused while it waited.
  if (rejected()) throw refused();
  if (waiting()) return null;

  const state = states[id];
  let response: Response;
  let data: Partial<ReadsbApiResponse>;
  try {
    response = await fetch(feed.base + path(feed), {
      cache: "no-store",
      headers: key ? { "X-Api-Key": key } : {},
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
        : AbortSignal.timeout(TIMEOUT_MS),
    });
    data = response.ok
      ? ((await response.json()) as Partial<ReadsbApiResponse>)
      : {};
  } catch (error) {
    if (signal?.aborted) throw abortError();
    state.problem = "down";
    announce(FEED_STATUS_EVENT);
    throw error;
  }

  const remaining = headerNumber(response, "x-ratelimit-remaining");
  const reset = headerNumber(response, "x-ratelimit-reset");
  state.remaining = remaining ?? state.remaining;

  if (response.status === 401 || response.status === 403) {
    state.problem = key ? "key" : "down";
    announce(FEED_STATUS_EVENT);
    throw key ? refused() : new Error(`${feed.label}: ${response.status}`);
  }
  if (response.status === 429) {
    const seconds =
      headerNumber(response, "retry-after") ?? reset ?? feed.pollMs / 1000;
    state.blockedUntil = Date.now() + seconds * 1000;
    state.problem = remaining === 0 ? "quota" : null;
    announce(FEED_STATUS_EVENT);
    return null;
  }
  if (!response.ok || !Array.isArray(data.ac) || !Number.isFinite(data.now)) {
    state.problem = "down";
    announce(FEED_STATUS_EVENT);
    throw new Error(`${feed.label}: unusable answer (${response.status})`);
  }

  const spent = remaining === 0 && reset !== null;
  state.problem = spent ? "quota" : null;
  state.blockedUntil = spent ? Date.now() + reset * 1000 : null;
  announce(FEED_STATUS_EVENT);
  return {
    source: id,
    flights: parseAircraftList(data.ac, {
      ...options,
      positionProvider: feed.label,
      responseTime: data.now,
    }),
  };
}

export async function fetchFlightsByPoint(
  lat: number,
  lon: number,
  radiusDeg: number,
  signal?: AbortSignal,
  options?: ParseOptions,
): Promise<FlightApiFetchResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { flights: [], rateLimited: false };
  }
  const cLat = Math.max(-90, Math.min(90, lat)).toFixed(4);
  const cLon = Math.max(-180, Math.min(180, lon)).toFixed(4);
  const nm = Math.max(
    1,
    Math.min(FEEDS[activeFeed()].maxNm, Math.round(radiusDeg * NM_PER_DEG_LAT)),
  );
  const result = await request(
    (feed) => feed.area(cLat, cLon, nm),
    signal,
    options,
  );
  return result
    ? { ...result, rateLimited: false }
    : { flights: [], rateLimited: true, source: activeFeed() };
}

async function lookup(
  path: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  try {
    const result = await request(() => path, signal, {
      includeGround: true,
      requireBaroAltitude: false,
    });
    return result
      ? { ...result, rateLimited: false }
      : { flights: [], rateLimited: true };
  } catch {
    return { flights: [], rateLimited: false };
  }
}

export async function fetchFlightsByHex(
  icao24: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  const hex = icao24.trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(hex)) return { flights: [], rateLimited: false };
  return lookup(`/hex/${hex}`, signal);
}

export async function fetchFlightsByCallsign(
  callsign: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  const name = callsign.trim().toUpperCase();
  if (!/^[A-Z0-9-]{1,8}$/.test(name)) {
    return { flights: [], rateLimited: false };
  }
  return lookup(`/callsign/${name}`, signal);
}

export async function fetchFlightByHex(
  icao24: string,
  signal?: AbortSignal,
): Promise<{ flight: FlightState | null }> {
  return {
    flight: (await fetchFlightsByHex(icao24, signal)).flights[0] ?? null,
  };
}

export async function fetchFlightByCallsign(
  callsign: string,
  signal?: AbortSignal,
): Promise<{ flight: FlightState | null }> {
  return {
    flight: (await fetchFlightsByCallsign(callsign, signal)).flights[0] ?? null,
  };
}

// The upstream barrel also exports these; the single build has one feed at a
// time, chosen by whether a key is stored.
export function getProviderOverride(): ProviderName {
  return "auto";
}

export function setProviderOverride(): void {}

export function getCircuitState(): {
  state: CircuitState;
  cooldownRemainingMs: number;
} {
  return { state: "closed", cooldownRemainingMs: 0 };
}

export function resetAllCircuits(): void {}
