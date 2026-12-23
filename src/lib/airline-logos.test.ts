import assert from "node:assert/strict";
import test from "node:test";

import { airlineLogoCandidates } from "./airline-logos";

test("Korean Air prefers the bundled PNG before probing SVG", () => {
  assert.deepEqual(airlineLogoCandidates("Korean Air", "KAL208").slice(0, 2), [
    "/airline-logos/korean-air.png",
    "/airline-logos/korean-air.svg",
  ]);
});

test("the single file ships no logo files, so it names none", () => {
  const before = process.env.NEXT_PUBLIC_SINGLE;
  process.env.NEXT_PUBLIC_SINGLE = "1";
  try {
    assert.deepEqual(airlineLogoCandidates("Korean Air", "KAL208"), []);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_SINGLE;
    else process.env.NEXT_PUBLIC_SINGLE = before;
  }
});
