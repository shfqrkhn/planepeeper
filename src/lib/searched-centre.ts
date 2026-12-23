import type { FlightState } from "./opensky-types";

export type SearchedCentre = { id: string; lat: number; lon: number };

/**
 * Where to ask round an aircraft opened from search. One missed answer must not
 * send the query back to where it was first found, far behind it by then.
 */
export function searchedCentre(
  cityId: string,
  flights: Pick<FlightState, "icao24" | "latitude" | "longitude">[],
  last: SearchedCentre | null,
): SearchedCentre | null {
  if (!cityId.startsWith("trk-")) return null;
  const found = flights.find((f) => `trk-${f.icao24}` === cityId);
  if (found?.latitude != null && found.longitude != null) {
    return { id: cityId, lat: found.latitude, lon: found.longitude };
  }
  return last?.id === cityId ? last : null;
}
