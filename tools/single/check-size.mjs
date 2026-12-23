// The one file stays small enough for a phone, and declares its text encoding
// early enough for a browser to see it.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT = { raw: 7_500_000, gzip: 2_400_000 };
const file = readFileSync(new URL("../../dist/index.html", import.meta.url));
const size = { raw: file.length, gzip: gzipSync(file, { level: 9 }).length };
console.log(`dist/index.html ${size.raw} bytes, ${size.gzip} gzip`);
const faults = Object.keys(LIMIT)
  .filter((k) => size[k] > LIMIT[k])
  .map((k) => `${k} is over ${LIMIT[k]}`);
if (!file.subarray(0, 1024).includes('<meta charset="utf-8"')) faults.push("no charset in the first 1024 bytes");
if (faults.length) {
  console.error(faults.join("\n"));
  process.exit(1);
}
