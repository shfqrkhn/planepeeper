type LabelMap = {
  getStyle: () => { layers?: { id: string; type: string }[] } | undefined;
  setLayoutProperty: (id: string, name: string, value: string) => void;
};

/** Hide or restore place and road names so aircraft stay readable on a quiet map. */
export function hideMapLabels(map: LabelMap, hide = true): void {
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type === "symbol") {
      map.setLayoutProperty(layer.id, "visibility", hide ? "none" : "visible");
    }
  }
}
