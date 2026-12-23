// Puts the notices of everything packed into the page inside the page.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { packagesFrom, unseen } from "./shipped.mjs";

const read = (file) => readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Some MIT packages ship no licence file; the text then comes from here. */
function statedLicence(home, license) {
  if (license !== "MIT") return "";
  const { author } = JSON.parse(read(join(home, "package.json")));
  const name = typeof author === "string" ? author : author?.name;
  return `MIT License\n\nCopyright (c) ${name ?? "the package authors"}\n\n${MIT}`;
}

/** The licence and notice files a package carries, as one text. */
function licenceText(home) {
  return readdirSync(home, { withFileTypes: true })
    .filter((f) => f.isFile() && /^(licen[cs]e|copying|notice)/i.test(f.name))
    .map((f) => read(join(home, f.name)))
    .sort()
    .join("\n\n");
}

export function notices(root) {
  const ids = new Set(unseen(root));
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
            text: licenceText(home) || statedLicence(home, license),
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
