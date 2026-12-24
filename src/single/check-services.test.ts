import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SERVICES, checkServices, formatServiceSummary } from "../../tools/single/check-services.mjs";

const reply = (status: number, origin: string | null = "*") =>
  new Response(null, { status, headers: origin ? { "access-control-allow-origin": origin } : {} });

describe("weekly service check", () => {
  it("asks each service once, as a browser would", async () => {
    const asked: string[] = [];
    const faults = await checkServices(async (url: string, init: RequestInit) => {
      asked.push(url);
      assert.ok(new Headers(init.headers).get("origin"));
      return reply(200);
    });
    assert.deepEqual(faults, []);
    assert.deepEqual(asked, SERVICES.map((s) => s.url));
    assert.ok(asked[0].endsWith("/v1/health"));
  });

  it("counts a spent allowance as alive", async () => {
    assert.deepEqual(await checkServices(async () => reply(429, null)), []);
  });

  it("does not fail on the main feed refusing a server, which it does to GitHub", async () => {
    const faults = await checkServices(async (url: string) => reply(url.includes("freeflightmap") ? 403 : 200));
    assert.deepEqual(faults, []);
    const others = await checkServices(async (url: string) => reply(url.includes("freeflightmap") ? 200 : 403));
    assert.equal(others.length, SERVICES.length - 1);
  });

  it("names a service that is down, unreachable or closed to browsers", async () => {
    for (const [answer, word] of [
      [async () => reply(503), "503"],
      [async () => reply(200, null), "browsers"],
      [async () => Promise.reject(new Error("no route")), "no route"],
    ] as const) {
      const faults = await checkServices(answer);
      assert.equal(faults.length, SERVICES.length);
      assert.ok(faults[0].includes(SERVICES[0].name) && faults[0].includes(word), faults[0]);
    }
  });

  it("leaves the backup alone when the build leaves it out", async () => {
    const asked: string[] = [];
    await checkServices(async (url: string) => (asked.push(url), reply(200)), { backup: false });
    assert.ok(!asked.some((url) => url.includes("avioadsb")));
  });

  it("reports skipped 403 services in the summary instead of claiming all answered", async () => {
    const summary = formatServiceSummary([], ["FreeFlightMap (HTTP 403)"]);
    assert.ok(summary.includes("FreeFlightMap (HTTP 403)"), summary);
    assert.ok(!summary.includes("All services answer browsers"), summary);
    assert.equal(formatServiceSummary([], []), "All services answer browsers.");
  });
});
