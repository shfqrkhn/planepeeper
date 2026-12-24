import assert from "node:assert/strict";
import test from "node:test";

import { flightAwareIdent, flightAwareUrl } from "./status-link";

test("flightAwareIdent turns a ticket number into the ICAO callsign", () => {
  assert.equal(flightAwareIdent("AC123"), "ACA123");
  assert.equal(flightAwareIdent("aca123"), "ACA123");
  assert.equal(flightAwareIdent("  UA 456 "), "UAL456");
});

test("flightAwareUrl builds the public status page", () => {
  assert.equal(
    flightAwareUrl("AC123"),
    "https://www.flightaware.com/live/flight/ACA123",
  );
  assert.equal(flightAwareUrl(""), null);
  assert.equal(flightAwareUrl("123"), null);
});
