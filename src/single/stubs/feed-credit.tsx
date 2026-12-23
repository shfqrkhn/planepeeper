import { useFeedStatus, FEEDS } from "./provider-panel";

/** The feed's credit where the status bar is hidden, as in first-person view. */
export function FeedCredit() {
  const feed = FEEDS[useFeedStatus().feed];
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
