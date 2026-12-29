// Where the focus belongs on a screen, for a keyboard or screen-reader player who has lost their
// place (#1194): a hall's chosen room, a station's title, or its named card.

const shown = (e: Element) => {
  const { width, height } = e.getBoundingClientRect();
  return width > 1 && height > 1;
};

/** Nowhere: the page itself, or a place's title, way back or message icon that the screen hides. */
export const isLost = (e: Element | null) =>
  !e || e === document.body || (e.matches('h1[tabindex], .back, .message-icon') && !shown(e));

/** The first title or control of the place that can be seen, outside `but`. */
export const firstSeen = (but: Element | null) =>
  [...document.querySelectorAll('main :is(h1[tabindex], a[href], button:not([disabled]))')].find(
    (e) => shown(e) && !but?.contains(e),
  ) ?? null;

/** A station's named region, or the one card it shows when there is nothing to do there. */
const STATION = 'main :is(section.lesson[aria-label], p.lesson__card)';

/** Its visible title; with no heading, the region, so a screen reader says where you are. */
const stationSpot = () =>
  [...document.querySelectorAll(`${STATION} h2`)].find(shown) ?? document.querySelector(STATION);

export const screenSpot = () =>
  // The sign of the station just left (HallFrame), for a window that closes after it (#1416).
  document.querySelector('[data-came-from]') ??
  document.querySelector('.hall-switch [aria-selected="true"]') ??
  stationSpot();

export function moveFocus(to: Element | null) {
  if (!(to instanceof HTMLElement)) return;
  // A heading or a region takes no focus of itself.
  if (!to.matches('button, a[href]')) to.tabIndex = -1;
  to.focus({ preventScroll: true });
  // A keyboard player's place is brought into sight; a mouse player's screen stays still.
  if (to.matches(':focus-visible') && shown(to)) to.scrollIntoView({ block: 'nearest' });
}

/**
 * A station just opened: the focus goes to its title once it has loaded, unless the player (or the
 * station) has put it somewhere by then. Once per call. Returns what stops the wait.
 */
export function focusStation() {
  // Still on the button that asked for the next round, while that loads: wait for it to go.
  const pressed = document.activeElement;
  const watch = new MutationObserver(() => settle());
  const settle = () => {
    const to = stationSpot();
    if (!to || (document.activeElement === pressed && !isLost(pressed))) return;
    watch.disconnect();
    if (isLost(document.activeElement)) moveFocus(to);
  };
  // Classes too: React turns a loading line into the card in the same element.
  watch.observe(document.body, { childList: true, subtree: true, attributeFilter: ['class'] });
  settle();
  return () => watch.disconnect();
}
