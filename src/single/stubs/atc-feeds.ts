// The single-file build has no air traffic control audio, so no feed list.
export const ATC_FEEDS: Record<string, never[]> = {};
export const VALID_MOUNT_POINTS: ReadonlySet<string> = new Set();
export const getFeedsByIcao = (): never[] => [];
export const getIcaoCodesWithFeeds = (): string[] => [];
