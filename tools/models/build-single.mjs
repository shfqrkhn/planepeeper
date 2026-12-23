// Makes the aircraft models in public/models/aircraft. Run by hand:
//   npm ci --ignore-scripts
//   node build-single.mjs <tar1090 checkout> <amvlab/aircraft-models checkout>
// Sources, at the commits the models were made from:
//   github.com/wiedehopf/tar1090      dee77cdc  GPL v2 or later (top-view shapes)
//   github.com/amvlab/aircraft-models 91d835e8  CC BY 4.0 (airliners)
import { readFileSync } from "node:fs";
import { join as path } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { flatten, join, prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import { ExtrudeGeometry } from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";

const [tar1090, amvlab] = process.argv.slice(2);
if (!amvlab) throw new Error("usage: build-single.mjs <tar1090> <aircraft-models>");
const out = fileURLToPath(new URL("../../public/models/aircraft/", import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const AIRLINERS = {
  narrowbody: "A320",
  b737: "B737",
  "widebody-2eng": "A350",
  "widebody-4eng": "A380",
};
const SHAPES = {
  "regional-jet": "jet_swept",
  turboprop: "twin_large",
  bizjet: "jet_nonswept",
  "light-prop": "cessna",
  helicopter: "helicopter",
  glider: "glider",
  fighter: "hi_perf",
  drone: "uav",
};

// Positions only: the map shades each face by its own direction, as upstream's models did.
/** The one look every model has: plain white, tinted by the app. */
function white(document) {
  return document
    .createMaterial("white")
    .setBaseColorFactor([1, 1, 1, 1])
    .setMetallicFactor(0)
    .setDoubleSided(true);
}

// The path text is read out of tar1090's script; nothing in it is run.
const markers = readFileSync(path(tar1090, "html/markers.js"), "utf8").replace(/\r/g, "");
function outline(name) {
  const block = markers.split(`\n    '${name}': {\n`)[1]?.split("\n    },")[0];
  const found = block?.match(/\bpath\s*:\s*(['"])([^'"]+)\1/);
  if (!found) throw new Error(`no shape ${name}`);
  return found[2];
}

/** SVGLoader wants a browser's XML reader; one path element is all it sees. */
function shapesOf(d) {
  const element = (nodeName, attributes, childNodes = []) => ({
    nodeType: 1,
    nodeName,
    childNodes,
    getAttribute: (key) => attributes[key] ?? null,
    hasAttribute: (key) => key in attributes,
  });
  globalThis.DOMParser = class {
    parseFromString() {
      return { documentElement: element("svg", {}, [element("path", { d })]) };
    }
  };
  return new SVGLoader().parse("").paths.flatMap((p) => SVGLoader.createShapes(p));
}

/** A top view with a little thickness, lying flat with its nose along -Z. */
function fromShape(name) {
  const shapes = shapesOf(outline(name));
  const flat = new ExtrudeGeometry(shapes, { depth: 0, bevelEnabled: false, curveSegments: 4 });
  flat.computeBoundingBox();
  const { min, max } = flat.boundingBox;
  const extent = Math.max(max.x - min.x, max.y - min.y);
  const solid = new ExtrudeGeometry(shapes, {
    depth: extent * 0.06,
    bevelEnabled: false,
    curveSegments: 4,
  });
  solid.translate(-(min.x + max.x) / 2, -(min.y + max.y) / 2, -extent * 0.03);
  solid.scale(1 / extent, 1 / extent, 1 / extent);
  solid.rotateX(Math.PI / 2);

  const document = new Document();
  const buffer = document.createBuffer();
  const attribute = (source) =>
    document.createAccessor().setType("VEC3").setArray(new Float32Array(source.array)).setBuffer(buffer);
  const primitive = document
    .createPrimitive()
    .setAttribute("POSITION", attribute(solid.getAttribute("position")))
    .setMaterial(white(document));
  const node = document.createNode(name).setMesh(document.createMesh(name).addPrimitive(primitive));
  document.getRoot().setDefaultScene(document.createScene().addChild(node));
  return document;
}

async function fromAirliner(name) {
  const document = await io.read(path(amvlab, "models", `${name}_nologo.glb`));
  const material = white(document);
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      for (const semantic of primitive.listSemantics()) {
        if (semantic !== "POSITION") primitive.setAttribute(semantic, null);
      }
      primitive.setMaterial(material);
    }
  }
  await document.transform(flatten(), join({ keepNamed: false }), weld());
  const before = triangles(document);
  await document.transform(
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.5, error: 0.005 }),
    prune(),
  );
  console.log(name, "triangles", before, "->", triangles(document));
  noseForward(document);
  return document;
}

const primitives = (document) =>
  document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
const triangles = (document) =>
  primitives(document).reduce((sum, p) => sum + (p.getIndices() ?? p.getAttribute("POSITION")).getCount() / 3, 0);

/** Turns a model by quarter turns until its tail fin, its highest part, is along +Z. */
function noseForward(document) {
  const points = [];
  for (const node of document.getRoot().listNodes()) {
    const matrix = node.getWorldMatrix();
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute("POSITION");
      for (let i = 0; i < position.getCount(); i++) {
        const [x, y, z] = position.getElement(i, []);
        points.push([0, 1, 2].map((r) => matrix[r] * x + matrix[4 + r] * y + matrix[8 + r] * z + matrix[12 + r]));
      }
    }
  }
  const middle = (axis) => {
    const all = points.map((p) => p[axis]);
    return (all.reduce((a, b) => Math.min(a, b)) + all.reduce((a, b) => Math.max(a, b))) / 2;
  };
  const top = points.map((p) => p[1]).reduce((a, b) => Math.max(a, b));
  const bottom = points.map((p) => p[1]).reduce((a, b) => Math.min(a, b));
  const fin = points.filter((p) => p[1] > top - (top - bottom) * 0.1);
  const [dx, dz] = [0, 2].map((axis) => fin.reduce((sum, p) => sum + p[axis], 0) / fin.length - middle(axis));
  // The turn about Y that carries the tail's direction onto +Z.
  const angle = Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? 0 : Math.PI) : dx > 0 ? -Math.PI / 2 : Math.PI / 2;
  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0];
  const turn = document.createNode("nose").setRotation([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]);
  for (const child of scene.listChildren()) turn.addChild(child);
  scene.addChild(turn);
}

await MeshoptSimplifier.ready;
for (const [file, name] of Object.entries(AIRLINERS)) {
  await io.write(path(out, `${file}.glb`), await fromAirliner(name));
}
for (const [file, name] of Object.entries(SHAPES)) {
  const document = fromShape(name);
  await document.transform(weld());
  await io.write(path(out, `${file}.glb`), document);
}
