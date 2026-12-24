"use client";

import { Fragment, useState, useCallback, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { POPOVER_IN, POPOVER_OUT } from "@/lib/motion";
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
  showWeatherRadar?: boolean;
  /** The provider the live map's aircraft currently come from. */
  flightSource?: string | null;
  /** Stay folded to the info button until it's tapped, at every width. */
  startCollapsed?: boolean;
};

const SM_BREAKPOINT = 640;
// The single-file page shows the credit first, then folds it on small screens.
const SINGLE = process.env.NEXT_PUBLIC_SINGLE === "1";
const FOLD_AFTER_MS = 5_000;

export function MapAttribution({
  styleId,
  showAirspace,
  cartoLost,
  showWeatherRadar,
  flightSource,
  startCollapsed = false,
}: MapAttributionProps) {
  const [expanded, setExpanded] = useState(false);
  const attributions = getAttributions(styleId, {
    showAirspace,
    cartoLost,
    showWeatherRadar,
    flightSource,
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
    if (startCollapsed) return;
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
  }, [startCollapsed]);

  // Close on outside click for small screens. On the click, not the press: folding
  // moves the credit, and a press would fold it onto the button being tapped.
  useEffect(() => {
    if (!expanded) return;
    function handleClick(e: MouseEvent) {
      if (
        (!startCollapsed && window.innerWidth >= SM_BREAKPOINT) ||
        !containerRef.current ||
        // The path, not the target: the button tapped may be gone already.
        e.composedPath().includes(containerRef.current)
      )
        return;
      setExpanded(false);
    }
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [expanded, startCollapsed]);

  const credit = expanded ? (
    <ExpandedAttribution
      key="expanded"
      attributions={attributions}
      mapName={
        cartoLost &&
        attributions[0]?.label === "OpenFreeMap" &&
        process.env.NEXT_PUBLIC_SINGLE !== "1"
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
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1, transition: POPOVER_IN }}
      exit={{ opacity: 0, scale: 0.98, transition: POPOVER_OUT }}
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
      initial={{ opacity: 0, scale: 0.97, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0, transition: POPOVER_IN }}
      exit={{ opacity: 0, scale: 0.98, transition: POPOVER_OUT }}
      // On a phone the open credit sits above the status bar, not over it. The
      // margin is here so the credit keeps it while it closes.
      className={`${SINGLE ? "max-sm:mb-9 " : ""}origin-bottom-right flex max-w-[min(24rem,calc(100vw-2rem))] items-center gap-1.5 rounded-md px-2 py-1 bg-background border border-border`}
    >
      <button
        onClick={onCollapse}
        className="shrink-0 transition-colors text-subtle"
        aria-label="Collapse attribution"
      >
        <Info className="h-2.5 w-2.5" />
      </button>
      {/* Lines break only between credits, and are balanced, so no credit
          is left alone on the last line or split across two. */}
      <span className="min-w-0 text-balance text-micro leading-tight text-subtle">
        {SINGLE && mapName && (
          <span className="font-medium">{`${mapName} map: `}</span>
        )}
        {attributions.map((attr, i) => (
          <Fragment key={attr.label}>
            <span className="whitespace-nowrap">
              {attr.url ? (
                <a
                  href={attr.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:underline text-subtle"
                >
                  {attr.label}
                </a>
              ) : (
                attr.label
              )}
              {i < attributions.length - 1 && " ·"}
            </span>
            {i < attributions.length - 1 && " "}
          </Fragment>
        ))}
      </span>
    </motion.div>
  );
}
