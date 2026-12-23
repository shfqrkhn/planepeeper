"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";

/** A phone, upright or on its side. */
const SMALL = "(max-width: 639px), (max-height: 500px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(SMALL);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useSmallScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(SMALL).matches,
    () => false,
  );
}

/** On small screens the map controls wait behind one button, so the map shows. */
export function MapControlsFold({
  small,
  children,
}: {
  small: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!small) return <>{children}</>;
  const Icon = open ? X : SlidersHorizontal;
  return (
    <>
      {open && (
        <div className="aeris-map-controls flex flex-col items-end gap-2 [@media(max-height:500px)]:flex-row-reverse">
          <div className="flex items-end gap-2">{children}</div>
          <p className="mb-4 max-w-56 rounded-md border border-border bg-background px-2 py-1 text-micro text-muted-foreground">
            Fly to my location: the map&apos;s providers can tell which area is
            on screen.
          </p>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-label="Map controls"
        aria-expanded={open}
        className="pointer-events-auto grid size-10 place-items-center rounded-full border border-border bg-background text-subtle"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </>
  );
}
