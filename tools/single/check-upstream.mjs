// Opens one issue when Aeris moves to a new version. Aeris publishes no releases
// or tags, so the number in its package.json is the sign. Merging stays by hand.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const UPSTREAM = "https://raw.githubusercontent.com/kewonit/aeris/main/package.json";

/**
 * @param {string} ours the Aeris version this build started from
 * @param {(url: string, init: RequestInit) => Promise<Response>} [fetch]
 * @returns {Promise<string | null>} Aeris's version when it is newer than ours
 */
export async function newVersion(ours, fetch = globalThis.fetch) {
  const response = await fetch(UPSTREAM, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Aeris package.json: HTTP ${response.status}`);
  const { version } = await response.json();
  if (!/^\d+\.\d+\.\d+/.test(version)) throw new Error("Aeris package.json has no version");
  return version.localeCompare(ours, "en", { numeric: true }) > 0 ? version : null;
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });

async function main() {
  const ours = JSON.parse(readFileSync("package.json", "utf8")).version;
  const version = await newVersion(ours);
  if (!version) console.log(`Aeris has nothing newer than ${ours}.`);
  else {
    const title = `New Aeris version: ${version}`;
    // Closed issues count too: a version already dealt with is not raised again.
    const known = JSON.parse(gh("issue", "list", "--state", "all", "--limit", "200", "--json", "title"));
    if (known.some((issue) => issue.title === title)) console.log(`${title} (already raised)`);
    else {
      const body = `Aeris is at ${version}; this build started from ${ours}.\n\nhttps://github.com/kewonit/aeris/commits/main\n\nMerge by hand on a branch, then release as usual.`;
      console.log(gh("issue", "create", "--title", title, "--body", body));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
