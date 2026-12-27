// Whether this account closed the first page (docs/game/the-road.md §8) on this device. Kept apart
// from the page itself, which loads only for a new player.
const CLOSED = 'waymark:first-page-closed';
const closedKey = (userId: string) => `${CLOSED}:${userId}`;

/**
 * For a player with no step done anywhere, until they close it on this device. Never while a story is off
 * (#1487), also on a new device: that player has chosen already. `off` is unread until the profile is.
 */
export const firstPageDue = (
  closed: boolean,
  off: readonly string[] | undefined,
  roads: readonly { started: boolean }[],
) => !closed && off?.length === 0 && roads.length > 0 && roads.every((r) => !r.started);

/** Has this account closed the first page here? Private browsing may refuse the question. */
export function firstPageClosed(userId: string): boolean {
  try {
    // Kept for the whole device until #1414: the first account to look takes it over, so whoever
    // closed it isn't shown it again, and the next account is new.
    if (localStorage.getItem(CLOSED) === '1') {
      localStorage.setItem(closedKey(userId), '1');
      localStorage.removeItem(CLOSED);
    }
    return localStorage.getItem(closedKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function rememberFirstPageClosed(userId: string) {
  try {
    localStorage.setItem(closedKey(userId), '1');
  } catch {
    // Without storage it shows again next visit, until a first step is done.
  }
}
