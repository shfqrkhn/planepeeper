import {
  lookupAirlineIata,
  parseFlightNumber,
} from "./airlines";

export type FlightLabels = {
  /** Ticket number when the airline IATA code is known, such as AC123. */
  ticket: string | null;
  /** Radio callsign as broadcast, such as ACA123. */
  radio: string | null;
  /** Ticket number when it differs from the radio callsign, else the radio callsign. */
  primary: string;
  /** Radio callsign when the ticket number is shown first. */
  secondary: string | null;
};

export function flightLabels(
  callsign: string | null | undefined,
  fallback = "N/A",
): FlightLabels {
  const radio = callsign?.trim().toUpperCase() || null;
  const iata = lookupAirlineIata(radio);
  const number = parseFlightNumber(radio);
  const ticket = iata && number ? `${iata}${number}` : null;
  if (ticket && radio && ticket !== radio) {
    return { ticket, radio, primary: ticket, secondary: radio };
  }
  return {
    ticket,
    radio,
    primary: ticket ?? radio ?? fallback,
    secondary: null,
  };
}

export function formatBoardCallsign(callsign: string | null | undefined): string {
  const labels = flightLabels(callsign, "");
  if (labels.ticket && labels.secondary) {
    return `${labels.ticket} · ${labels.secondary}`;
  }
  return labels.primary || "N/A";
}
