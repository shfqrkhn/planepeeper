import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { searchedCentre } from "./searched-centre";

const craft = { icao24: "a00001", latitude: 51, longitude: 1 };

describe("where to ask round a searched aircraft", () => {
  it("is where it is now, else where it was last heard", () => {
    const first = searchedCentre("trk-a00001", [craft], null);
    assert.deepEqual(first, { id: "trk-a00001", lat: 51, lon: 1 });
    assert.deepEqual(searchedCentre("trk-a00001", [], first), first);
  });
  it("is nothing for a city, or for another aircraft's old position", () => {
    const kept = { id: "trk-a00001", lat: 51, lon: 1 };
    assert.equal(searchedCentre("lhr", [craft], kept), null);
    assert.equal(searchedCentre("trk-b00002", [craft], kept), null);
  });
});
