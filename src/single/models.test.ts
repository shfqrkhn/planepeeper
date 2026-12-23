import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import {
  ALL_MODEL_KEYS,
  modelNoseTurn,
  resolveModelFileKey,
} from "../components/map/aircraft-model-mapping";

const file = (name: string) => resolve("public/models/aircraft", `${name}.glb`);
const files = [...new Set(ALL_MODEL_KEYS.map(resolveModelFileKey))];

/** The JSON chunk of a binary glTF file. */
function gltf(name: string) {
  const data = readFileSync(file(name));
  assert.equal(data.toString("latin1", 0, 4), "glTF", name);
  return JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
}

test("every model key has a model, and drones have their own", () => {
  for (const name of files) assert.ok(existsSync(file(name)), name);
  assert.equal(resolveModelFileKey("drone"), "drone");
});

test("models are indexed, plain white and small", () => {
  let total = 0;
  for (const name of files) {
    const json = gltf(name);
    for (const mesh of json.meshes) {
      for (const primitive of mesh.primitives) {
        assert.notEqual(primitive.indices, undefined, `${name} is indexed`);
        assert.deepEqual(Object.keys(primitive.attributes), ["POSITION"], name);
      }
    }
    assert.equal(json.materials.length, 1, `${name} has one material`);
    assert.equal(json.images, undefined, `${name} has no images`);
    assert.equal(json.extensionsRequired, undefined, `${name} needs no extension`);
    const size = statSync(file(name)).size;
    assert.ok(size <= 180_000, `${name} is ${size} bytes`);
    total += size;
  }
  assert.ok(total <= 700_000, `all models are ${total} bytes`);
});

test("every model is made with its nose the same way", () => {
  for (const key of ALL_MODEL_KEYS) assert.equal(modelNoseTurn(key), -90, key);
});
