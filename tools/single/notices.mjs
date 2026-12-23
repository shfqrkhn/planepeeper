// Puts the notices of everything packed into the page inside the page.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { packagesFrom } from "./shipped.mjs";

const read = (file) => readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();

/** The licence and notice files a package carries, as one text. */
function licenceText(home) {
  return readdirSync(home, { withFileTypes: true })
    .filter((f) => f.isFile() && /^(licen[cs]e|copying|notice)/i.test(f.name))
    .map((f) => read(join(home, f.name)))
    .sort()
    .join("\n\n");
}

export function notices(root) {
  const ids = new Set();
  return {
    name: "aeris-single-notices",
    enforce: "post",
    transform(_code, id) {
      // Style sheets and fonts are inlined and not listed as modules.
      if (/\.css($|\?)/.test(id)) ids.add(id);
      return null;
    },
    // Read here: once the page is inlined the chunk list is gone.
    renderChunk(_code, chunk) {
      for (const id of chunk.moduleIds) ids.add(id);
      return null;
    },
    // After the plugin that moves the code to the end of the page.
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const page = bundle["index.html"];
        if (page?.type !== "asset") return;
        const data = {
          packages: packagesFrom(ids).map(({ name, version, license, home }) => ({
            name,
            version,
            license,
            text: licenceText(home),
          })),
          agpl: read(join(root, "LICENSE")),
          gpl: read(join(root, "tools/single/licences/GPL-2.0.txt")),
        };
        const json = JSON.stringify(data).replaceAll("<", "\\u003c");
        const html = String(page.source);
        const at = html.lastIndexOf("</body>");
        page.source = `${html.slice(0, at)}<script type="application/json" id="licences">${json}</script>\n${html.slice(at)}`;
      },
    },
  };
}
