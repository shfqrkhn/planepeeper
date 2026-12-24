import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resetFeedsForTests, setHidePrivate } from "../flight-api-client";
import { clearFlightSearchCache, searchFlightsGlobal, searchNote } from "./search-flight-client";

const realFetch = globalThis.fetch;
let down = false;

beforeEach(() => {
  down = false;
  resetFeedsForTests();
  clearFlightSearchCache();
  globalThis.fetch = (async () => {
    if (down) throw new TypeError("Failed to fetch");
    const hit = { hex: "4ca201", flight: "EZY2", lat: 51.5, lon: -0.1, alt_baro: 3000, seen_pos: 1, dbFlags: 8 };
    return new Response(JSON.stringify({ ac: [hit], now: Date.now() }));
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setHidePrivate(false);
});

describe("kept answers", () => {
  it("are not used after hiding is turned on", { timeout: 60_000 }, async () => {
    assert.equal((await searchFlightsGlobal("EZY2")).length, 1);
    setHidePrivate(true);
    assert.equal((await searchFlightsGlobal("EZY2")).length, 0);
  });
  it("do not include a search the feed never answered", { timeout: 60_000 }, async () => {
    down = true;
    await assert.rejects(searchFlightsGlobal("EZY2"), { name: "Unanswered" });
    down = false;
    assert.equal((await searchFlightsGlobal("EZY2")).length, 1);
  });
});

describe("search notice", () => {
  it("says what search covers when there is no backup feed", () => {
    assert.match(searchNote({ backupEnabled: false }, null)!, /on screen, aircraft addresses and tail numbers/);
  });
  it("says hours to reset, and nothing when the feed can be asked", () => {
    assert.match(searchNote({ backupEnabled: true }, { spent: true, until: 7_200_000 }, 0)!, /More in 2 hours/);
    assert.equal(searchNote({ backupEnabled: true }, null), null);
  });
});

describe("tail numbers written without a hyphen", () => {
  for (const tail of ["JA801A", "JA8089", "HL7611"]) {
    it(`asks for ${tail} as a registration`, { timeout: 60_000 }, async () => {
      const asked: string[] = [];
      globalThis.fetch = (async (input: string) => {
        asked.push(String(input));
        return new Response(JSON.stringify({ aircraft: [], ac: [], now: Date.now() }));
      }) as typeof fetch;
      await searchFlightsGlobal(tail);
      assert.ok(asked.some((url) => url.includes(`registration=${tail}`)), asked.join(" "));
    });
  }
});
