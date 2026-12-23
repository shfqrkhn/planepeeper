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
      "/api/weather/taf?icao=EGLL",
      "/api/flights/trace?hex=4ca123",
      "/data/aviation/aircraft/index.json",
      "https://hexdb.io/api/v1/route/icao/RYR1",
      "https://opensky-network.org/api/routes?callsign=RYR1",
    ]) {
      assert.equal((await fetch(url)).status, 404, url);
    }
    assert.deepEqual(network, []);
  });

  const report = {
    icao: "EGLL",
    available: true,
    observation: {
      raw: "METAR EGLL 231450Z 25014G24KT 9999 BKN008 12/08 Q1019",
      category: "MVFR",
      windDir: 250,
      windKt: 14,
      gustKt: 24,
      visibilityMi: 6,
      tempC: 12,
      clouds: [{ cover: "BKN", baseFt: 800 }],
    },
  };
  const answers = (status: number, body: unknown) => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      network.push(String(input));
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
    installApiShim();
  };
  const metar = () => fetch("/api/weather/metar?icao=egll");

  it("weather: turns the main feed's report into the card's shape", async () => {
    answers(200, report);
    assert.deepEqual(await (await metar()).json(), [
      {
        rawOb: report.observation.raw,
        fltcat: "MVFR",
        wdir: 250,
        wspd: 14,
        wgst: 24,
        visib: 6,
        temp: 12,
        // The card counts cloud height in hundreds of feet.
        clouds: [{ cover: "BKN", base: 8 }],
      },
    ]);
    assert.deepEqual(network, ["https://api.freeflightmap.com/v1/airports/EGLL/weather"]);
  });

  it("weather: asks once for an airport in ten minutes", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
    answers(200, report);
    await metar();
    assert.equal((await metar()).status, 200);
    assert.equal(network.length, 1);
    t.mock.timers.tick(10 * 60_000 + 1);
    await metar();
    assert.equal(network.length, 2);
  });

  it("weather: keeps a missing report, not a refusal", async () => {
    answers(200, { icao: "EGLL", available: false, observation: null });
    assert.equal((await metar()).status, 404);
    assert.equal((await metar()).status, 404);
    assert.equal(network.length, 1);
    answers(429, {});
    network = [];
    assert.equal((await metar()).status, 429);
    assert.equal((await metar()).status, 429);
    assert.equal(network.length, 2);
  });

  it("weather: rejects a code that is not an airport's", async () => {
    assert.equal((await fetch("/api/weather/metar?icao=../x")).status, 400);
    assert.deepEqual(network, []);
  });

  it("weather: drops fields of the wrong kind instead of passing them on", async () => {
    answers(200, {
      observation: { raw: {}, category: 1, windKt: "14", tempC: null, clouds: [{ baseFt: 800 }, { cover: "OVC", baseFt: "x" }] },
    });
    assert.deepEqual(await (await metar()).json(), [{ clouds: [{ cover: "OVC" }] }]);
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
