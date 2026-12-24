// Fails when a service the app leans on is down or no longer answers browsers.
// One request each. A spent allowance (429) still means the service is alive.
import { pathToFileURL } from "node:url";

export const SERVICES = [
  // Refuses GitHub's servers with 403 while serving visitors, so that says nothing.
  { name: "FreeFlightMap", url: "https://api.freeflightmap.com/v1/health", refusesServers: true },
  { name: "AvioADSB", url: "https://avioadsb.org/v1/point/51.47/-0.45/1", backup: true },
  { name: "OpenFreeMap", url: "https://tiles.openfreemap.org/styles/dark" },
  { name: "CARTO", url: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json" },
];

// Any web origin will do; the services answer all of them or none.
const ORIGIN = "https://example.github.io";

export function formatServiceSummary(faults, unverified = []) {
  if (faults.length) return faults.join("\n");
  if (unverified.length) {
    return `Checked services OK (unverified from this runner: ${unverified.join(", ")}).`;
  }
  return "All services answer browsers.";
}

/**
 * @param {(url: string, init: RequestInit) => Promise<Response>} [fetch]
 * @param {{ backup?: boolean, unverified?: string[] }} [options]
 * @returns {Promise<string[]>} one line for each service that is not usable
 */
export async function checkServices(fetch = globalThis.fetch, { backup = true, unverified = [] } = {}) {
  const faults = [];
  for (const service of SERVICES) {
    if (service.backup && !backup) continue;
    try {
      const response = await fetch(service.url, {
        headers: { origin: ORIGIN },
        signal: AbortSignal.timeout(20_000),
      });
      await response.body?.cancel();
      const allowed = response.headers.get("access-control-allow-origin");
      if (response.status === 429) continue;
      if (response.status === 403 && service.refusesServers) {
        unverified.push(`${service.name} (HTTP 403)`);
        console.log(`${service.name}: refused this machine (HTTP 403), not checked`);
        continue;
      }
      if (!response.ok) faults.push(`${service.name}: HTTP ${response.status}`);
      else if (allowed !== "*" && allowed !== ORIGIN) faults.push(`${service.name}: no longer open to browsers`);
    } catch (error) {
      faults.push(`${service.name}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return faults;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const unverified = [];
  checkServices(globalThis.fetch, {
    backup: process.env.AERIS_SINGLE_BACKUP !== "off",
    unverified,
  }).then((faults) => {
    console.log(formatServiceSummary(faults, unverified));
    process.exitCode = faults.length ? 1 : 0;
  });
}
