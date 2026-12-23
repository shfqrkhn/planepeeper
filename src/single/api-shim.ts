// A static page has no server. This answers the requests the app sends to its
// own /api and /data paths, by asking a public source or saying "not found".

import { normalizeRouteCallsign } from "../lib/route-lookup";
import { resolveReportedRoutes } from "../lib/route-resolver";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const AIRPORTS = "https://api.freeflightmap.com/v1/airports";
const REPORT_MS = 10 * 60_000;
// These refuse browser requests, so asking only logs errors.
const BLOCKED = ["https://hexdb.io/", "https://opensky-network.org/"];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const notHere = () => json({ error: "Not available in this build" }, 404);

type Observation = Record<string, unknown>;

// A field of the wrong kind would crash the airport card, and the map with it.
const string = (v: unknown) => (typeof v === "string" ? v : undefined);
const number = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

/** The main feed's report, in the shape the airport card reads. */
function toMetar(o: Observation) {
  const clouds = Array.isArray(o.clouds) ? (o.clouds as Observation[]) : undefined;
  return {
    rawOb: string(o.raw),
    fltcat: string(o.category),
    // "VRB" when the wind has no one direction.
    wdir: string(o.windDir) ?? number(o.windDir),
    wspd: number(o.windKt),
    wgst: number(o.gustKt),
    visib: string(o.visibilityMi) ?? number(o.visibilityMi),
    temp: number(o.tempC),
    // The card counts cloud height in hundreds of feet.
    clouds: clouds?.flatMap((c) => {
      const cover = string(c?.cover);
      const feet = number(c?.baseFt);
      return cover
        ? [{ cover, base: feet === undefined ? undefined : feet / 100 }]
        : [];
    }),
  };
}

export function installApiShim(): void {
  const network = globalThis.fetch.bind(globalThis);
  const reports = new Map<string, { at: number; metar: object | null }>();

  // Never goes through the feed's pacing, so aircraft updates do not wait.
  async function weather(icao: string, signal?: AbortSignal | null) {
    let kept = reports.get(icao);
    if (!kept || Date.now() - kept.at > REPORT_MS) {
      const reply = await network(`${AIRPORTS}/${icao}/weather`, { signal });
      if (!reply.ok && reply.status !== 404) {
        return json({ error: "No report" }, reply.status);
      }
      const body = reply.ok ? await reply.json() : null;
      kept = {
        at: Date.now(),
        metar: body?.observation ? toMetar(body.observation) : null,
      };
      reports.set(icao, kept);
    }
    return kept.metar ? json([kept.metar]) : json({ error: "No report" }, 404);
  }

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    if (BLOCKED.some((prefix) => url.startsWith(prefix))) return notHere();
    if (url.startsWith("/data/")) return notHere();
    if (!url.startsWith("/api/")) return network(input, init);

    const { pathname, searchParams } = new URL(url, "http://single.invalid");

    if (pathname === "/api/geocode") {
      const params = new URLSearchParams({
        q: searchParams.get("q") ?? "",
        format: "jsonv2",
        limit: "10",
        addressdetails: "1",
      });
      return network(`${NOMINATIM}?${params}`, { signal: init?.signal });
    }

    if (pathname === "/api/weather/metar") {
      const icao = (searchParams.get("icao") ?? "").toUpperCase();
      if (!/^[A-Z0-9]{4}$/.test(icao)) return json({ error: "Invalid code" }, 400);
      return weather(icao, init?.signal);
    }

    if (pathname === "/api/routes") {
      const callsign = normalizeRouteCallsign(searchParams.get("callsign"));
      if (!callsign) return json({ error: "Invalid callsign" }, 400);
      const { routes, temporarilyUnavailable } =
        await resolveReportedRoutes(callsign);
      if (routes.length > 0) return json({ ...routes[0], routes });
      return json(
        { error: "Route unavailable", callsign },
        temporarilyUnavailable ? 503 : 404,
      );
    }

    return notHere();
  };
}
