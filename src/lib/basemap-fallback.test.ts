import assert from "node:assert/strict";
import test from "node:test";

import { FALLBACK_STYLE, basemapFor, cartoLost } from "./basemap-fallback";
import { MAP_STYLES, getAttributions } from "./map-styles";

const carto = "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style";

test("CARTO is lost when its style cannot be read or it refuses", () => {
  assert.equal(cartoLost({ url: `${carto}/style.json`, status: 0 }), true);
  assert.equal(cartoLost({ url: "https://tiles.basemaps.cartocdn.com/a/1.mvt", status: 403 }), true);
  assert.equal(cartoLost({ url: "https://tiles.basemaps.cartocdn.com/a/1.mvt", status: 401 }), true);
});

test("one failed tile, another host or a plain error does not lose CARTO", () => {
  assert.equal(cartoLost({ url: "https://tiles.basemaps.cartocdn.com/a/1.mvt", status: 0 }), false);
  assert.equal(cartoLost({ url: "https://tilecache.rainviewer.com/x.png", status: 403 }), false);
  assert.equal(cartoLost({ url: "https://evil.example/?cartocdn.com/style.json", status: 0 }), false);
  assert.equal(cartoLost(new Error("boom")), false);
  assert.equal(cartoLost(undefined), false);
});

test("only CARTO maps are swapped for the backup", () => {
  assert.equal(basemapFor(`${carto}/style.json`, true), FALLBACK_STYLE);
  assert.equal(basemapFor(`${carto}/style.json`, false), `${carto}/style.json`);
  const own = { version: 8 };
  assert.equal(basemapFor(own, true), own);
});

test("the backup map carries its own credit", () => {
  const labels = (id: string, lost: boolean) =>
    getAttributions(id, { cartoLost: lost }).map((entry) => entry.label);
  const carto = MAP_STYLES[0].id;
  assert.deepEqual(labels(carto, true), ["OpenFreeMap", "OpenMapTiles", "OpenStreetMap", "MapLibre"]);
  assert.ok(labels(carto, false).includes("CARTO"));
});
