import { useEffect, useRef, useState } from "react";
import { ChevronUp, Satellite, X } from "lucide-react";
import { useDropdownDismiss } from "@/hooks/use-dropdown-dismiss";
import {
  FEED_STATUS_EVENT,
  getFeedStatus,
  getHidePrivate,
  setFeedKey,
  setHidePrivate,
} from "../flight-api-client";

declare const __SOURCE_URL__: string;

export const FEEDS = {
  freeflightmap: {
    label: "FreeFlightMap",
    short: "FreeFlightMap",
    url: "https://freeflightmap.com",
    credit: "Flight data: FreeFlightMap (freeflightmap.com)",
    terms: "Free, no key, non-commercial use. Updates every 30 seconds.",
  },
  avioadsb: {
    label: "AvioADSB",
    short: "AvioADSB (CC BY-NC 4.0)",
    url: "https://avioadsb.org",
    credit: "Flight data: AvioADSB (avioadsb.org), CC BY-NC 4.0",
    terms: "Backup feed: 100 requests a day, one a minute here.",
  },
};

export function useFeedStatus() {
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
  if (status.problem === "quota") {
    const until = status.blockedUntil
      ? new Date(status.blockedUntil).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "later";
    return `The backup feed's requests for today are nearly used. Updates start again at ${until}.`;
  }
  if (status.problem === "busy") return "The feed is busy. Trying again shortly.";
  if (status.problem === "down") return "The feed is not answering. Trying again.";
  return null;
}

const link = "underline underline-offset-2 hover:text-foreground";
const button = "min-h-10 rounded-md border border-border px-3 text-foreground";

/** The visitor's own FreeFlightMap key: entered, shown as in use, removed. */
function OwnKey({ state }: { state: "none" | "used" | "rejected" }) {
  const [value, setValue] = useState("");
  const [bad, setBad] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      {state === "used" ? (
        <p className="text-foreground">Using your key: a view up to 250 nautical miles.</p>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const taken = setFeedKey(value);
            setBad(!taken);
            if (taken) setValue("");
          }}
        >
          <label className="flex flex-col gap-1 text-foreground">
            Your FreeFlightMap key (optional)
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              // 16 px, or iPhones zoom in on the field.
              className="min-h-10 rounded-md border border-border bg-card px-2 text-[16px]"
            />
          </label>
          <button type="submit" className={`${button} self-start`}>
            Save key
          </button>
        </form>
      )}
      {bad && (
        <p className="text-warning" role="alert">
          That does not look like a key.
        </p>
      )}
      {state === "rejected" && (
        <p className="text-warning" role="alert">
          FreeFlightMap did not accept your key, so none is being sent. A new key
          can take a couple of minutes to work: save it again.
        </p>
      )}
      {state !== "none" && (
        <button type="button" className={`${button} self-start`} onClick={() => setFeedKey(null)}>
          Remove key
        </button>
      )}
      <p className="text-label text-subtle">
        A free key gives a wider view. It stays in this browser and goes only to
        FreeFlightMap, which can then tell that the requests are yours.
      </p>
      <a
        className={`${link} flex min-h-10 items-center text-label text-subtle`}
        href="https://freeflightmap.com/myaccount#api"
        target="_blank"
        rel="noreferrer"
      >
        Get a free key
      </a>
    </div>
  );
}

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
  useDropdownDismiss(panel, true, onClose, "[data-feed-opener]");
  const status = useFeedStatus();
  const [hide, setHide] = useState(getHidePrivate);
  const feed = FEEDS[status.feed];
  const problem = problemText(status);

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
          {status.feed === "freeflightmap" && status.key === "used"
            ? "Your own key, non-commercial use. Updates every 30 seconds."
            : feed.terms}
        </p>
        {problem && (
          <p className="text-warning" role="alert">
            {problem}
          </p>
        )}

        <label className="flex min-h-10 items-center gap-3 text-foreground">
          <input
            type="checkbox"
            className="size-5"
            checked={hide}
            onChange={(event) => {
              setHide(event.target.checked);
              setHidePrivate(event.target.checked);
            }}
            aria-describedby="hide-private-help"
          />
          Hide private aircraft
        </label>
        <p id="hide-private-help" className="text-label text-subtle">
          Some owners ask for their aircraft not to be shown. The main feed
          already leaves those out; this also hides them when the backup feed
          is in use.
        </p>

        <OwnKey state={status.key} />

        <div className="text-label text-subtle">
          <a className={`${link} flex min-h-10 items-center`} href={feed.url} target="_blank" rel="noreferrer">
            {feed.credit}
          </a>
          {status.feed === "freeflightmap" &&
            status.credits.map((c) => (
              <span key={c.source} className="block">
                {c.source}
                {c.terms && ` (${c.terms})`}
              </span>
            ))}
          <a className={`${link} flex min-h-10 items-center`} href={__SOURCE_URL__} target="_blank" rel="noreferrer">
            Source code (AGPL-3.0)
          </a>
        </div>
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
  const label = FEEDS[status.feed].label;
  const tone = paused || status.problem ? "text-warning" : "text-subtle";

  return (
    <button
      type="button"
      data-feed-opener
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
