import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * A dialog's focus: its main button takes focus when it opens, Tab and Shift+Tab stay inside
 * the dialog while it's open (the page behind takes no focus), and focus goes back to where it was when it closes, so a keyboard
 * or screen-reader player isn't dropped at the top of the page or behind the overlay (review,
 * 2026-11-15). Attach the returned ref to the button, inside the `role="dialog"` element.
 */
export function useDialogFocus<T extends HTMLElement = HTMLButtonElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.focus();
    const keepInside = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const dialog = ref.current?.closest('[role="dialog"]');
      if (!dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      const active = document.activeElement;
      const outside = !dialog.contains(active);
      if (e.shiftKey ? outside || active === first : outside || active === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    // A page behind takes no focus, though its title asks as the page changes (#1184). Left
    // alone: another dialog on top, and the backdrop around this one.
    const takeBack = ({ target }: FocusEvent) => {
      const dialog = ref.current?.closest('[role="dialog"]');
      if (!dialog || !(target instanceof Element) || target.contains(dialog)) return;
      if (!target.closest('[aria-modal="true"]')) ref.current?.focus();
    };
    document.addEventListener('keydown', keepInside);
    document.addEventListener('focusin', takeBack);
    return () => {
      document.removeEventListener('keydown', keepInside);
      document.removeEventListener('focusin', takeBack);
      // The button that opened it may be gone with what it did (a chest opened, a round over):
      // then the page's title, where a new page's focus starts too.
      if (before?.isConnected && before !== document.body) before.focus();
      else document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
