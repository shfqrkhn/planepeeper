import assert from "node:assert/strict";
import test from "node:test";
import { quietWithoutStyle } from "./lost-map";

// What MapLibre does on a lost context: the style goes, the methods stay.
function fakeMap() {
  const map = {
    style: { getSource: (id: string) => `source ${id}`, getLayer: (id: string) => `layer ${id}` } as null | {
      getSource: (id: string) => string;
      getLayer: (id: string) => string;
    },
    getSource(id: string): unknown {
      return this.style!.getSource(id);
    },
    getLayer(id: string): unknown {
      return this.style!.getLayer(id);
    },
  };
  return map;
}

test("a map without its graphics answers 'nothing there' instead of throwing", () => {
  const map = fakeMap();
  quietWithoutStyle(map);
  assert.equal(map.getSource("a"), "source a");
  assert.equal(map.getLayer("b"), "layer b");
  map.style = null;
  assert.equal(map.getSource("a"), undefined);
  assert.equal(map.getLayer("b"), undefined);
});
