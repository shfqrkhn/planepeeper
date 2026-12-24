// The page's content policy. Only these hosts may be asked for anything.
import { createHash } from "node:crypto";

const HOSTS = [
  // aircraft
  "https://api.freeflightmap.com",
  "https://avioadsb.org",
  // maps: CARTO, the backup, terrain and radar
  "https://basemaps.cartocdn.com",
  "https://tiles.basemaps.cartocdn.com",
  "https://tiles-a.basemaps.cartocdn.com",
  "https://tiles-b.basemaps.cartocdn.com",
  "https://tiles-c.basemaps.cartocdn.com",
  "https://tiles-d.basemaps.cartocdn.com",
  "https://tiles.openfreemap.org",
  "https://s3.amazonaws.com/elevation-tiles-prod/",
  "https://api.rainviewer.com",
  "https://tilecache.rainviewer.com",
  // routes and place search
  "https://api.adsbdb.com",
  "https://raw.githubusercontent.com/vradarserver/standing-data/main/",
  "https://nominatim.openstreetmap.org",
];

const sha256 = (text) =>
  `'sha256-${createHash("sha256").update(text.replace(/\r\n?/g, "\n")).digest("base64")}'`;

/** The policy for a page whose inline script tags are `scripts`. */
export function policy(scripts) {
  const hashes = scripts.map((tag) =>
    sha256(tag.slice(tag.indexOf(">") + 1, tag.lastIndexOf("</script>"))),
  );
  const hosts = HOSTS.join(" ");
  return [
    "default-src 'none'",
    `script-src ${hashes.join(" ")}`,
    // Opened from disk, the map has to start its worker from a data: URL.
    "worker-src blob: data:",
    // React and the map set style attributes.
    "style-src 'unsafe-inline'",
    `img-src data: blob: ${hosts}`,
    "font-src data:",
    `connect-src data: blob: ${hosts}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}
