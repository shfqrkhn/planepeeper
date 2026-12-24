// Feed client of the single-file build. It takes the place of
// src/lib/flight-api-client.ts: a static page has no proxy, so it asks only
// feeds that allow browser access. It works without a key.
//
// FreeFlightMap (https://freeflightmap.com/api) gives positions, and a wider
// view to a visitor who enters their own free key. AvioADSB is the backup, and
// the only one that finds a flight number.

import type { FlightState } from "../lib/opensky-types";
import type { RawAircraft, ReadsbApiResponse } from "../lib/flight-api-types";
import { MAX_RADIUS_NM, NM_PER_DEG_LAT } from "../lib/flight-api-types";
import { parseAircraftList, type ParseOptions } from "../lib/flight-api-parsing";
import { loadKey, saveKey } from "./feed-key-store";

export type ProviderName =
  | "airplanes"
  | "adsb"
  | "adsbfi"
  | "opensky"
  | "auto";

export const PROVIDER_CHANGE_EVENT = "aeris:provider-change";
export const FEED_STATUS_EVENT = "aeris:feed-status";
/** Sent when hiding is turned on, so anything already open is closed. */
export const HIDE_PRIVATE_EVENT = "aeris:hide-private";
const PRIVACY_STORAGE = "aeris:single:hide-private";
/** Left by an earlier test build, which took a key. */
const OLD_KEY_STORAGE = "aeris:flyitaly-key";
const TIMEOUT_MS = 12_000;

/** `dbFlags` bits of aircraft whose owners asked not to be shown: PIA, LADD. */
const PRIVATE_FLAGS = 4 | 8;
const IDLE_AFTER_MS = 5 * 60_000;
const IDLE_PACE_MS = 60_000;
const BUSY_WAIT_MS = 60_000;
const RETRY_MAIN_MS = 5 * 60_000;
const FAILURES_BEFORE_BACKUP = 3;
/** Polling leaves this much of the backup's day for searches. */
const BACKUP_RESERVE = 10;

export interface FlightApiFetchResult {
  flights: FlightState[];
  rateLimited: boolean;
  source?: string;
  /** A lookup the feed never answered. */
  failed?: boolean;
}

export type CircuitState = "closed" | "open" | "half-open";

export type FeedId = "freeflightmap" | "avioadsb";

export type Credit = { source: string; terms: string };

export type FeedStatus = {
  /** The feed positions come from now. */
  feed: FeedId;
  /** Requests left today, when the feed says. */
  remaining: number | null;
  /** Nothing is polled before this time (ms since the epoch). */
  blockedUntil: number | null;
  problem: "quota" | "busy" | "down" | null;
  /** The main feed's own sources, from its last answer. */
  credits: Credit[];
  backupEnabled: boolean;
  /** The visitor's own key for the main feed. */
  key: "none" | "used" | "rejected";
};

const FEEDS = {
  freeflightmap: {
    label: "FreeFlightMap",
    base: "https://api.freeflightmap.com/v1",
    paceMs: 30_000,
    gapMs: 2_000,
  },
  avioadsb: {
    label: "AvioADSB",
    base: "https://avioadsb.org/v1",
    paceMs: 60_000,
    gapMs: 10_100,
  },
} as const;

/** The widest circle each feed accepts, in nautical miles. */
const MAIN_NM = 25;
const KEYED_NM = 250;
const BACKUP_NM = 100;

type FeedState = {
  remaining: number | null;
  blockedUntil: number | null;
  problem: FeedStatus["problem"];
  nextAt: number;
};

const freshState = (): FeedState => ({
  remaining: null,
  blockedUntil: null,
  problem: null,
  nextAt: 0,
});

let states: Record<FeedId, FeedState>;
let current: FeedId;
let failures: number;
let retryMainAt: number;
let credits: Credit[];
let lastInputAt: number;
// Used when the browser blocks storage; lasts until the page closes.
let hidePrivate: boolean;
let feedKey: string | null;
let keyRejected: boolean;
/** Set while the stored key is being read; the first request waits for it. */
let keyLoading: Promise<void> | null;

function storage<T>(read: (s: Storage) => T, otherwise: T): T {
  try {
    return read(localStorage);
  } catch {
    return otherwise;
  }
}

function start(): void {
  states = { freeflightmap: freshState(), avioadsb: freshState() };
  current = "freeflightmap";
  failures = 0;
  retryMainAt = 0;
  credits = [];
  lastInputAt = Date.now();
  storage((s) => s.removeItem(OLD_KEY_STORAGE), undefined);
  hidePrivate = storage((s) => s.getItem(PRIVACY_STORAGE) === "1", false);
  feedKey = null;
  keyRejected = false;
  keyLoading = null;
  if (typeof indexedDB !== "undefined") {
    const loading: Promise<void> = loadKey().then((key) => {
      // A key entered or removed meanwhile wins over the stored one.
      if (keyLoading !== loading) return;
      keyLoading = null;
      feedKey = key;
      if (key) announce(FEED_STATUS_EVENT);
    });
    keyLoading = loading;
  }
}
start();

export const resetFeedsForTests = start;

/** A lost network is not a broken feed: try the main one first again. */
export function retryMainNow(): void {
  // The failure count stays, so a main feed still down hands back to the backup.
  retryMainAt = 0;
}

export function noteInput(): void {
  lastInputAt = Date.now();
}
if (typeof window !== "undefined") {
  for (const type of ["pointerdown", "keydown", "wheel"]) {
    window.addEventListener(type, noteInput, { passive: true, capture: true });
  }
  // Added at load, so it runs before the app asks again.
  window.addEventListener("online", retryMainNow);
}

/** A build switch: the backup's terms may not allow every public page. */
function backupEnabled(): boolean {
  return process.env.AERIS_SINGLE_BACKUP !== "off";
}

export function getHidePrivate(): boolean {
  return hidePrivate;
}

export function setHidePrivate(hide: boolean): void {
  hidePrivate = hide;
  storage((s) => s.setItem(PRIVACY_STORAGE, hide ? "1" : "0"), undefined);
  announce(FEED_STATUS_EVENT);
  announce(PROVIDER_CHANGE_EVENT);
  if (hide) announce(HIDE_PRIVATE_EVENT);
}

/** Only what a request header can carry; the feed judges the rest. */
const KEY_SHAPE = /^[\x21-\x7e]{8,200}$/;

/** Takes or removes the visitor's key. False for text that cannot be one. */
export function setFeedKey(value: string | null): boolean {
  const key = value?.trim() ?? null;
  if (key !== null && !KEY_SHAPE.test(key)) return false;
  keyLoading = null;
  feedKey = key;
  keyRejected = false;
  saveKey(key);
  // The keyless limit's wait and the move to the backup no longer hold.
  states.freeflightmap = { ...freshState(), nextAt: states.freeflightmap.nextAt };
  current = "freeflightmap";
  failures = 0;
  retryMainAt = 0;
  announce(FEED_STATUS_EVENT);
  announce(PROVIDER_CHANGE_EVENT);
  return true;
}

const usableKey = () => (keyRejected ? null : feedKey);

export function getFeedStatus(): FeedStatus {
  const { remaining, blockedUntil, problem } = states[current];
  return {
    feed: current,
    remaining,
    blockedUntil,
    problem,
    credits,
    backupEnabled: backupEnabled(),
    key: !feedKey ? "none" : keyRejected ? "rejected" : "used",
  };
}

/** Why a flight number cannot be searched for now, or null. */
export function searchHold(): { spent: boolean; until: number } | null {
  if (!backupEnabled() || !waiting("avioadsb")) return null;
  const { remaining, problem, blockedUntil } = states.avioadsb;
  // Searches may use what polling leaves alone.
  if (problem === "quota" && remaining) return null;
  return { spent: remaining === 0, until: blockedUntil! };
}

export function pollIntervalMs(): number {
  const pace = FEEDS[current].paceMs;
  return Date.now() - lastInputAt > IDLE_AFTER_MS
    ? Math.max(pace, IDLE_PACE_MS)
    : pace;
}

export function rateLimitBackoffMs(): number {
  const until = states[current].blockedUntil ?? 0;
  const wait = until > Date.now() ? until - Date.now() : 15_000;
  // The backup's wait, hours at worst, must not put off trying the main feed.
  return current === "avioadsb"
    ? Math.min(wait, Math.max(retryMainAt - Date.now(), FEEDS[current].paceMs))
    : wait;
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

type MainAircraft = {
  hex?: unknown;
  callsign?: unknown;
  registration?: unknown;
  type?: unknown;
  category?: unknown;
  squawk?: unknown;
  military?: unknown;
  lat?: unknown;
  lon?: unknown;
  altitude?: unknown;
  onGround?: unknown;
  track?: unknown;
  groundSpeed?: unknown;
  verticalRate?: unknown;
  observed?: unknown;
  reported?: unknown;
};

type MainBody = {
  updated?: unknown;
  /** A list for an area, one object for one aircraft. */
  aircraft?: MainAircraft[] | MainAircraft;
  credits?: unknown;
};

const text = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const time = (v: unknown) => (typeof v === "string" ? Date.parse(v) : NaN);

/** The main feed's answer in the shape the app's parser reads. */
export function fromFreeFlightMap(body: MainBody): RawAircraft[] {
  const list = Array.isArray(body.aircraft)
    ? body.aircraft
    : body.aircraft
      ? [body.aircraft]
      : [];
  const updated = time(body.updated);
  return list
    // A pilot's own report is not a tracked position.
    .filter((a) => a && typeof a === "object" && a.reported !== true)
    .map((a) => {
      const age = (updated - time(a.observed)) / 1000;
      return {
        hex: text(a.hex),
        flight: text(a.callsign),
        r: text(a.registration),
        t: text(a.type),
        category: text(a.category),
        squawk: text(a.squawk),
        dbFlags: a.military === true ? 1 : undefined,
        lat: num(a.lat),
        lon: num(a.lon),
        alt_baro: a.onGround === true ? "ground" : num(a.altitude),
        track: num(a.track),
        gs: num(a.groundSpeed),
        baro_rate: num(a.verticalRate),
        seen_pos: Number.isFinite(age) ? Math.max(0, age) : undefined,
      };
    });
}

function readCredits(value: unknown): Credit[] {
  return Array.isArray(value)
    ? value.flatMap((c) => {
        const source = text(c?.source);
        return source ? [{ source, terms: text(c.terms) ?? "" }] : [];
      })
    : [];
}

type Answer = { flights: FlightState[]; source: FeedId };

function settle(id: FeedId, problem: FeedStatus["problem"]): void {
  states[id].problem = problem;
  announce(FEED_STATUS_EVENT);
}

async function get(
  id: FeedId,
  path: string,
  signal?: AbortSignal,
): Promise<{ response: Response; data: unknown; refusedKey: boolean }> {
  // AbortSignal.any and .timeout are missing on phones a few years old.
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, TIMEOUT_MS);
  // In a header, never in the address, and to the main feed only.
  const key = id === "freeflightmap" ? usableKey() : null;
  try {
    const response = await fetch(FEEDS[id].base + path, {
      cache: "no-store",
      signal: controller.signal,
      ...(key && { headers: { "X-API-Key": key } }),
    });
    const refusedKey = !!key && key === feedKey && response.status === 401;
    if (refusedKey) {
      keyRejected = true;
      announce(FEED_STATUS_EVENT);
    }
    return {
      response,
      data: response.ok ? await response.json() : null,
      refusedKey,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

const waiting = (id: FeedId) => (states[id].blockedUntil ?? 0) > Date.now();

/** A 429: nothing more is asked of this feed until it says. */
function refused(id: FeedId, response: Response): void {
  const remaining = headerNumber(response, "x-ratelimit-remaining");
  const seconds =
    headerNumber(response, "retry-after") ??
    headerNumber(response, "x-ratelimit-reset");
  states[id].blockedUntil =
    Date.now() + (seconds ? seconds * 1000 : BUSY_WAIT_MS);
  settle(id, remaining === 0 ? "quota" : "busy");
}

/** Null while the feed has told us to wait. Throws when it cannot answer. */
async function ask(
  id: FeedId,
  path: string,
  signal?: AbortSignal,
  options?: ParseOptions,
  /** A search may use the requests polling leaves alone. */
  isSearch = false,
): Promise<Answer | null> {
  const state = states[id];
  const held = () =>
    waiting(id) && !(isSearch && state.problem === "quota" && state.remaining);
  if (held()) return null;
  await takeSlot(id, signal);
  // The request ahead of this one may have been refused while it waited.
  if (held()) return null;

  const label = FEEDS[id].label;
  let response: Response;
  let data: unknown;
  let refusedKey: boolean;
  try {
    ({ response, data, refusedKey } = await get(id, path, signal));
  } catch (error) {
    if (signal?.aborted) throw abortError();
    settle(id, "down");
    throw error;
  }

  const remaining = headerNumber(response, "x-ratelimit-remaining");
  const reset = headerNumber(response, "x-ratelimit-reset");
  state.remaining = remaining ?? state.remaining;

  if (response.status === 429) {
    refused(id, response);
    return null;
  }
  // Asked again shortly, without the key and so for a smaller area.
  if (refusedKey) {
    state.blockedUntil = Date.now() + FEEDS[id].gapMs;
    settle(id, null);
    return null;
  }
  // The main feed says 404 for an aircraft it has not heard of.
  if (id === "freeflightmap" && response.status === 404 && isSearch) {
    settle(id, null);
    return { source: id, flights: [] };
  }

  let list: RawAircraft[];
  let responseTime: number;
  const body = (data ?? {}) as MainBody & Partial<ReadsbApiResponse>;
  if (response.ok && id === "freeflightmap" && body.aircraft !== undefined) {
    list = fromFreeFlightMap(body);
    responseTime = time(body.updated);
    if (body.credits !== undefined) {
      const found = readCredits(body.credits);
      if (found.length) credits = found;
    }
  } else if (response.ok && id === "avioadsb" && Array.isArray(body.ac)) {
    list = body.ac;
    responseTime = body.now as number;
  } else {
    settle(id, "down");
    throw new Error(`${label}: unusable answer (${response.status})`);
  }
  if (!Number.isFinite(responseTime)) {
    settle(id, "down");
    throw new Error(`${label}: answer without a time`);
  }
  if (hidePrivate) {
    list = list.filter((a) => !((a?.dbFlags ?? 0) & PRIVATE_FLAGS));
  }

  const spent =
    remaining !== null && remaining <= BACKUP_RESERVE && reset !== null;
  state.blockedUntil = spent ? Date.now() + reset * 1000 : null;
  settle(id, spent ? "quota" : null);
  return {
    source: id,
    flights: parseAircraftList(list, {
      ...options,
      positionProvider: label,
      responseTime,
    }),
  };
}

function selectFeed(id: FeedId): void {
  if (current === id) return;
  current = id;
  announce(FEED_STATUS_EVENT);
}

/** Positions round a point, from the main feed while it answers. */
async function area(
  lat: string,
  lon: string,
  nm: number,
  signal?: AbortSignal,
  options?: ParseOptions,
): Promise<Answer | null> {
  if (keyLoading) await keyLoading;
  const fromBackup = () => {
    selectFeed("avioadsb");
    const radius = Math.max(1, Math.min(BACKUP_NM, nm));
    return ask("avioadsb", `/point/${lat}/${lon}/${radius}`, signal, options);
  };
  const onBackup = backupEnabled() && failures >= FAILURES_BEFORE_BACKUP;
  if (onBackup && Date.now() < retryMainAt) return fromBackup();

  try {
    const widest = usableKey() ? KEYED_NM : MAIN_NM;
    const radius = Math.max(1, Math.min(widest, nm));
    const answer = await ask(
      "freeflightmap",
      `/positions?lat=${lat}&lon=${lon}&radiusNm=${radius}`,
      signal,
      options,
    );
    // Busy is not broken: it neither counts against the feed nor clears it.
    if (answer) failures = 0;
    if (answer || !onBackup) {
      selectFeed("freeflightmap");
      return answer;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    failures += 1;
    if (!backupEnabled() || failures < FAILURES_BEFORE_BACKUP) throw error;
  }
  retryMainAt = Date.now() + RETRY_MAIN_MS;
  return fromBackup();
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
  const nm = Math.min(MAX_RADIUS_NM, Math.round(radiusDeg * NM_PER_DEG_LAT));
  const result = await area(cLat, cLon, nm, signal, options);
  return result
    ? { ...result, rateLimited: false }
    : { flights: [], rateLimited: true, source: current };
}

const EMPTY: FlightApiFetchResult = { flights: [], rateLimited: false };
const HELD: FlightApiFetchResult = { flights: [], rateLimited: true };
const FAILED: FlightApiFetchResult = { ...EMPTY, failed: true };
const LOOKUP: ParseOptions = { includeGround: true, requireBaroAltitude: false };

async function lookup(
  id: FeedId,
  path: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  if (id === "avioadsb" && !backupEnabled()) return EMPTY;
  try {
    const result = await ask(id, path, signal, LOOKUP, true);
    return result ? { ...result, rateLimited: false } : HELD;
  } catch {
    if (signal?.aborted) throw abortError();
    return FAILED;
  }
}

export async function fetchFlightsByHex(
  icao24: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  const hex = icao24.trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(hex)) return EMPTY;
  return fetchHexFrom(current, hex, signal);
}

/** One aircraft by its address, from the feed named. */
export function fetchHexFrom(
  feed: FeedId,
  icao24: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  const hex = icao24.trim().toLowerCase();
  return lookup(
    feed,
    feed === "freeflightmap" ? `/positions/${hex}` : `/hex/${hex}`,
    signal,
  );
}

export async function fetchFlightsByCallsign(
  callsign: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  const name = callsign.trim().toUpperCase();
  if (!/^[A-Z0-9-]{1,8}$/.test(name)) return EMPTY;
  return lookup("avioadsb", `/callsign/${name}`, signal);
}

/** A tail number: the main feed gives its address, then its position. */
export async function fetchFlightsByRegistration(
  registration: string,
  signal?: AbortSignal,
): Promise<FlightApiFetchResult> {
  const tail = registration.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,10}$/.test(tail)) return EMPTY;
  if (keyLoading) await keyLoading;
  if (waiting("freeflightmap")) return HELD;
  await takeSlot("freeflightmap", signal);
  if (waiting("freeflightmap")) return HELD;
  try {
    const { response, data } = await get(
      "freeflightmap",
      `/aircraft?registration=${encodeURIComponent(tail)}`,
      signal,
    );
    if (response.status === 429) {
      refused("freeflightmap", response);
      return HELD;
    }
    if (!response.ok && response.status !== 404) return FAILED;
    const found = data as { aircraft?: { hex?: unknown }[] | { hex?: unknown } };
    const first = Array.isArray(found?.aircraft)
      ? found.aircraft[0]
      : found?.aircraft;
    const hex = text(first?.hex);
    return hex ? fetchFlightsByHex(hex, signal) : EMPTY;
  } catch {
    if (signal?.aborted) throw abortError();
    return FAILED;
  }
}

export async function fetchFlightByHex(
  icao24: string,
  signal?: AbortSignal,
): Promise<{ flight: FlightState | null }> {
  const { flights, rateLimited, failed } = await fetchFlightsByHex(
    icao24,
    signal,
  );
  // No answer is not an answer of "unknown".
  if (!flights.length && (rateLimited || failed)) {
    throw new Error("The feed did not answer");
  }
  return { flight: flights[0] ?? null };
}

export async function fetchFlightByCallsign(
  callsign: string,
  signal?: AbortSignal,
): Promise<{ flight: FlightState | null }> {
  return {
    flight: (await fetchFlightsByCallsign(callsign, signal)).flights[0] ?? null,
  };
}

// The upstream barrel also exports these; the single build chooses its feed
// by itself.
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
