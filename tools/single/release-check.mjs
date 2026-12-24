// Fails unless the single file is fit to release: named and versioned, built
// the same way twice, free of known flaws and within size. Writes the file's
// hash and parts list to dist/release.json.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const run = (script) => execSync(`npm run --silent ${script}`, { cwd: root, stdio: "inherit" });
const build = () => {
  run("build:single");
  return read("dist/index.html");
};
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const faults = [];
const need = (ok, fault) => ok || faults.push(fault);

const { version: base, singleVersion: version = "" } = JSON.parse(read("package.json"));
need(version.startsWith(`${base}-single.`), `package.json singleVersion "${version}" does not start from ${base}`);
const tag = process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : "";
need(!tag || tag === version, `tag ${tag} is not version ${version}`);
need(read("README.md").split("\n").slice(0, 10).join("\n").includes("(README.single.md)"), "README.md does not link README.single.md at its top");
let notes = "";
try {
  notes = read("README.single.md");
} catch {
  faults.push("README.single.md is missing");
}
need(notes.includes("PlanePeeper") && notes.includes("unofficial build of"), "README.single.md does not name the app as an unofficial build");
need(notes.includes(version), `README.single.md has no notes for ${version}`);

const page = build();
need(sha256(page) === sha256(build()), "two builds of the same source differ");
need(page.includes("<title>PlanePeeper</title>"), "the page title is not PlanePeeper's");
need(page.includes("https://github.com/kewonit/aeris"), "the page does not credit Aeris in About");
need(page.includes(version), "the page does not show its version");
need(!page.includes("api.flyitalyadsb.com"), "the page still names a feed that needs a key");
const source = process.env.AERIS_SOURCE_URL;
need(!source || page.includes(source), "the page does not link this exact source");
if (!source) console.warn("warning: AERIS_SOURCE_URL is not set, so this file links only to upstream Aeris. Do not publish it.");

const notices = page.match(/<script type="application\/json" id="licences">(.*?)<\/script>/s);
need(notices, "the page carries no licence notices");
run("check:shipped");
run("check:size");

if (faults.length) {
  console.error(faults.join("\n"));
  process.exit(1);
}
const parts = JSON.parse(notices[1]).packages.map(({ name, version, license }) => ({ name, version, license }));
writeFileSync(
  new URL("../../dist/release.json", import.meta.url),
  `${JSON.stringify({ version, sha256: sha256(page), bytes: Buffer.byteLength(page), source: source ?? null, parts }, null, 2)}\n`,
);
console.log(`${version} sha256 ${sha256(page)}, ${parts.length} parts`);
