import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronUp, Satellite, X } from "lucide-react";
import { useDropdownDismiss } from "@/hooks/use-dropdown-dismiss";
import {
  FEED_STATUS_EVENT,
  getFeedStatus,
  getKey,
  setKey,
} from "../flight-api-client";

declare const __SOURCE_URL__: string;

const SIGN_UP = "https://flyitalyadsb.com/data/api/";
const FEEDS = {
  avioadsb: {
    label: "AvioADSB",
    url: "https://avioadsb.org",
    credit: "Flight data: AvioADSB (avioadsb.org), CC BY-NC 4.0",
    terms: "Shared free feed: 100 requests a day, one every 30 seconds here.",
  },
  flyitaly: {
    label: "FlyItalyADSB",
    url: "https://flyitalyadsb.com",
    credit: "Flight data: FlyItalyADSB (flyitalyadsb.com), CC BY-SA 4.0",
    terms: "Your own key: updates every 10 seconds.",
  },
};

function useFeedStatus() {
  const [status, setStatus] = useState(getFeedStatus);
  useEffect(() => {
    const update = () => setStatus(getFeedStatus());
    update();
    window.addEventListener(FEED_STATUS_EVENT, update);
    return () => window.removeEventListener(FEED_STATUS_EVENT, update);
  }, []);
  return status;
}

function problemText(status: ReturnType<typeof getFeedStatus>): string | null {
  if (status.problem === "key") {
    return "The feed refused this key. Check it, or remove it.";
  }
  if (status.problem === "quota") {
    const until = status.blockedUntil
      ? new Date(status.blockedUntil).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "later";
    return `Request limit reached. Updates start again at ${until}.`;
  }
  if (status.problem === "down") return "The feed did not answer. Retrying.";
  return null;
}

const link = "underline underline-offset-2 hover:text-foreground";
const button =
  "min-h-10 rounded-lg border border-border px-4 text-small text-foreground hover:bg-card";

export type ProviderDropdownProps = {
  open: boolean;
  onClose: () => void;
  currentSource: string | null;
};

export function ProviderDropdown(props: ProviderDropdownProps) {
  return props.open ? <FeedPanel onClose={props.onClose} /> : null;
}

function FeedPanel({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useDropdownDismiss(panel, true, onClose);
  const status = useFeedStatus();
  const [draft, setDraft] = useState("");
  const feed = FEEDS[status.feed];
  const problem = problemText(status);

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    setKey(draft.trim());
    setDraft("");
  };

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Flight data feed"
      className="absolute bottom-full left-0 z-50 mb-2 max-h-[60dvh] w-[calc(100vw-1.5rem)] max-w-80 overflow-y-auto rounded-lg border border-border bg-background shadow-lift"
    >
      <div className="flex items-center justify-between border-b border-border py-1 pr-1 pl-4">
        <span className="text-label text-subtle">Flight data feed</span>
        <button
          type="button"
          onClick={onClose}
          className="grid size-10 place-items-center rounded-full text-subtle hover:bg-card hover:text-foreground"
          aria-label="Close feed panel"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex flex-col gap-3 px-4 py-3 text-small text-muted-foreground">
        <p>
          <span className="text-foreground">{feed.label}</span>
          {status.remaining !== null && ` · ${status.remaining} requests left`}
          <br />
          {feed.terms}
        </p>
        {problem && (
          <p className="text-warning" role="alert">
            {problem}
          </p>
        )}

        <form onSubmit={save} className="flex flex-col gap-2">
          <label htmlFor="feed-key">
            {getKey() ? "Replace your FlyItalyADSB key" : "FlyItalyADSB key (free)"}
          </label>
          <input
            id="feed-key"
            type="password"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            // Below 16px, phones zoom the page when the field is focused.
            style={{ fontSize: 16 }}
            className="min-h-10 w-full rounded-lg border border-border bg-card px-3 text-foreground outline-none focus-visible:border-tint"
          />
          <div className="flex gap-2">
            <button type="submit" className={button}>
              Save key
            </button>
            {getKey() && (
              <button type="button" className={button} onClick={() => setKey(null)}>
                Remove key
              </button>
            )}
          </div>
          <p>
            The key stays in this browser.{" "}
            <a className={link} href={SIGN_UP} target="_blank" rel="noreferrer">
              Get a free key
            </a>
          </p>
        </form>

        <p className="text-label text-subtle">
          <a className={link} href={feed.url} target="_blank" rel="noreferrer">
            {feed.credit}
          </a>
          <br />
          <a className={link} href={__SOURCE_URL__} target="_blank" rel="noreferrer">
            Source code (AGPL-3.0)
          </a>
        </p>
      </div>
    </div>
  );
}

export type ProviderTriggerProps = {
  source: string | null;
  loading: boolean;
  rateLimited: boolean;
  onClick: () => void;
};

/** Also carries the credit for the feed in use, which its licence asks to see. */
export function ProviderTrigger({ rateLimited, onClick }: ProviderTriggerProps) {
  const status = useFeedStatus();
  const paused = rateLimited || status.problem === "quota";
  const label = status.problem === "key" ? "Key refused" : FEEDS[status.feed].label;
  const tone = paused || status.problem ? "text-warning" : "text-subtle";

  return (
    <button
      type="button"
      onClick={onClick}
      className="-my-2 flex min-h-10 items-center gap-2 text-label text-muted-foreground hover:text-foreground"
      aria-label={`Flight data feed: ${label}${paused ? ", paused" : ""}`}
    >
      <Satellite className={`size-3 ${tone}`} aria-hidden="true" />
      {paused ? `${label} paused` : label}
      <ChevronUp className="size-3 text-subtle" aria-hidden="true" />
    </button>
  );
}
