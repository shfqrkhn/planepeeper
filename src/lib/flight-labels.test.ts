import assert from "node:assert/strict";
import test from "node:test";

import { flightLabels, formatBoardCallsign } from "./flight-labels";

test("flightLabels shows the ticket number beside the radio callsign", () => {
  assert.deepEqual(flightLabels("ACA123"), {
    ticket: "AC123",
    radio: "ACA123",
    primary: "AC123",
    secondary: "ACA123",
  });
});

test("flightLabels keeps a callsign that has no ticket form", () => {
  assert.equal(flightLabels("N202TS").primary, "N202TS");
  assert.equal(flightLabels("N202TS").secondary, null);
  assert.equal(flightLabels(null).primary, "N/A");
});

test("formatBoardCallsign joins ticket and radio when they differ", () => {
  assert.equal(formatBoardCallsign("ACA123"), "AC123 · ACA123");
  assert.equal(formatBoardCallsign("TST101"), "TST101");
});
