import { useFeedStatus, FEEDS } from "./provider-panel";

/**
 * The feed's credit link. Under the name on the map, and in full where the
 * status bar is hidden, as in first-person view.
 */
export function FeedCredit({ compact }: { compact?: boolean }) {
  const feed = FEEDS[useFeedStatus().feed];
  if (compact) {
    return (
      <a
        className="-mb-[13px] -mt-[9px] self-start py-[13px] text-micro text-subtle underline underline-offset-2"
        href={feed.url}
        target="_blank"
        rel="noreferrer"
      >
        data: {feed.short}
      </a>
    );
  }
  return (
    <a
      className="rounded-md border border-border bg-background px-2 py-1 text-micro text-subtle"
      href={feed.url}
      target="_blank"
      rel="noreferrer"
    >
      {feed.credit}
    </a>
  );
}
