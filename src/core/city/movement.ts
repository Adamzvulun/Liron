// The square's small life (#1042): where it can run, and the player's switch for it
// (WCAG 2.2.2), kept on this device like the sound switches.
import { useSyncExternalStore } from 'react';

/** A mouse, and no asking for less motion. */
const LIVELY = '(hover: hover) and (prefers-reduced-motion: no-preference)';
const KEY = 'waymark:movement';

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch (e) {
    console.warn('Couldn’t read the movement switch', e);
    return true;
  }
}

let on = read();
const listeners = new Set<() => void>();

export const movementOn = () => on;

export function setMovement(next: boolean) {
  on = next;
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off');
  } catch (e) {
    // Private browsing: the choice holds until the page closes.
    console.warn('Couldn’t keep the movement switch', e);
  }
  for (const l of listeners) l();
}

export function useMovement(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    movementOn,
    movementOn,
  );
}

function onLively(changed: () => void) {
  const query = window.matchMedia?.(LIVELY);
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
}

export function useLively(): boolean {
  return useSyncExternalStore(
    onLively,
    () => !!window.matchMedia?.(LIVELY).matches,
    () => false,
  );
}
