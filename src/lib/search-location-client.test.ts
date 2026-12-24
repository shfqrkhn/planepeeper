import assert from "node:assert/strict";
import test from "node:test";

import { locationToCity, searchLocalLocations } from "./search-location-client";

test("locationToCity keeps a place from becoming a padded airport code", () => {
  const city = locationToCity({
    id: "nom-1",
    name: "Toronto",
    country: "Canada",
    countryCode: "CA",
    coordinates: [-79.38, 43.65],
    source: "place",
    code: "CA",
    displayName: "Toronto, Canada",
  });
  assert.equal(city.iata, "");
  assert.equal(city.name, "Toronto");
});

test("locationToCity keeps an airport IATA code", () => {
  const city = locationToCity({
    id: "apt-YYZ",
    name: "Toronto Pearson International Airport",
    country: "CA",
    countryCode: "CA",
    coordinates: [-79.63, 43.68],
    source: "airport",
    code: "YYZ",
    displayName: "Toronto Pearson",
  });
  assert.equal(city.iata, "YYZ");
});

test("searchLocalLocations finds a featured airport by ICAO", () => {
  const found = searchLocalLocations("ksfo");
  assert.equal(found.cities[0]?.code, "SFO");
});

test("searchLocalLocations finds Pearson by ICAO", () => {
  const found = searchLocalLocations("cyyz");
  assert.equal(found.airports[0]?.code, "YYZ");
});
