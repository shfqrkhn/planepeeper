"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Info } from "lucide-react";
import {
  getAttributions,
  MAP_STYLES,
  type AttributionEntry,
} from "@/lib/map-styles";

type MapAttributionProps = {
  styleId: string;
  showAirspace?: boolean;
  cartoLost?: boolean;
  showRadar?: boolean;
};

const SM_BREAKPOINT = 640;
// The single-file page shows the credit first, then folds it on small screens.
const SINGLE = process.env.NEXT_PUBLIC_SINGLE === "1";
const FOLD_AFTER_MS = 5_000;

export function MapAttribution({
  styleId,
  showAirspace,
  cartoLost,
  showRadar,
}: MapAttributionProps) {
  const [expanded, setExpanded] = useState(false);
  const attributions = getAttributions(styleId, {
    showAirspace,
    cartoLost,
    showRadar,
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const foldTimer = useRef<number>(undefined);

  // Once the person has opened or closed it, the first-load fold stands down.
  const toggle = useCallback(() => {
    window.clearTimeout(foldTimer.current);
    setExpanded((prev) => !prev);
  }, []);

  // Expand by default on larger screens (after mount to avoid hydration mismatch)
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${SM_BREAKPOINT}px)`);
    const sync = () => setExpanded(mq.matches);
    // The fold is timed from the frame that opens the credit: a busy phone can
    // hold that frame back for longer than the fold takes.
    const open = () => {
      setExpanded(true);
      foldTimer.current = window.setTimeout(sync, FOLD_AFTER_MS);
    };
    const raf = window.requestAnimationFrame(SINGLE ? open : sync);

    mq.addEventListener("change", sync);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(foldTimer.current);
      mq.removeEventListener("change", sync);
    };
  }, []);

  // Close on outside click for small screens. On the click, not the press: folding
  // moves the credit, and a press would fold it onto the button being tapped.
  useEffect(() => {
    if (!expanded) return;
    function handleClick(e: MouseEvent) {
      if (
        window.innerWidth >= SM_BREAKPOINT ||
        !containerRef.current ||
        // The path, not the target: the button tapped may be gone already.
        e.composedPath().includes(containerRef.current)
      )
        return;
      setExpanded(false);
    }
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [expanded]);

  const credit = expanded ? (
    <ExpandedAttribution
      key="expanded"
      attributions={attributions}
      mapName={
      attributions[0]?.label === "OpenFreeMap"
        ? "Backup"
        : MAP_STYLES.find((s) => s.id === styleId)?.name
    }
      onCollapse={toggle}
    />
  ) : (
    <CollapsedAttribution key="collapsed" onExpand={toggle} />
  );

  return (
    <div
      ref={containerRef}
      className="pointer-events-none flex items-end justify-end"
    >
      {/* The single-file page swaps at once: waiting for the old one to animate away
          can leave the credit stuck open on a stalled phone. */}
      {SINGLE ? credit : <AnimatePresence mode="wait">{credit}</AnimatePresence>}
    </div>
  );
}

function CollapsedAttribution({ onExpand }: { onExpand: () => void }) {
  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.15 }}
      onClick={onExpand}
      className="pointer-events-auto flex h-5 w-5 items-center justify-center rounded-full transition-colors bg-background border border-border text-subtle"
      aria-label="Show map attribution"
      title="Map data attribution"
    >
      <Info className="h-2.5 w-2.5" />
    </motion.button>
  );
}

function ExpandedAttribution({
  attributions,
  mapName,
  onCollapse,
}: {
  attributions: AttributionEntry[];
  mapName?: string;
  onCollapse: () => void;
}) {
  return (
    <motion.div
      data-testid="map-credit"
      initial={{ opacity: 0, scale: 0.95, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 4 }}
      transition={{ type: "spring", stiffness: 400, damping: 30 }}
      // On a phone the open credit sits above the status bar, not over it. The
      // margin is here so the credit keeps it while it closes, and never drops
      // onto what is being tapped.
      className={`pointer-events-auto flex items-center gap-1.5 rounded-md px-2 py-1 bg-background border border-border ${SINGLE ? "max-sm:mb-9" : ""}`}
    >
      <button
        onClick={onCollapse}
        className="shrink-0 transition-colors text-subtle"
        aria-label="Collapse attribution"
      >
        <Info className="h-2.5 w-2.5" />
      </button>
      <span
        className="flex flex-wrap items-center gap-x-1 text-micro leading-tight text-subtle"
      >
        <span
          className="font-medium text-subtle"
        >
          {SINGLE && mapName ? `${mapName} map ©` : "©"}
        </span>
        {attributions.map((attr, i) => (
          <span key={attr.label} className="inline-flex items-center">
            <a
              href={attr.url}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:underline text-subtle"
            >
              {attr.label}
            </a>
            {i < attributions.length - 1 && (
              <span
                className="ml-1 text-subtle"
              >
                ·
              </span>
            )}
          </span>
        ))}
        {!SINGLE && (
          <>
            <span
              className="ml-0.5 text-subtle"
            >
              ·
            </span>
            <a
              href="https://opensky-network.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:underline text-subtle"
            >
              OpenSky Network
            </a>
            <span className="ml-0.5 text-subtle">
              ·
            </span>
            <a
              href="https://adsb.fi/"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:underline text-subtle"
            >
              adsb.fi
            </a>
          </>
        )}
      </span>
    </motion.div>
  );
}
