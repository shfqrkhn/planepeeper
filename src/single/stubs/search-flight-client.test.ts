import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { searchNote } from "./search-flight-client";

describe("search notice", () => {
  it("says what search covers when there is no backup feed", () => {
    assert.match(searchNote({ backupEnabled: false }, null)!, /on screen, aircraft addresses and tail numbers/);
  });
  it("says hours to reset, and nothing when the feed can be asked", () => {
    assert.match(searchNote({ backupEnabled: true }, { spent: true, until: 7_200_000 }, 0)!, /More in 2 hours/);
    assert.equal(searchNote({ backupEnabled: true }, null), null);
  });
});
