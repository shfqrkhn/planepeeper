// A public FlightAware page for delay and schedule status. PlanePeeper stays
// a live map; this link is opened by the visitor, the same way as the
// airport forecast link.

import { expandFlightQuery, lookupAirline } from "@/lib/airlines";

const FLIGHTAWARE = "https://www.flightaware.com/live/flight/";

/** ICAO callsign FlightAware expects, such as ACA123 for AC123. */
export function flightAwareIdent(query: string | null | undefined): string | null {
  const compact = query?.trim().toUpperCase().replace(/\s+/g, "") ?? "";
  if (!compact) return null;
  const variants = expandFlightQuery(compact);
  const icao = variants.find((variant) => lookupAirline(variant));
  if (icao) return icao;
  return /^[A-Z]{3}[0-9][A-Z0-9]{0,4}$/.test(compact) ? compact : null;
}

export function flightAwareUrl(query: string | null | undefined): string | null {
  const ident = flightAwareIdent(query);
  return ident ? `${FLIGHTAWARE}${ident}` : null;
}
