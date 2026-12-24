import { expandFlightQuery } from "./airlines";
import {
  formatAirportCode,
  lookupReportedRoutes,
  type ReportedRoute,
} from "./route-lookup";

/** The usual city pair for a flight number, trying IATA and ICAO spellings. */
export async function lookupUsualRoute(
  query: string,
): Promise<ReportedRoute | null> {
  const seen = new Set<string>();
  for (const variant of expandFlightQuery(query)) {
    const key = variant.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const routes = await lookupReportedRoutes(key);
    if (routes[0]) return routes[0];
  }
  return null;
}

export function formatUsualRoute(route: ReportedRoute | null): string | null {
  if (!route) return null;
  const origin = formatAirportCode(route.origin);
  const destination = formatAirportCode(route.destination);
  if (origin && destination) return `${origin} to ${destination}`;
  return origin || destination || null;
}
