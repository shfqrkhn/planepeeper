// CARTO draws the maps. When it cannot, OpenFreeMap's dark map stands in.
import type { MapStyleSpec } from "./map-styles";

export const FALLBACK_STYLE = "https://tiles.openfreemap.org/styles/dark";

const onCarto = (url: string) => {
  try {
    return new URL(url).hostname.endsWith(".cartocdn.com");
  } catch {
    return false;
  }
};

/**
 * Whether a map error means CARTO is out: its style cannot be read, or it
 * refuses (it now asks for a key on its raster tiles). One lost tile is not it.
 */
export function cartoLost(error: unknown): boolean {
  const { url, status } = (error ?? {}) as { url?: string; status?: number };
  if (!url || !onCarto(url)) return false;
  return status === 401 || status === 403 || url.endsWith("/style.json");
}

export const isCartoStyle = (style: MapStyleSpec) =>
  typeof style === "string" && onCarto(style);

const onOpenFreeMap = (url: string) => {
  try {
    return new URL(url).hostname === "tiles.openfreemap.org";
  } catch {
    return false;
  }
};

/**
 * Whether a map error means OpenFreeMap is out: its style cannot be read,
 * or it refuses. One lost tile is not it.
 */
export function openFreeMapLost(error: unknown): boolean {
  const { url, status } = (error ?? {}) as { url?: string; status?: number };
  if (!url || !onOpenFreeMap(url)) return false;
  try {
    return (
      status === 401 ||
      status === 403 ||
      new URL(url).pathname.startsWith("/styles/")
    );
  } catch {
    return false;
  }
}

export const isOpenFreeMapStyle = (style: MapStyleSpec) =>
  typeof style === "string" && onOpenFreeMap(style);

export function basemapFor(style: MapStyleSpec, lost: boolean): MapStyleSpec {
  return lost && isCartoStyle(style) ? FALLBACK_STYLE : style;
}
