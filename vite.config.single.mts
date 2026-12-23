import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const path = (p: string) => normalizePath(fileURLToPath(new URL(p, import.meta.url)));
const bare = (id: string) => normalizePath(id).replace(/\.tsx?$/, "");

/** Modules that need a server, and the browser-only ones that stand in. */
const SWAPS: Record<string, string> = {
  "src/lib/flight-api-client": "src/single/flight-api-client.ts",
  "src/lib/airline-logos": "src/single/stubs/airline-logos.ts",
  "src/lib/trails/source/readsb-direct-client":
    "src/single/stubs/readsb-direct-client.ts",
  "src/components/ui/provider-panel": "src/single/stubs/provider-panel.tsx",
  "src/components/ui/atc-panel": "src/single/stubs/atc-panel.tsx",
  "src/components/ui/airport-info-card/atc-frequencies":
    "src/single/stubs/atc-frequencies.tsx",
};

function swapModules(): Plugin {
  const swaps = new Map(
    Object.entries(SWAPS).map(([from, to]) => [path(from), path(to)]),
  );
  return {
    name: "aeris-single-swaps",
    enforce: "pre",
    async resolveId(source, importer, options) {
      const found = await this.resolve(source, importer, {
        ...options,
        skipSelf: true,
      });
      return (found && swaps.get(bare(found.id))) || null;
    },
  };
}

export default defineConfig({
  root: path("src/single"),
  base: "./",
  publicDir: false,
  assetsInclude: ["**/*.glb"],
  plugins: [swapModules(), react(), viteSingleFile()],
  define: {
    "process.env.NEXT_PUBLIC_SINGLE": JSON.stringify("1"),
    __SOURCE_URL__: JSON.stringify(
      process.env.AERIS_SOURCE_URL ?? "https://github.com/kewonit/aeris",
    ),
  },
  resolve: {
    alias: {
      "@": path("src"),
      "next/dynamic": path("src/single/shims/dynamic.tsx"),
      "next/image": path("src/single/shims/image.tsx"),
      "@wrksz/themes/client": path("src/single/shims/themes.tsx"),
    },
  },
  css: { postcss: path(".") },
  build: {
    outDir: path("dist"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 20_000,
  },
});
