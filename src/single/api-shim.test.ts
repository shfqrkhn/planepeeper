import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { installApiShim } from "./api-shim";

const realFetch = globalThis.fetch;
let network: string[] = [];

beforeEach(() => {
  network = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    network.push(String(input));
    return new Response("[]", {
      status: String(input).includes("raw.githubusercontent") ? 404 : 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  installApiShim();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("single-file API shim", () => {
  it("sends place search to Nominatim", async () => {
    await fetch("/api/geocode?q=S%C3%A3o%20Paulo");
    assert.equal(
      network[0],
      "https://nominatim.openstreetmap.org/search?q=S%C3%A3o+Paulo&format=jsonv2&limit=10&addressdetails=1",
    );
  });

  it("answers server-only routes and data without the network", async () => {
    for (const url of [
      "/api/aircraft-photos?hex=4ca123",
      "/api/weather/metar?icao=EGLL",
      "/api/flights/trace?hex=4ca123",
      "/data/aviation/aircraft/index.json",
      "https://hexdb.io/api/v1/route/icao/RYR1",
      "https://opensky-network.org/api/routes?callsign=RYR1",
    ]) {
      assert.equal((await fetch(url)).status, 404, url);
    }
    assert.deepEqual(network, []);
  });

  it("answers an unknown route with 404", async () => {
    const response = await fetch("/api/routes?callsign=ZZZ999");
    assert.equal(response.status, 404);
  });

  it("rejects a route lookup without a callsign", async () => {
    assert.equal((await fetch("/api/routes")).status, 400);
  });

  it("passes other requests through", async () => {
    await fetch("https://api.rainviewer.com/public/weather-maps.json");
    assert.deepEqual(network, [
      "https://api.rainviewer.com/public/weather-maps.json",
    ]);
  });
});
