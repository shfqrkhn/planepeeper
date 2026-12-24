import assert from "node:assert/strict";
import test from "node:test";

import { hideMapLabels } from "./hide-map-labels";
import { getAttributions, mapStylesFor } from "./map-styles";
import { openFreeMapLost } from "./basemap-fallback";

test("the public page's maps are OpenFreeMap, with the same style ids", () => {
  const styles = mapStylesFor(true);
  assert.deepEqual(
    styles.map((style) => style.id),
    ["dark", "dark-terrain", "dark-labels", "voyager", "voyager-labels"],
  );
  assert.equal(styles[0].style, "https://tiles.openfreemap.org/styles/dark");
  assert.equal(styles[3].style, "https://tiles.openfreemap.org/styles/positron");
  assert.ok(styles.every((style) => String(style.style).startsWith("https://tiles.openfreemap.org/styles/")));
  assert.equal(styles.find((style) => style.id === "dark")?.labels, false);
  assert.equal(styles.find((style) => style.id === "dark-labels")?.labels, true);
});

test("the Next build still lists the CARTO maps", () => {
  assert.match(String(mapStylesFor(false)[0].style), /cartocdn\.com/);
});

test("public maps credit OpenFreeMap, OpenMapTiles and OpenStreetMap", () => {
  const labels = (id: string) =>
    getAttributions(id, { publicMap: true }).map((entry) => entry.label);
  assert.deepEqual(labels("dark"), ["OpenFreeMap", "OpenMapTiles", "OpenStreetMap"]);
  assert.deepEqual(labels("dark-terrain"), [
    "OpenFreeMap",
    "OpenMapTiles",
    "OpenStreetMap",
    "AWS/Mapzen Terrain",
  ]);
});

test("OpenFreeMap is lost when its style cannot be read or it refuses", () => {
  assert.equal(openFreeMapLost({ url: "https://tiles.openfreemap.org/styles/dark", status: 0 }), true);
  assert.equal(openFreeMapLost({ url: "https://tiles.openfreemap.org/planet", status: 403 }), true);
  assert.equal(openFreeMapLost({ url: "https://tiles.openfreemap.org/planet/1/2/3.pbf", status: 0 }), false);
  assert.equal(openFreeMapLost({ url: "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json", status: 0 }), false);
});

test("no-label maps hide symbol layers and leave lines alone", () => {
  const hidden: string[] = [];
  hideMapLabels({
    getStyle: () => ({
      layers: [
        { id: "road", type: "line" },
        { id: "place_city", type: "symbol" },
        { id: "water_name", type: "symbol" },
      ],
    }),
    setLayoutProperty: (id, name, value) => {
      assert.equal(name, "visibility");
      assert.equal(value, "none");
      hidden.push(id);
    },
  });
  assert.deepEqual(hidden, ["place_city", "water_name"]);
});

test("labelled maps restore symbol layers", () => {
  const shown: string[] = [];
  hideMapLabels(
    {
      getStyle: () => ({
        layers: [
          { id: "road", type: "line" },
          { id: "place_city", type: "symbol" },
        ],
      }),
      setLayoutProperty: (id, name, value) => {
        assert.equal(name, "visibility");
        assert.equal(value, "visible");
        shown.push(id);
      },
    },
    false,
  );
  assert.deepEqual(shown, ["place_city"]);
});
