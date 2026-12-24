import { CITIES, type City } from "@/lib/cities";
import { MAP_STYLES, DEFAULT_STYLE, type MapStyle } from "@/lib/map-styles";
import { ICAO24_REGEX } from "@/lib/flight-api-types";
import { buildCanonicalCityPath, findCityByCode } from "@/lib/city-routing";

export { DEFAULT_STYLE, ICAO24_REGEX };

export const DEFAULT_CITY_ID = "sfo";
export const STYLE_STORAGE_KEY = "aeris:mapStyle";
export const DEFAULT_CITY =
  CITIES.find((c) => c.id === DEFAULT_CITY_ID) ?? CITIES[0];
export const GITHUB_REPO_URL = "https://github.com/kewonit/aeris";
export const GITHUB_REPO_API = "https://api.github.com/repos/kewonit/aeris";

export const subscribeNoop = () => () => {};

let _cachedInitialCity: City | null = null;
let _cachedInitialCityKey: string | null = null;

/** Matches `/city/<3-letter-iata>` (case-insensitive). */
const CITY_PATH_RE = /^\/city\/([A-Za-z]{3})\/?$/;
const HEX_RE = /^[0-9a-f]{6}$/;
const CALL_RE = /^[A-Z0-9]{2,8}$/;
const AT_RE = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;

function cacheCity(city: City, locationKey: string): City {
  _cachedInitialCity = city;
  _cachedInitialCityKey = locationKey;
  return city;
}

function placeCity(lat: number, lng: number): City {
  return {
    id: `at-${lat},${lng}`,
    name: "Saved place",
    country: "",
    iata: "",
    coordinates: [lng, lat],
    radius: 2.49,
  };
}

export function parseAtParam(raw: string | null | undefined): City | null {
  const match = raw?.trim().match(AT_RE);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return placeCity(lat, lng);
}

export function resolveInitialCity(): City {
  try {
    const locationKey = `${window.location.pathname}${window.location.search}`;
    if (_cachedInitialCity && _cachedInitialCityKey === locationKey) {
      return _cachedInitialCity;
    }

    // New canonical form: /city/<iata>
    const pathMatch = window.location.pathname.match(CITY_PATH_RE);
    if (pathMatch) {
      const city = findCityByCode(pathMatch[1]);
      if (city) return cacheCity(city, locationKey);
    }

    // Legacy form (still supported client-side as a safety net; the
    // server-side proxy normally redirects this before hydration).
    const params = new URLSearchParams(window.location.search);
    const code = params.get("city")?.trim();
    if (code) {
      const city = findCityByCode(code);
      if (city) return cacheCity(city, locationKey);
    }

    const place = parseAtParam(params.get("at"));
    if (place) return cacheCity(place, locationKey);

    return cacheCity(DEFAULT_CITY, locationKey);
  } catch {
    // Not in a browser environment (SSR) - fall back to default city
    _cachedInitialCity = DEFAULT_CITY;
    _cachedInitialCityKey = null;
    return DEFAULT_CITY;
  }
}

/**
 * Builds the shareable canonical pathname for a city.
 */
function cityPathname(city: City): string {
  return buildCanonicalCityPath(city);
}

/**
 * A static page has only one path, so the single-file build names the city in
 * the query; a `/city/…` path would be a 404 on reload.
 */
function writeCity(url: URL, city: City): void {
  if (process.env.NEXT_PUBLIC_SINGLE !== "1") {
    url.searchParams.delete("city");
    url.searchParams.delete("at");
    url.pathname = cityPathname(city);
  } else if (findCityByCode(city.iata)) {
    url.searchParams.set("city", city.iata.toLowerCase());
    url.searchParams.delete("at");
  } else if (!city.id.startsWith("trk-")) {
    const [lng, lat] = city.coordinates;
    url.searchParams.delete("city");
    url.searchParams.set("at", `${lat.toFixed(5)},${lng.toFixed(5)}`);
  }
  // A followed aircraft is not a place. Keep the airport or saved place
  // already in the address.
}

function replaceUrl(url: URL): void {
  window.history.replaceState(
    null,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}

export function syncCityToUrl(city: City): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("from");
    url.searchParams.delete("to");
    url.searchParams.delete("fpv");
    url.searchParams.delete("hex");
    url.searchParams.delete("call");
    writeCity(url, city);
    replaceUrl(url);
  } catch {
    // URL parsing or history API may fail in non-browser environments
  }
}

export function syncFpvToUrl(icao24: string | null, activeCity?: City): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    // The single-file build keeps the city in the query.
    if (process.env.NEXT_PUBLIC_SINGLE !== "1") url.searchParams.delete("city");
    url.searchParams.delete("from");
    url.searchParams.delete("to");
    if (icao24) {
      url.searchParams.set("fpv", icao24);
      url.searchParams.delete("hex");
      url.searchParams.delete("call");
      // Keep the current pathname so the URL still reflects the active city.
    } else {
      url.searchParams.delete("fpv");
      // A static page already keeps city or at in the query. Writing the
      // default city here would turn a bare visit into an airport bookmark.
      if (process.env.NEXT_PUBLIC_SINGLE !== "1" && activeCity) {
        writeCity(url, activeCity);
      }
    }
    replaceUrl(url);
  } catch {
    // URL parsing or history API may fail in non-browser environments
  }
}

export function syncHexToUrl(icao24: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("from");
    url.searchParams.delete("to");
    if (icao24 && HEX_RE.test(icao24.toLowerCase())) {
      url.searchParams.set("hex", icao24.toLowerCase());
      url.searchParams.delete("fpv");
      url.searchParams.delete("call");
    } else {
      url.searchParams.delete("hex");
    }
    replaceUrl(url);
  } catch {
    // URL parsing or history API may fail in non-browser environments
  }
}

export function syncCallToUrl(call: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const compact = call?.trim().toUpperCase().replace(/\s+/g, "") ?? "";
    if (compact && CALL_RE.test(compact)) {
      url.searchParams.set("call", compact);
      url.searchParams.delete("hex");
      url.searchParams.delete("fpv");
    } else {
      url.searchParams.delete("call");
    }
    replaceUrl(url);
  } catch {
    // URL parsing or history API may fail in non-browser environments
  }
}

function readHexParam(name: "fpv" | "hex"): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get(name)?.trim().toLowerCase();
    return raw && HEX_RE.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function resolveInitialFpv(): string | null {
  return typeof window === "undefined" ? null : readHexParam("fpv");
}

export function resolveInitialHex(): string | null {
  if (typeof window === "undefined") return null;
  if (readHexParam("fpv")) return null;
  return readHexParam("hex");
}

export function resolveInitialCall(): string | null {
  try {
    if (typeof window === "undefined") return null;
    if (readHexParam("fpv") || readHexParam("hex")) return null;
    const raw = new URLSearchParams(window.location.search)
      .get("call")
      ?.trim()
      .toUpperCase()
      .replace(/\s+/g, "");
    return raw && CALL_RE.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Airport card for a city or ICAO already named in the address. */
export function resolveInitialAirportIata(): string | null {
  try {
    if (typeof window === "undefined") return null;
    if (readHexParam("fpv") || readHexParam("hex") || resolveInitialCall()) {
      return null;
    }
    const pathMatch = window.location.pathname.match(CITY_PATH_RE);
    if (pathMatch) return findCityByCode(pathMatch[1])?.iata ?? null;
    const code = new URLSearchParams(window.location.search)
      .get("city")
      ?.trim();
    return code ? (findCityByCode(code)?.iata ?? null) : null;
  } catch {
    return null;
  }
}

/** Rewrite ?city=CYYZ to the IATA form the rest of the page already uses. */
export function canonicalizeCityQuery(): void {
  if (typeof window === "undefined") return;
  if (process.env.NEXT_PUBLIC_SINGLE !== "1") return;
  try {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("city")?.trim();
    if (!code) return;
    const city = findCityByCode(code);
    if (!city) return;
    const canonical = city.iata.toLowerCase();
    if (code === canonical) return;
    url.searchParams.set("city", canonical);
    replaceUrl(url);
  } catch {
    // Ignore a URL the browser will not rewrite.
  }
}

export function loadMapStyle(): MapStyle {
  try {
    const id = localStorage.getItem(STYLE_STORAGE_KEY);
    if (!id) return DEFAULT_STYLE;
    return MAP_STYLES.find((s) => s.id === id) ?? DEFAULT_STYLE;
  } catch {
    // localStorage unavailable (SSR, private browsing, or quota exceeded)
    return DEFAULT_STYLE;
  }
}

export function saveMapStyle(style: MapStyle): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STYLE_STORAGE_KEY, style.id);
  } catch {
    // localStorage unavailable (private browsing or quota exceeded)
  }
}

export function formatStarCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}m`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return `${value}`;
}
