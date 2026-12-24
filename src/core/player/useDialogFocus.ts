import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

const MODAL = '[aria-modal="true"]';

/**
 * A second Enter or Space this soon after a dialog closed was meant for that dialog. A press
 * swallowed for it starts the time again, so a mashed key takes a pause.
 */
const DOUBLE_PRESS_MS = 400;
let closedAt = -Infinity;
/** The clock an event’s `timeStamp` is on. */
const now = () => new Event('now').timeStamp;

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
 * the focus. Focus that falls out of it goes back to where it was inside, or to the dialog itself
 * if that is gone or disabled: Escape is still heard, and Enter presses nothing. A held or doubled
 * Enter or Space presses nothing either (#1194): a level-up over a rank card took the rank unseen.
 * After a finger or pen, a field doesn't get the focus back: its keyboard can be tapped away.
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
    /** A Space this dialog saw go down, and let through. */
    let spaceDown = false;
    const keepInside = (e: KeyboardEvent) => {
      const dialog = onTop();
      if (!dialog) return;
      if (e.key === 'Enter' || e.key === ' ') {
        // When it was pressed, not handled: a phone busy drawing the next screen handles it late.
        // One pressed before that dialog closed is too soon too.
        const again = e.repeat || e.timeStamp - closedAt < DOUBLE_PRESS_MS;
        const press = e.target instanceof Element ? e.target.closest('button, a') : null;
        const swallow = again && !!press && dialog.contains(press);
        if (swallow) {
          e.preventDefault();
          // Never back: a press made before the close and swallowed leaves the pause as long.
          closedAt = Math.max(closedAt, e.timeStamp);
        }
        if (e.key === ' ' && !e.repeat) spaceDown = !swallow;
      }
      if (e.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      const active = document.activeElement;
      // The dialog itself, focused after a tap, is no place in the order.
      const outside = !dialog.contains(active) || active === dialog;
      if (e.shiftKey ? outside || active === first : outside || active === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    // Firefox has clicked on a Space’s keyup even when its keydown was cancelled.
    const spaceUp = (e: KeyboardEvent) => {
      if (e.key !== ' ') return;
      const button = e.target instanceof Element ? e.target.closest('button') : null;
      if (!spaceDown && button && onTop()?.contains(button)) e.preventDefault();
      spaceDown = false;
    };
    /** Where the focus last was in this dialog. */
    let held: HTMLElement | null = null;
    let pointerDown = false;
    /** The last press was a finger’s or a pen’s. */
    let touch = false;
    const bringBack = () => {
      const dialog = ref.current?.closest<HTMLElement>(MODAL);
      const to = held ?? ref.current;
      // The dialog takes the focus for a button that is gone (“Remove”) or disabled (“Save”), and
      // for a field a finger or pen tapped away from, so its keyboard stays away.
      if (
        dialog &&
        to &&
        (!to.isConnected || to.matches(':disabled') || (touch && to.matches('input, textarea')))
      ) {
        if (!dialog.hasAttribute('tabindex')) {
          dialog.tabIndex = -1;
          dialog.style.outline = 'none';
        }
        dialog.focus({ preventScroll: true });
      } else to?.focus({ preventScroll: true });
    };
    // What is behind takes no focus, the page's title (#1184) or a dialog underneath, and nor
    // does the backdrop around this dialog, where Enter would do nothing.
    const takeBack = ({ target }: FocusEvent) => {
      if (!(target instanceof HTMLElement)) return;
      const own = ref.current?.closest(MODAL);
      if (own?.contains(target) && target !== own) held = target;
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
    const press = (e: PointerEvent) => {
      pointerDown = true;
      touch = e.pointerType !== 'mouse';
    };
    const release = () => {
      pointerDown = false;
      setTimeout(fallen);
    };
    const left = ({ relatedTarget }: FocusEvent) => {
      if (!relatedTarget && !pointerDown) setTimeout(fallen);
    };
    // A button enabled again says nothing by itself, nor, in some browsers, one removed.
    // A press still held waits for its release, which looks again.
    const changed = new MutationObserver(() => pointerDown || fallen());
    const own = ref.current?.closest(MODAL);
    if (own)
      changed.observe(own, { subtree: true, childList: true, attributeFilter: ['disabled'] });
    document.addEventListener('focusout', left);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    document.addEventListener('keydown', keepInside);
    document.addEventListener('keyup', spaceUp);
    document.addEventListener('focusin', takeBack);
    return () => {
      document.removeEventListener('keydown', keepInside);
      document.removeEventListener('keyup', spaceUp);
      document.removeEventListener('focusin', takeBack);
      document.removeEventListener('focusout', left);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
      changed.disconnect();
      closedAt = now();
      // The button that opened it may be gone with what it did (a chest opened, a round over):
      // then the page's title, where a new page's focus starts too.
      if (before?.isConnected && before !== document.body) before.focus();
      else document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
