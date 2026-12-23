// Fails when a package that really ends up in the single file has a high or
// critical advisory. Asks osv-scanner about exactly those packages.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { shippedPackages } from "./shipped.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const packages = await shippedPackages(root);
const dir = mkdtempSync(join(tmpdir(), "shipped-"));
const list = join(dir, "osv-scanner.json");
writeFileSync(
  list,
  JSON.stringify({
    results: [
      {
        packages: packages.map(({ name, version }) => ({
          package: { name, version, ecosystem: "npm" },
        })),
      },
    ],
  }),
);
const run = spawnSync(
  "osv-scanner",
  ["scan", "source", "--format", "json", "-L", `osv-scanner:${list}`],
  { encoding: "utf8", maxBuffer: 1 << 26 },
);
rmSync(dir, { recursive: true, force: true });
// 0: nothing found; 1: something found. Anything else is not an answer.
if (run.status !== 0 && run.status !== 1) {
  console.error(run.error?.message ?? run.stderr);
  process.exit(2);
}
const found = [];
for (const result of JSON.parse(run.stdout).results ?? []) {
  for (const entry of result.packages ?? []) {
    for (const group of entry.groups ?? []) {
      const score = Number(group.max_severity || NaN);
      const label = `${entry.package.name}@${entry.package.version} ${group.ids.join(",")}`;
      // An advisory with no score is treated as high.
      if (Number.isNaN(score) || score >= 7) found.push(`${label} (${group.max_severity || "no score"})`);
      else console.log(`note: ${label} (${score})`);
    }
  }
}
console.log(`${packages.length} packages in the file`);
if (found.length) {
  console.error(`High or critical:\n${found.join("\n")}`);
  process.exit(1);
}
