type Lookup = (id: string) => unknown;

/**
 * MapLibre drops its style along with lost graphics, so asking it for a source
 * or layer throws. Layers go on asking the old map until the new one replaces
 * it, and one throw takes the whole page down.
 */
export function quietWithoutStyle(map: object): void {
  const target = map as { style?: unknown; getSource: Lookup; getLayer: Lookup };
  for (const name of ["getSource", "getLayer"] as const) {
    const ask = target[name];
    target[name] = (id) => (target.style ? ask.call(target, id) : undefined);
  }
}
