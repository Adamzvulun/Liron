import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

const MODAL = '[aria-modal="true"]';

/**
 * The dialog on top: the last in the page, where celebrations come (App.tsx). One painted over a
 * dialog that follows it would break this: the Keeper's sheet over the first page, which App.tsx
 * therefore keeps closed until the sheet is.
 */
const topDialog = () => [...document.querySelectorAll(MODAL)].at(-1);

/**
 * A dialog's focus: its main button takes focus when it opens, Tab and Shift+Tab stay inside
 * the dialog while it's open (the page behind takes no focus), and focus goes back to where it
 * was when it closes, so a keyboard or screen-reader player isn't dropped at the top of the page
 * or behind the overlay (review, 2026-11-15). With two open, only the one on top takes and holds
 * the focus.
 * Attach the returned ref to the button, inside the `aria-modal` element.
 */
export function useDialogFocus<T extends HTMLElement = HTMLButtonElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    /** This dialog, if it is the one on top. */
    const onTop = () => {
      const dialog = ref.current?.closest(MODAL);
      return dialog && dialog === topDialog() ? dialog : null;
    };
    if (onTop()) ref.current?.focus();
    const keepInside = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const dialog = onTop();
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
    // What is behind takes no focus, the page's title (#1184) or a dialog underneath. The
    // backdrop around this dialog may: a click there keeps Escape heard.
    const takeBack = ({ target }: FocusEvent) => {
      const dialog = onTop();
      if (!dialog || !(target instanceof Node) || dialog.contains(target)) return;
      if (!target.contains(dialog)) ref.current?.focus();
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
