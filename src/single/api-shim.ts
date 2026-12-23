// A static page has no server. This answers the requests the app sends to its
// own /api and /data paths, by asking a public source or saying "not found".

import { normalizeRouteCallsign } from "../lib/route-lookup";
import { resolveReportedRoutes } from "../lib/route-resolver";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
// These refuse browser requests, so asking only logs errors.
const BLOCKED = ["https://hexdb.io/", "https://opensky-network.org/"];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const notHere = () => json({ error: "Not available in this build" }, 404);

export function installApiShim(): void {
  const network = globalThis.fetch.bind(globalThis);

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
