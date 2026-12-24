// One file has no worker file to fetch, so the worker's code travels inside
// it and starts from a blob. The module imports nothing, so a blob can run it.
import source from "maplibre-gl/dist/maplibre-gl-worker.mjs?raw";

export function maplibreWorkerUrl(): string {
  return URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
}
