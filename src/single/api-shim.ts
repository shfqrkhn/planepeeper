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

type Observation = {
  raw?: string;
  category?: string;
  windDir?: number | string | null;
  windKt?: number | null;
  gustKt?: number | null;
  visibilityMi?: number | null;
  tempC?: number | null;
  clouds?: { cover: string; baseFt?: number | null }[];
};

/** The main feed's report, in the shape the airport card reads. */
function toMetar(o: Observation) {
  return {
    rawOb: o.raw,
    fltcat: o.category,
    wdir: o.windDir ?? undefined,
    wspd: o.windKt ?? undefined,
    wgst: o.gustKt ?? undefined,
    visib: o.visibilityMi ?? undefined,
    temp: o.tempC ?? undefined,
    // The card counts cloud height in hundreds of feet.
    clouds: o.clouds?.map((c) => ({
      cover: c.cover,
      base: c.baseFt == null ? undefined : c.baseFt / 100,
    })),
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
