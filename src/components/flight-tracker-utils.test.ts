import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_CITY,
  parseAtParam,
  canonicalizeCityQuery,
  resolveInitialAirportIata,
  resolveInitialCall,
  resolveInitialCity,
  resolveInitialHex,
  syncCallToUrl,
  syncCityToUrl,
  syncFpvToUrl,
  syncHexToUrl,
} from "./flight-tracker-utils";

function setWindowLocation(pathname: string, search = "") {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: {
        pathname,
        search,
      },
    },
  });
}

test("resolveInitialCity re-parses location changes and still supports legacy aliases", () => {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );

  try {
    setWindowLocation("/city/nyc");
    const aliasCity = resolveInitialCity();
    assert.equal(aliasCity.id, "nyc");
    assert.equal(aliasCity.iata, "JFK");

    setWindowLocation("/");
    const defaultCity = resolveInitialCity();
    assert.equal(defaultCity.id, DEFAULT_CITY.id);

    setWindowLocation("/", "?city=bom");
    const legacyQueryCity = resolveInitialCity();
    assert.equal(legacyQueryCity.id, "bom");
    assert.equal(legacyQueryCity.iata, "BOM");
  } finally {
    if (originalWindowDescriptor) {
      Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});

test("syncCityToUrl uses the canonical city route for the default city", () => {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );

  let replacedUrl = "";

  try {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        location: {
          href: "https://aeris.edbn.me/city/jfk?fpv=abc123",
        },
        history: {
          replaceState: (_state: unknown, _title: string, url: string) => {
            replacedUrl = url;
          },
        },
      },
    });

    syncCityToUrl(DEFAULT_CITY);

    assert.equal(replacedUrl, "/city/sfo");
  } finally {
    if (originalWindowDescriptor) {
      Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});

test("resolveInitialCity accepts ICAO and a saved place", () => {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );

  try {
    setWindowLocation("/", "?city=cyyz");
    const pearson = resolveInitialCity();
    assert.equal(pearson.iata, "YYZ");

    setWindowLocation("/", "?at=43.65320,-79.38320");
    const place = resolveInitialCity();
    assert.equal(place.iata, "");
    assert.deepEqual(place.coordinates, [-79.3832, 43.6532]);
    assert.equal(parseAtParam("43.65320,-79.38320")?.id, "at-43.6532,-79.3832");
  } finally {
    if (originalWindowDescriptor) {
      Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});

test("single-file URLs keep the airport and write hex, place, and call", () => {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );
  const originalSingle = process.env.NEXT_PUBLIC_SINGLE;
  process.env.NEXT_PUBLIC_SINGLE = "1";

  let replacedUrl = "";
  const location = {
    href: "https://example.test/planepeeper/?city=yyz",
    pathname: "/planepeeper/",
    search: "?city=yyz",
  };

  try {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        location,
        history: {
          replaceState: (_state: unknown, _title: string, url: string) => {
            replacedUrl = url;
            const next = new URL(url, "https://example.test");
            location.href = next.href;
            location.pathname = next.pathname;
            location.search = next.search;
          },
        },
      },
    });

    syncHexToUrl("C07C4A");
    assert.equal(replacedUrl, "/planepeeper/?city=yyz&hex=c07c4a");

    syncCallToUrl("ac123");
    assert.equal(replacedUrl, "/planepeeper/?city=yyz&call=AC123");

    location.href = "https://example.test/planepeeper/?city=yyz";
    location.search = "?city=yyz";
    syncCityToUrl({
      id: "at-43.65,-79.38",
      name: "Saved place",
      country: "",
      iata: "",
      coordinates: [-79.38, 43.65],
      radius: 2.49,
    });
    assert.equal(
      new URL(replacedUrl, "https://example.test").searchParams.get("at"),
      "43.65000,-79.38000",
    );

    location.search = "?hex=c07c4a";
    assert.equal(resolveInitialHex(), "c07c4a");
    location.search = "?call=AC123";
    assert.equal(resolveInitialCall(), "AC123");
    location.search = "?fpv=c07c4a&hex=aaaaaa";
    assert.equal(resolveInitialHex(), null);

    location.href = "https://example.test/planepeeper/?city=cyyz";
    location.pathname = "/planepeeper/";
    location.search = "?city=cyyz";
    canonicalizeCityQuery();
    assert.equal(replacedUrl, "/planepeeper/?city=yyz");

    location.search = "?city=yyz";
    assert.equal(resolveInitialAirportIata(), "YYZ");
    location.search = "?city=yyz&hex=c07c4a";
    assert.equal(resolveInitialAirportIata(), null);
    location.search = "";
    assert.equal(resolveInitialAirportIata(), null);

    location.href = "https://example.test/planepeeper/";
    location.pathname = "/planepeeper/";
    location.search = "";
    syncFpvToUrl(null, DEFAULT_CITY);
    assert.equal(replacedUrl, "/planepeeper/");
  } finally {
    process.env.NEXT_PUBLIC_SINGLE = originalSingle;
    if (originalWindowDescriptor) {
      Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});
