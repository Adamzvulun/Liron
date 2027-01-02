// A screen's own spot for “Not saved yet” (NotSaved): the sending desk's (send.css).
import { useSyncExternalStore } from 'react';

let place: HTMLElement | null = null;
const watchers = new Set<() => void>();
const watch = (told: () => void) => {
  watchers.add(told);
  return () => void watchers.delete(told);
};

/** The spot while it is on the page, as its `ref`; null takes the message back out. */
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
