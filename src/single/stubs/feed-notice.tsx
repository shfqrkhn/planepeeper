// What the status bar and search say when a feed cannot help. It takes the
// place of src/components/ui/feed-notice.tsx.
import { ShieldAlert } from "lucide-react";
import type { FeedNoticeProps } from "../../components/ui/feed-notice";
import { searchHold } from "../flight-api-client";
import { useFeedStatus } from "./provider-panel";
import { searchNote } from "./search-flight-client";

export type { FeedNoticeProps };

const hoursUntil = (time: number) => {
  const hours = Math.max(1, Math.ceil((time - Date.now()) / 3_600_000));
  return hours === 1 ? "1 hour" : `${hours} hours`;
};

export function FeedNotice({
  rateLimited,
  retryIn,
  empty,
  linkMissing,
  mapLost,
  radarLost,
  onRandomAirport,
}: FeedNoticeProps) {
  const { feed, problem, blockedUntil } = useFeedStatus();
  const text =
    problem === "quota" && blockedUntil
      ? `Backup requests used up. More in ${hoursUntil(blockedUntil)}.`
      : rateLimited || problem === "busy"
        ? `Feed busy, trying again${retryIn > 0 ? ` in ${retryIn}s` : ""}`
        : problem === "down"
          ? "Feed not answering"
          : linkMissing
            ? "That shared aircraft was not found"
            : empty
              ? `No aircraft heard within ${feed === "avioadsb" ? 100 : 25} nm`
            : null;
  const losses = [
    mapLost && "Main map not available. Showing a backup map.",
    radarLost && "Weather radar not available",
  ].filter((line): line is string => Boolean(line));
  const box =
    "flex min-h-10 max-w-[calc(100vw-1.5rem)] items-center gap-2.5 rounded-lg border border-border bg-background px-3.5 py-1 text-label text-warning";

  return (
    <>
      {losses.map((loss) => (
        <div key={loss} className={box} role="status">
          <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {loss}
        </div>
      ))}
      {text && (
        <div className={box} role="status">
          <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {text}
          {empty && !linkMissing && !problem && !rateLimited && (
            <button
              type="button"
              onClick={onRandomAirport}
              className="min-h-10 shrink-0 text-foreground underline underline-offset-2"
            >
              Try another city
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** A count of 0 would be a claim the app cannot make while the feed is silent. */
export function FlightCount({ value }: { value: number }) {
  const { problem } = useFeedStatus();
  return <>{problem && value === 0 ? "–" : value}</>;
}

export function SearchNotice() {
  const status = useFeedStatus();
  const text = searchNote(status, searchHold());
  if (!text) return null;
  return (
    <p className="mx-5 mb-3 text-small text-warning" role="status">
      {text}
    </p>
  );
}
