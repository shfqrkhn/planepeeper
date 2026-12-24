// A link from an airport to its forecast in DrizzleDiva, a sister app that
// links back with ?city=. Only public facts about the airport are sent, in the
// part of the address after "#", which the browser keeps to itself.

const DRIZZLEDIVA = "https://shfqrkhn.github.io/apps/drizzlediva-weather/";

export function drizzleDivaUrl(airport: {
  name: string;
  iata: string;
  country: string;
  lat: number;
  lng: number;
}): string {
  const { lat, lng, name, country, iata } = airport;
  const parts = [`at=${lat},${lng}`, `name=${encodeURIComponent(name)}`];
  if (country) parts.push(`cc=${encodeURIComponent(country)}`);
  if (iata) parts.push(`iata=${encodeURIComponent(iata)}`);
  return `${DRIZZLEDIVA}#${parts.join("&")}`;
}
