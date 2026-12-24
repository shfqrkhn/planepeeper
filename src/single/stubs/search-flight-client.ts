// The single build's flight search: at most three requests for one query, and
// answers, misses too, are kept so Enter or a second press costs nothing.
import { expandFlightQuery } from "@/lib/airlines";
import type { FlightState } from "@/lib/opensky-types";
import {
  fetchFlightsByCallsign,
  fetchFlightsByRegistration,
  fetchHexFrom,
  getHidePrivate,
  type FeedStatus,
  type searchHold,
} from "@/single/flight-api-client";

const MAX_STEPS = 3;
const KEEP_MS = 30_000;
const TAIL = /^([A-Z0-9]{1,2}-[A-Z0-9]{1,5}|N[1-9]\d{0,4}[A-Z]{0,2}|JA\d{4}|JA\d{2}[A-Z0-9][A-Z]|HL\d{4})$/;

type Step = () => Promise<{
  flights: FlightState[];
  rateLimited: boolean;
  failed?: boolean;
}>;
type Entry = { at: number; found: Promise<FlightState[]> };
const cache = new Map<string, Entry>();

function plan(q: string): Step[] {
  const callsign = (name: string) => () => fetchFlightsByCallsign(name);
  if (/^[0-9A-F]{6}$/.test(q)) {
    // An address, but "AA1234" is also a flight number.
    const names = expandFlightQuery(q);
    return [
      () => fetchHexFrom("freeflightmap", q),
      ...(names.length > 1
        ? names.map(callsign)
        : [() => fetchHexFrom("avioadsb", q), callsign(q)]),
    ];
  }
  if (TAIL.test(q)) {
    const names = expandFlightQuery(q.replace("-", "")).slice(0, 2);
    return [() => fetchFlightsByRegistration(q), ...names.map(callsign)];
  }
  const names = expandFlightQuery(q);
  if (!names.includes(q)) names.unshift(q);
  return names.map(callsign);
}

async function run(q: string, key: string): Promise<FlightState[]> {
  let unanswered = false;
  for (const step of plan(q).slice(0, MAX_STEPS)) {
    const { flights, rateLimited, failed } = await step();
    if (flights.length) return flights;
    unanswered ||= rateLimited || Boolean(failed);
  }
  // A feed that did not answer has not said there is no such flight.
  if (unanswered) {
    cache.delete(key);
    const error = new Error("No feed answered the search");
    error.name = "Unanswered";
    throw error;
  }
  return [];
}

/** Requests are shared and budgeted, so a caller that leaves does not stop them. */
export function searchFlightsGlobal(
  query: string,
  _signal?: AbortSignal,
): Promise<FlightState[]> {
  const q = query.toUpperCase().replace(/\s+/g, "");
  if (!q) return Promise.resolve([]);
  // Answers from before hiding was turned on would still show hidden aircraft.
  const key = getHidePrivate() ? `hidden ${q}` : q;
  const kept = cache.get(key);
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.found;
  const found = run(q, key);
  cache.set(key, { at: Date.now(), found });
  return found;
}

export function clearFlightSearchCache(): void {
  cache.clear();
}

/** What a person should know before trusting an empty search, or null. */
export function searchNote(
  status: Pick<FeedStatus, "backupEnabled">,
  hold: ReturnType<typeof searchHold>,
  now = Date.now(),
): string | null {
  if (!status.backupEnabled)
    return "Without the backup feed, search covers aircraft on screen, aircraft addresses and tail numbers.";
  if (!hold) return null;
  if (!hold.spent) return "Flight-number search is busy. Try again shortly.";
  const hours = Math.max(1, Math.ceil((hold.until - now) / 3_600_000));
  return `Today's flight-number searches are used up. More in ${hours} hours.`;
}
