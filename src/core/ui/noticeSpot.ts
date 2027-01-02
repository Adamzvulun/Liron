// A screen's own spot for “Not saved yet” (NotSaved): the sending desk's (send.css). The message
// stays where the screen renders it, so it is said once and keeps the keyboard's place; the spot
// only makes the room, and the message is laid over it.
import { useSyncExternalStore } from 'react';

let place: HTMLElement | null = null;
const watchers = new Set<() => void>();
const watch = (told: () => void) => {
  watchers.add(told);
  return () => void watchers.delete(told);
};

/** The spot while it is on the page, as its `ref`. */
export function noticeSpot(el: HTMLElement | null) {
  place = el;
  watchers.forEach((told) => told());
}

export const useNoticeSpot = () =>
  useSyncExternalStore(
    watch,
    () => place,
    () => null,
  );

/** The message back where the screen has it, as the screen draws it. */
export function unstyle(box: HTMLElement) {
  box.classList.remove('not-saved--at');
  Object.assign(box.style, {
    position: '',
    top: '',
    left: '',
    width: '',
    minHeight: '',
    margin: '',
  });
}

/** Hands the room back: for a message or a desk that goes, never between two draws of the same. */
export function leaveSpot(box: HTMLElement, spot: HTMLElement) {
  delete spot.dataset.filled;
  spot.style.height = '';
  unstyle(box);
}

/** Lays the message over the spot. The spot stays filled while it is measured: emptied for one
 *  layout, the text window grows, its scroll is pulled back and the letter in hand leaves it. */
export function placeNotice(box: HTMLElement, spot: HTMLElement) {
  unstyle(box);
  // Where the screen’s own CSS already has it out of the flow (Sending’s top row), it stays there.
  if (getComputedStyle(box).position === 'absolute') return leaveSpot(box, spot);
  box.style.position = 'absolute';
  // With the message out of the flow, the desk holds its height (Keying): what comes moves no key.
  spot.dispatchEvent(new Event('notice'));
  spot.dataset.filled = '';
  box.classList.add('not-saved--at');
  box.style.margin = '0';
  box.style.width = `${spot.offsetWidth}px`;
  // Never lower than it has been: “It’s saved now.” must not draw a key up.
  const height = Math.max(box.offsetHeight, Number(spot.dataset.tallest ?? 0));
  spot.style.height = `${height}px`;
  const desk = spot.parentElement;
  const home = box.offsetParent;
  // No room to be had (large text): it stays where the screen put it, and pushes no key.
  if (!home || (desk && desk.scrollHeight > desk.clientHeight + 1)) return leaveSpot(box, spot);
  spot.dataset.tallest = String(height);
  const at = spot.getBoundingClientRect();
  const from = home.getBoundingClientRect();
  box.style.minHeight = `${height}px`;
  box.style.top = `${at.top - from.top - home.clientTop}px`;
  box.style.left = `${at.left - from.left - home.clientLeft}px`;
}
