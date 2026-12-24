"use client";

import { useRouteInfo } from "@/hooks/use-route-info";
import { formatAirportCode } from "@/lib/route-lookup";
import { flightLabels } from "@/lib/flight-labels";
import type { FlightState } from "@/lib/opensky";

export function FollowBar({
  flight,
  onStop,
}: {
  flight: FlightState;
  onStop: () => void;
}) {
  const routeInfo = useRouteInfo(flight);
  const labels = flightLabels(flight.callsign, flight.icao24.toUpperCase());
  const origin = routeInfo.available ? formatAirportCode(routeInfo.origin) : "";
  const destination = formatAirportCode(routeInfo.destination);
  const route =
    origin && destination ? `${origin} to ${destination}` : origin || destination;

  return (
    <div
      className="pointer-events-auto fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] z-50 flex min-h-11 items-center gap-3 rounded-lg border border-border bg-background px-3 py-2"
      role="status"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-small text-foreground">
          Following {labels.primary}
          {labels.secondary ? ` · ${labels.secondary}` : ""}
        </p>
        {route && (
          <p className="truncate text-label text-subtle">{route}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onStop}
        className="min-h-10 shrink-0 rounded-md border border-border px-3 text-small text-foreground"
      >
        Stop following
      </button>
    </div>
  );
}
