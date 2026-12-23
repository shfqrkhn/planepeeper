"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { MapRef } from "./map";

const RESTART_DELAY_MS = 300;

type View = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  /** The airport already flown to, so the new map does not fly there again. */
  cityId: string;
};

/**
 * Phones take a page's graphics memory away, and the map and aircraft stay
 * blank. Gives a new `epoch` to remount the map with, and the view to reopen.
 */
export function useGraphicsRestart(mapRef: RefObject<MapRef | null>, cityId: string) {
  const [restart, setRestart] = useState<{ epoch: number; view?: View }>({ epoch: 0 });
  const cityRef = useRef(cityId);
  useEffect(() => {
    cityRef.current = cityId;
  }, [cityId]);

  useEffect(() => {
    let timer: number | undefined;
    let waiting = false;

    const rebuild = () => {
      // A hidden page is often refused a new context, so wait to be seen.
      waiting = document.visibilityState === "hidden";
      if (waiting) return;
      const map = mapRef.current;
      const view = map && {
        center: map.getCenter().toArray() as [number, number],
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        cityId: cityRef.current,
      };
      setRestart((last) => ({ epoch: last.epoch + 1, view: view ?? last.view }));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(rebuild, RESTART_DELAY_MS);
    };
    const onLost = (event: Event) => {
      // Removing a map drops its context on purpose; that canvas is gone.
      if ((event.target as Node).isConnected) later();
    };
    const onVisible = () => {
      if (waiting && document.visibilityState === "visible") later();
    };

    // The event does not bubble, so catch it on the way down to any canvas.
    window.addEventListener("webglcontextlost", onLost, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("webglcontextlost", onLost, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [mapRef]);

  return restart;
}
