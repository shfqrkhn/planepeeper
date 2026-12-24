# PlanePeeper

PlanePeeper is an unofficial build of [Aeris](https://github.com/kewonit/aeris), the 3D flight tracker by
kewonit, packed into one HTML file for phones. The Aeris author does not run or endorse it.

## What differs from Aeris

Changed from Aeris since December 2026.

- One file, no server. It works from any static host or from disk, and needs a network for live data.
  It needs a browser from 2023 or later (iOS 16.4 or later on iPhone).
- Live positions come from [FreeFlightMap](https://freeflightmap.com) (no key needed), with
  [AvioADSB](https://avioadsb.org) as the backup (CC BY-NC 4.0).
- A "Hide private aircraft" setting, off at first. The main feed never sends aircraft whose owners asked to
  be hidden; the backup does, unless the setting is on.
- A visitor may enter their own free FreeFlightMap key for a view up to 250 nautical miles instead of 25.
  The page holds no key. A visitor's stays in their browser (IndexedDB, not `localStorage`) and is sent only
  to FreeFlightMap, in a header.
- An airport card links to its forecast in [DrizzleDiva](https://shfqrkhn.github.io/apps/drizzlediva-weather/).
- The address is the bookmark: `?city=yyz` (or ICAO `?city=cyyz`) opens that airport, `?at=43.65,-79.38` a saved place,
  `?hex=c07c4a` a selected aircraft, `?fpv=c07c4a` first person, and `?call=AC123` a flight-number search.
- A selected aircraft card can open its public status page on
  [FlightAware](https://www.flightaware.com). The map itself stays live ADS-B; delay minutes and gates stay on that page.
- No accounts, tracking, live radio, aircraft photos or airline logos. No weather forecast; the
  latest airport weather report is shown.
- Opening an aircraft looks up its route in
  [Virtual Radar Server standing data](https://github.com/vradarserver/standing-data) on GitHub and by
  callsign at [adsbdb](https://www.adsbdb.com).
- A content policy in the page lists every host it may reach.
- The maps are [OpenFreeMap](https://openfreemap.org) (no key). CARTO's free terms now ask for a key, and this page holds none.

## Build

Node 24.

    npm ci --ignore-scripts
    npx --no-install playwright install chromium webkit   # once, for the browser tests
    npm run build:single      # dist/index.html
    npm run test:e2e          # browser tests on the built file
    npm run release:check     # everything a release needs; writes dist/release.json

`release:check` also needs [osv-scanner](https://github.com/google/osv-scanner) on `PATH`.

`dist/release.json` holds the version, the file's SHA-256 and the packages in it. `AERIS_SOURCE_URL` sets the
source link the page shows; `AERIS_SINGLE_BACKUP=off` builds without the backup feed.

## Before you publish it

The backup feed's terms allow personal projects, education and research. If your page is something else,
build with `AERIS_SINGLE_BACKUP=off`. Never use the app for navigation or safety.

## Weekly check

`single-weekly.yml` asks each service once a week whether it is up and still answers browsers, and checks the
shipped packages for new flaws. It also opens one issue for each new Aeris version (read from its
`package.json`; merging stays by hand). A failure opens an issue (turn Issues on in the fork, and enable this workflow on its Actions page: a fork starts with schedules off). By hand:
`node tools/single/check-services.mjs`.

## Licence

AGPL-3.0, as Aeris. The page lists the notices of everything packed into it (About, then Licences).

## Versions

The number is the Aeris version the build started from, then our own count.

### 0.9.0-single.5

The public maps are OpenFreeMap, with no key. A live search miss is named before the usual-route lookup finishes.

### 0.9.0-single.4

The address keeps the airport or place while an aircraft is selected. `?hex=` reopens that aircraft, `?call=` repeats a flight-number search, and `?city=` opens the airport card. Ticket numbers sit beside radio callsigns. A phone Follow bar stays up, and a card stays if the aircraft drops off the feed. A live search miss can show the usual route and a FlightAware status link.

### 0.9.0-single.3

Keep the main map screen minimalist: move the Aeris credit out of the header and page title into About.

### 0.9.0-single.2

On a phone, "Fly to my location" is on the screen without opening the map controls. A link leads back to
Ōmnevum, the forecast link is at the top of each airport's card, and the weekly check reports a new Aeris.

### 0.9.0-single.1

PlanePeeper 2.0: built on Aeris 0.9.0, with its new motion along each aircraft's path, map engine and
controls. Each aircraft type now has its own real wingspan, drawn with our own shapes.

### 0.8.9-single.2

A visitor's own feed key for a wider view, and a link from each airport to its forecast.

### 0.8.9-single.1

First release: Aeris 0.8.9 as one file, laid out for phones, on keyless feeds, with plain messages when a
feed, the map or the radar fails.
