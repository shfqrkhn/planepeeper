/**
 * Where MapLibre 6 loads its worker from. Next emits the module file as a
 * hashed asset on this origin, which the CSP's worker-src 'self' allows.
 */
export function maplibreWorkerUrl(): string {
  return new URL(
    "maplibre-gl/dist/maplibre-gl-worker.mjs",
    import.meta.url,
  ).toString();
}
