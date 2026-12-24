import { useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";

declare const __SOURCE_URL__: string;
declare const __VERSION__: string;

const link = "underline underline-offset-2 hover:text-foreground";
const a = (href: string, text: string) => (
  <a className={link} href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);

type Notices = {
  packages: { name: string; version: string; license: string; text: string }[];
  agpl: string;
  gpl: string;
};

/** Read from the page when asked for; the build writes it there. */
function readNotices(): Notices {
  return JSON.parse(document.getElementById("licences")!.textContent!);
}

function Licences() {
  const { packages, agpl, gpl } = readNotices();
  // Many packages carry the same text; print each once, under their names.
  const texts = new Map<string, string[]>();
  for (const p of packages) {
    if (p.text) texts.set(p.text, [...(texts.get(p.text) ?? []), p.name]);
  }
  const pre = "whitespace-pre-wrap break-words text-micro leading-relaxed";

  return (
    <div className="flex flex-col gap-3 text-label text-subtle">
      <p>
        Aircraft shapes: from {a("https://github.com/wiedehopf/tar1090", "wiedehopf/tar1090")},
        GPL version 2 or later, given thickness. Airliner models: from{" "}
        {a("https://github.com/amvlab/aircraft-models", "amvlab/aircraft-models")}, Copyright
        (c) 2026 amvlab, {a("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")},
        simplified, turned and made plain white. Fonts: Instrument Sans and Fragment Mono,
        SIL Open Font License 1.1. Airport and runway data: OurAirports, public domain.
      </p>
      <ul>
        {packages.map((p) => (
          <li key={`${p.name}@${p.version}`}>
            <span>{`${p.name} ${p.version}`}</span> · {p.license}
          </li>
        ))}
      </ul>
      {[...texts].map(([text, names]) => (
        <section key={text}>
          <h4 className="text-foreground">{names.join(", ")}</h4>
          <pre className={pre}>{text}</pre>
        </section>
      ))}
      <pre className={pre}>{agpl}</pre>
      <pre className={pre}>{gpl}</pre>
    </div>
  );
}

export function About() {
  const [licences, setLicences] = useState(false);
  const issues = `${__SOURCE_URL__.replace(/\/(tree|commit)\/.*$/, "").replace(/\/$/, "")}/issues`;
  const backup = process.env.AERIS_SINGLE_BACKUP !== "off";

  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-3 p-5 pt-3 text-small leading-relaxed text-muted-foreground">
        <h3 className="text-value font-medium text-foreground">PlanePeeper {__VERSION__}</h3>
        <p>
          An unofficial build of {a("https://github.com/kewonit/aeris", "Aeris")}, the 3D
          flight tracker by kewonit, packed into one page for phones. The Aeris author does
          not run or endorse it. Changed from Aeris since December 2026.
        </p>
        <p>
          Live positions come from {a("https://freeflightmap.com", "FreeFlightMap")}
          {backup && (
            <>
              , with {a("https://avioadsb.org", "AvioADSB")} (
              {a("https://creativecommons.org/licenses/by-nc/4.0/", "CC BY-NC 4.0")}) as the backup
            </>
          )}
          . Aircraft broadcast them and volunteers&apos; receivers pick them up, so some are
          missing or late. Never use this for navigation or safety.
        </p>
        <p>
          FreeFlightMap keeps your network address for 7 days; a key of your own, if you enter
          one, stays in this browser and is sent only to FreeFlightMap. The map and pictures come
          from other hosts, which see your address too. A place search goes to OpenStreetMap
          and a flight search to the flight feeds, only when you press search.
        </p>
        <p>
          Opening an aircraft looks up its route: its airline&apos;s file in{" "}
          {a("https://github.com/vradarserver/standing-data", "Virtual Radar Server standing data")}{" "}
          on GitHub, and its callsign at {a("https://www.adsbdb.com", "adsbdb")}.
        </p>
        <p>
          Free software under the AGPL-3.0: {a(__SOURCE_URL__, "Source code")} ·{" "}
          {a(issues, "Report a problem")}
        </p>
        <button
          type="button"
          className="min-h-10 self-start rounded-md border border-border px-3 text-foreground"
          aria-expanded={licences}
          onClick={() => setLicences((open) => !open)}
        >
          Licences
        </button>
        {licences && <Licences />}
      </div>
    </ScrollArea>
  );
}
