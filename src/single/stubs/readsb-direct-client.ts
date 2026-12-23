// Stored flight paths are served without browser access; trails come from polls.
export function getDirectTraceProviders(): never[] {
  return [];
}
export function buildReadsbTraceUrls(): string[] {
  return [];
}
export async function fetchReadsbDirectTrack() {
  return { track: null, outcome: "unavailable" as const };
}
