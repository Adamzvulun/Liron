// The code of a place beyond the square, and asking for it before the player is through the door
// (#137). The pictures have their own rule (places/pictures.ts).
import { placeAt, residentsOf } from './city/layout.ts';
import { loadAgain } from './loadAgain.ts';
import { savesData } from './places/pictures.ts';
import type { SubjectInfo } from './subject.ts';

/** The house, the market, the board and the Arena load when you go there, not with the square. */
export const views = loadAgain(() => import('./placeViews.tsx'), true);

const asked = new Set<() => Promise<unknown>>();
/**
 * Asks once. A failure says nothing here: the screen that needs the file asks again. Tried twice,
 * because a browser may keep the first failure and name the file only on the next go (loadAgain).
 */
export function fetchAhead(load: () => Promise<unknown>) {
  if (asked.has(load)) return;
  asked.add(load);
  load()
    .catch(load)
    .catch(() => {});
}

/** Asks for the code of the place at `href`, a hall's or the other places'. */
export function fetchPlaceCode(href: string, subjects: readonly SubjectInfo[]) {
  const place = placeAt(href.split('?')[0] ?? '');
  fetchAhead((place && residentsOf(subjects).get(place)?.fetchHall) || views);
}

/** For a way in: the pointer over it, a press or the keyboard's focus. Nothing when saving data. */
export function headingFor(href: string, subjects: readonly SubjectInfo[]) {
  const go = () => {
    if (!savesData()) fetchPlaceCode(href, subjects);
  };
  return { onPointerMove: go, onPointerDown: go, onFocus: go };
}

/** Longer than the page’s own reads pause for: what follows competes with none of them. */
const QUIET_MS = 2000;

/**
 * Asks for the code of the place the road points to, once the square's picture is in and the
 * browser is idle (ADR 0071: nothing from the square before that). Returns what calls it off.
 */
export function fetchPlaceCodeWhenQuiet(href: string, subjects: readonly SubjectInfo[]) {
  if (savesData()) return () => {};
  let idle: number | undefined;
  let timer = setTimeout(function wait() {
    if (!document.querySelector('.city__stage .place-picture--in')) {
      timer = setTimeout(wait, QUIET_MS);
      return;
    }
    const go = () => fetchPlaceCode(href, subjects);
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(go);
    else go();
  }, QUIET_MS);
  return () => {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}
