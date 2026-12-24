import assert from "node:assert/strict";
import { test } from "node:test";
import { drizzleDivaUrl } from "./weather-link";

const sfo = { name: "San Francisco International Airport", iata: "SFO", country: "US", lat: 37.6188, lng: -122.375 };
const BASE = "https://shfqrkhn.github.io/apps/drizzlediva-weather/";

test("the weather link names the airport and only public facts about it", () => {
  const url = new URL(drizzleDivaUrl(sfo));
  assert.equal(url.origin + url.pathname, BASE);
  assert.equal(url.search, "");
  const part = new URLSearchParams(url.hash.slice(1));
  assert.deepEqual([...part], [
    ["at", "37.6188,-122.375"],
    ["name", "San Francisco International Airport"],
    ["cc", "US"],
    ["iata", "SFO"],
  ]);
});

test("a name with separators stays one value; missing codes are left out", () => {
  const url = new URL(drizzleDivaUrl({ ...sfo, name: "A & B #1 = c", iata: "", country: "" }));
  const part = new URLSearchParams(url.hash.slice(1));
  assert.equal(part.get("name"), "A & B #1 = c");
  assert.deepEqual([...part.keys()], ["at", "name"]);
  assert.ok(!url.hash.includes("+"), "spaces go as %20, which any decoder reads");
});
