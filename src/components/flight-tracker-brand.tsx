"use client";

import { Github, Star } from "lucide-react";
import { FeedCredit } from "@/components/ui/feed-credit";
import {
  GITHUB_REPO_URL,
  formatStarCount,
} from "@/components/flight-tracker-utils";

declare const __SOURCE_URL__: string;
// The single-file build links its own source; problems with it belong there.
const SOURCE_URL =
  process.env.NEXT_PUBLIC_SINGLE === "1" ? __SOURCE_URL__ : GITHUB_REPO_URL;

export function Brand() {
  return (
    <div className="flex flex-col">
      {/* Above the name, so its tap area does not run into the link below it. */}
      {process.env.NEXT_PUBLIC_SINGLE === "1" && (
        <a
          className="-mt-3 -mb-3.5 self-start pt-3 pb-3.5 text-micro text-subtle underline underline-offset-2"
          href="https://shfqrkhn.github.io/"
        >
          Ōmnevum
        </a>
      )}
      <h1 className="aeris-wordmark text-muted-foreground">PlanePeeper</h1>
      {process.env.NEXT_PUBLIC_SINGLE !== "1" && (
        <a
          className="-my-[13px] py-[13px] text-micro text-subtle underline underline-offset-2"
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          unofficial build of Aeris
        </a>
      )}
      {process.env.NEXT_PUBLIC_SINGLE === "1" && <FeedCredit compact />}
    </div>
  );
}

/** The repository's icon, with its star count tucked under one corner. */
export function GitHubBadge({ stars }: { stars: number | null }) {
  return (
    <a
      href={SOURCE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={
        stars != null
          ? `Open GitHub repository, ${formatStarCount(stars)} stars`
          : "Open GitHub repository"
      }
      className="relative grid size-9 place-items-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:text-foreground"
    >
      <Github className="size-4" aria-hidden="true" />
      {stars != null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-1 -bottom-1 flex items-center gap-0.5 rounded-full border border-border bg-background px-1.5 py-px text-micro font-medium tabular-nums text-muted-foreground"
        >
          <Star className="size-2" />
          {formatStarCount(stars)}
        </span>
      )}
    </a>
  );
}
