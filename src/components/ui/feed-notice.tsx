"use client";

import { motion, AnimatePresence } from "motion/react";
import { ShieldAlert } from "lucide-react";

export type FeedNoticeProps = {
  rateLimited: boolean;
  retryIn: number;
  /** The feed answered with no aircraft. */
  empty: boolean;
  /** A shared link's aircraft was not found. */
  linkMissing?: boolean;
  /** The single-file build also names a lost map or weather radar. */
  mapLost?: boolean;
  radarLost?: boolean;
  onRandomAirport?: () => void;
};

export function FeedNotice({ rateLimited, retryIn }: FeedNoticeProps) {
  return (
    <AnimatePresence>
      {rateLimited && (
        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.95 }}
          transition={{ type: "spring", stiffness: 400, damping: 28 }}
          className="flex items-center gap-2.5 rounded-full border border-border bg-background px-3.5 py-2 text-label text-warning"
          role="alert"
        >
          <ShieldAlert className="size-3.5" aria-hidden="true" />
          Rate limited
          {retryIn > 0 && (
            <span className="font-mono text-subtle">retry in {retryIn}s</span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function FlightCount({ value }: { value: number }) {
  return <>{value}</>;
}

/** The single-file build says here when its search feed cannot be asked. */
export function SearchNotice() {
  return null;
}
