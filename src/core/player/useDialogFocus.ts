import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

const MODAL = '[aria-modal="true"]';

/** A second Enter or Space this soon after a dialog closed was meant for that dialog. */
const DOUBLE_PRESS_MS = 400;
let closedAt = -Infinity;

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
 * the focus. Focus that falls out of it goes back to where it was inside, and a held or doubled
 * Enter or Space presses nothing (#1194): a level-up over a rank card took the rank unseen.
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
      const dialog = onTop();
      if (!dialog) return;
      if (e.key === 'Enter' || e.key === ' ') {
        const again = e.repeat || performance.now() - closedAt < DOUBLE_PRESS_MS;
        const press = e.target instanceof Element ? e.target.closest('button, a') : null;
        if (again && press && dialog.contains(press)) e.preventDefault();
      }
      if (e.key !== 'Tab') return;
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
    /** Where the focus last was in this dialog. */
    let held: HTMLElement | null = null;
    let pointerDown = false;
    const bringBack = () => {
      // A disabled button is waiting for its answer: it gets the focus again once it has one.
      if (held?.isConnected && held.matches(':disabled')) return;
      (held?.isConnected ? held : ref.current)?.focus({ preventScroll: true });
    };
    // What is behind takes no focus, the page's title (#1184) or a dialog underneath, and nor
    // does the backdrop around this dialog, where Enter would do nothing.
    const takeBack = ({ target }: FocusEvent) => {
      if (!(target instanceof HTMLElement)) return;
      if (ref.current?.closest(MODAL)?.contains(target)) held = target;
      else {
        const dialog = onTop();
        // A press on the backdrop waits for its release: focus moved now would stop a drag
        // that selects words.
        if (dialog && !(pointerDown && target.contains(dialog))) bringBack();
      }
    };
    // Focus can also drop to the page itself, with no focusin: a button disabled while it works,
    // or a click where nothing takes focus. Escape would no longer be heard.
    const fallen = () => {
      const dialog = onTop();
      // The body, or the backdrop around the dialog. Not a field over selected words: focusing
      // it would clear them.
      if (!dialog || !document.activeElement?.contains(dialog)) return;
      if (getSelection()?.isCollapsed !== false || !held?.matches('input, textarea')) bringBack();
    };
    const press = () => {
      pointerDown = true;
    };
    const release = () => {
      pointerDown = false;
      setTimeout(fallen);
    };
    const left = ({ relatedTarget }: FocusEvent) => {
      if (!relatedTarget && !pointerDown) setTimeout(fallen);
    };
    // A button enabled again says nothing by itself.
    const enabled = new MutationObserver(fallen);
    const own = ref.current?.closest(MODAL);
    if (own) enabled.observe(own, { subtree: true, attributeFilter: ['disabled'] });
    held = own?.contains(document.activeElement) ? ref.current : null;
    document.addEventListener('focusout', left);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    document.addEventListener('keydown', keepInside);
    document.addEventListener('focusin', takeBack);
    return () => {
      document.removeEventListener('keydown', keepInside);
      document.removeEventListener('focusin', takeBack);
      document.removeEventListener('focusout', left);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
      enabled.disconnect();
      closedAt = performance.now();
      // The button that opened it may be gone with what it did (a chest opened, a round over):
      // then the page's title, where a new page's focus starts too.
      if (before?.isConnected && before !== document.body) before.focus();
      else document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
