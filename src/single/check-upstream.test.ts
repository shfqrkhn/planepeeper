import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { newVersion } from "../../tools/single/check-upstream.mjs";

const upstream = (version: unknown, status = 200) => async () =>
  new Response(JSON.stringify({ version }), { status });

describe("weekly Aeris version check", () => {
  it("names a newer Aeris version", async () => {
    assert.equal(await newVersion("0.9.0", upstream("0.10.0")), "0.10.0");
    assert.equal(await newVersion("0.9.0", upstream("1.0.0")), "1.0.0");
  });

  it("is quiet for the same or an older version", async () => {
    assert.equal(await newVersion("0.9.0", upstream("0.9.0")), null);
    assert.equal(await newVersion("0.10.0", upstream("0.9.9")), null);
  });

  it("fails when the version cannot be read", async () => {
    await assert.rejects(newVersion("0.9.0", upstream("0.9.1", 404)), /404/);
    await assert.rejects(newVersion("0.9.0", upstream(undefined)), /version/);
  });
});
