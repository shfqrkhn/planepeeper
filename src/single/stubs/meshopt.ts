// Our models are not meshopt-compressed, and the real decoder compiles
// WebAssembly as soon as it is loaded, which the page's policy refuses.
const refuse = (): never => {
  throw new Error("This build cannot read meshopt-compressed models");
};

export const MeshoptDecoder = {
  supported: false,
  ready: Promise.resolve(),
  decodeVertexBuffer: refuse,
  decodeIndexBuffer: refuse,
  decodeIndexSequence: refuse,
  decodeGltfBuffer: refuse,
};
