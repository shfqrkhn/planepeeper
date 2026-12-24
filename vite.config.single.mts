import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { policy } from "./tools/single/csp.mjs";
import { notices } from "./tools/single/notices.mjs";

const { singleVersion } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
const path = (p: string) => normalizePath(fileURLToPath(new URL(p, import.meta.url)));
const bare = (id: string) => normalizePath(id).replace(/\.tsx?$/, "");

/** Modules that need a server, and the browser-only ones that stand in. */
const SWAPS: Record<string, string> = {
  "src/lib/flight-api-client": "src/single/flight-api-client.ts",
  "src/lib/airline-logos": "src/single/stubs/airline-logos.ts",
  "src/lib/maplibre-worker": "src/single/stubs/maplibre-worker.ts",
  "src/lib/atc-feeds": "src/single/stubs/atc-feeds.ts",
  "src/lib/trails/source/readsb-direct-client":
    "src/single/stubs/readsb-direct-client.ts",
  "src/components/ui/provider-panel": "src/single/stubs/provider-panel.tsx",
  "src/components/ui/about": "src/single/stubs/about.tsx",
  "src/components/ui/feed-credit": "src/single/stubs/feed-credit.tsx",
  "src/components/ui/feed-notice": "src/single/stubs/feed-notice.tsx",
  "src/lib/search-flight-client": "src/single/stubs/search-flight-client.ts",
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

/** The inlined code and styles go after the page's own text, so the loading
 * line shows while the rest of the file is still arriving. */
function textFirst(): Plugin {
  return {
    name: "aeris-single-text-first",
    enforce: "post",
    // After the plugin that inlines everything.
    generateBundle: { order: "post", handler(_options, bundle) {
      const page = bundle["index.html"];
      if (page?.type !== "asset") return;
      let html = String(page.source);
      // The code itself mentions "</head>"; the page's own is the last one.
      const end = html.lastIndexOf("</head>");
      const moved: string[] = [];
      // Styles first, so nothing is drawn unstyled. The small one for the
      // loading line stays in the head.
      for (const [open, close] of [
        ["<style rel=", "</style>"],
        ['<script type="module"', "</script>"],
      ]) {
        const from = html.indexOf(open);
        if (from < 0 || from > end) this.error(`no ${open} in the head`);
        const to = html.indexOf(close, from) + close.length;
        moved.push(html.slice(from, to));
        html = html.slice(0, from) + html.slice(to);
      }
      const at = html.lastIndexOf("</body>");
      html = html.slice(0, at) + moved.join("\n") + "\n" + html.slice(at);
      // The policy names the script by its hash, so it is written last.
      const charset = '<meta charset="utf-8" />';
      if (!html.includes(charset)) this.error("no charset in the head");
      const scripts = moved.filter((tag) => tag.startsWith("<script"));
      page.source = html.replace(charset, () =>
        `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy(scripts)}" />`,
      );
    } },
  };
}

export default defineConfig({
  root: path("src/single"),
  base: "./",
  publicDir: false,
  assetsInclude: ["**/*.glb"],
  plugins: [swapModules(), react(), viteSingleFile(), textFirst(), notices(path("."))],
  define: {
    "process.env.NEXT_PUBLIC_SINGLE": JSON.stringify("1"),
    // "off" builds the page without the backup feed.
    "process.env.AERIS_SINGLE_BACKUP": JSON.stringify(
      process.env.AERIS_SINGLE_BACKUP ?? "on",
    ),
    __VERSION__: JSON.stringify(singleVersion),
    __SOURCE_URL__: JSON.stringify(
      process.env.AERIS_SOURCE_URL ?? "https://github.com/kewonit/aeris",
    ),
  },
  resolve: {
    alias: {
      "@": path("src"),
      "meshoptimizer/decoder": path("src/single/stubs/meshopt.ts"),
      "next/dynamic": path("src/single/shims/dynamic.tsx"),
      "next/image": path("src/single/shims/image.tsx"),
      "@wrksz/themes/client": path("src/single/shims/themes.tsx"),
    },
  },
  css: { postcss: path(".") },
  build: {
    outDir: path("dist"),
    emptyOutDir: true,
    minify: "esbuild",
    chunkSizeWarningLimit: 20_000,
  },
});
