// Whether the first page (docs/game/the-road.md §8) was closed on this device. Kept apart from
// the page itself, which loads only for a new player.
const CLOSED = 'waymark:first-page-closed';

/**
 * For a player with no step done anywhere, until closed on this device. Never while a story is off
 * (#1487), also on a new device: that player has chosen already. `off` is unread until the profile is.
 */
export const firstPageDue = (
  closed: boolean,
  off: readonly string[] | undefined,
  roads: readonly { started: boolean }[],
) => !closed && off?.length === 0 && roads.length > 0 && roads.every((r) => !r.started);

/** Was the first page closed on this device? Private browsing may refuse the question. */
export function firstPageClosed(): boolean {
  try {
    return localStorage.getItem(CLOSED) === '1';
  } catch {
    return false;
  }
}

export function rememberFirstPageClosed() {
  try {
    localStorage.setItem(CLOSED, '1');
  } catch {
    // Without storage it shows again next visit, until a first step is done.
  }
}
