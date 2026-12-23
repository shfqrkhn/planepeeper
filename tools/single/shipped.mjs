// The npm packages whose code is in the built file, read from the bundler.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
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
          for (const id of unseen(root)) ids.add(id);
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

/** Packed into the page without the bundler seeing it: Tailwind writes the CSS. */
export const unseen = (root) => [join(root, "node_modules/tailwindcss/index.css")];

// Ships as one built file with its own dependencies inside it.
const PREBUILT = "maplibre-gl";

function dependencyHome(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const home = join(dir, "node_modules", name);
    if (existsSync(join(home, "package.json"))) return home;
    if (dirname(dir) === dir) return null;
  }
}

/** The npm packages the given module paths belong to. */
export function packagesFrom(ids) {
  const found = new Map();
  const add = (name, home, inside) => {
    const manifest = join(home, "package.json");
    if (!existsSync(manifest)) return;
    const { version, license, dependencies = {} } = JSON.parse(readFileSync(manifest, "utf8"));
    const key = `${name}@${version}`;
    if (found.has(key)) return;
    found.set(key, { name, version, license, home });
    if (!inside && name !== PREBUILT) return;
    for (const dependency of Object.keys(dependencies)) {
      // Type declarations are not code.
      if (dependency.startsWith("@types/")) continue;
      const at = dependencyHome(home, dependency);
      if (at) add(dependency, at, true);
    }
  };
  for (const id of ids) {
    const path = id.replaceAll("\\", "/").split("?")[0];
    const at = path.lastIndexOf("/node_modules/");
    if (at < 0) continue;
    const parts = path.slice(at + 14).split("/");
    const name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
    add(name, `${path.slice(0, at + 14)}${name}`);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
