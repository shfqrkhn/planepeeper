"use client";

import { flightAwareUrl } from "@/single/status-link";

export function StatusPageLink({
  ident,
}: {
  ident: string | null | undefined;
}) {
  if (process.env.NEXT_PUBLIC_SINGLE !== "1") return null;
  const href = flightAwareUrl(ident);
  if (!href) return null;
  return (
    <a
      className="mt-2 inline-flex min-h-11 items-center rounded-full border border-border px-4 text-small text-foreground hover:bg-card"
      href={href}
      target="_blank"
      rel="noreferrer"
    >
      Status on FlightAware
    </a>
  );
}
