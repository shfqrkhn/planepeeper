/// <reference types="vite/client" />
// Files the app loads by URL, inlined. Imported before anything renders.
import icon from "../../public/favicon/favicon-96x96.png?inline";
import { MAP_STYLES } from "../lib/map-styles";

const models = import.meta.glob<string>("../../public/models/aircraft/*.glb", {
  eager: true,
  query: "?inline",
  import: "default",
});
const previews = import.meta.glob<string>(["../../public/map-previews/*.webp", "!**/satellite.webp", "!**/topo.webp"], {
  eager: true,
  query: "?inline",
  import: "default",
});

const byName = (files: Record<string, string>, extension: string) =>
  Object.fromEntries(
    Object.entries(files).map(([path, data]) => [
      path.slice(path.lastIndexOf("/") + 1, -extension.length),
      data,
    ]),
  );

(globalThis as { __AERIS_MODELS__?: Record<string, string> }).__AERIS_MODELS__ =
  byName(models, ".glb");

const previewByName = byName(previews, ".webp");
for (const style of MAP_STYLES) {
  const name = style.previewUrl?.slice("/map-previews/".length, -".webp".length);
  if (name && previewByName[name]) style.previewUrl = previewByName[name];
}

document.head.append(
  Object.assign(document.createElement("link"), { rel: "icon", href: icon }),
);
