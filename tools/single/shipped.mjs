// The npm packages whose code is in the built file, read from the bundler.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";

export async function shippedPackages(root) {
  const ids = new Set();
  await build({
    configFile: join(root, "vite.config.single.mts"),
    logLevel: "error",
    build: { write: false },
    plugins: [
      {
        name: "list-modules",
        generateBundle(_options, bundle) {
          for (const item of Object.values(bundle)) {
            for (const id of item.moduleIds ?? []) ids.add(id);
            for (const id of item.originalFileNames ?? []) ids.add(join(root, "src/single", id));
          }
        },
        transform(_code, id) {
          // Style sheets and fonts are inlined and not listed as modules.
          if (/\.css($|\?)/.test(id)) ids.add(id);
          return null;
        },
      },
    ],
  });
  return packagesFrom(ids);
}

/** The npm packages the given module paths belong to. */
export function packagesFrom(ids) {
  const found = new Map();
  for (const id of ids) {
    const path = id.replaceAll("\\", "/").split("?")[0];
    const at = path.lastIndexOf("/node_modules/");
    if (at < 0) continue;
    const parts = path.slice(at + 14).split("/");
    const name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
    const home = `${path.slice(0, at + 14)}${name}`;
    const manifest = join(home, "package.json");
    if (!existsSync(manifest)) continue;
    const { version, license } = JSON.parse(readFileSync(manifest, "utf8"));
    found.set(`${name}@${version}`, { name, version, license, home });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
