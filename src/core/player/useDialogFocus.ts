import { useEffect, useRef, useState, type KeyboardEvent as PressEvent } from 'react';
import { isLost, moveFocus, screenSpot } from '../ui/screenFocus.ts';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';

const MODAL = '[aria-modal="true"]';

/**
 * A second Enter or Space this soon after a dialog opened or closed was meant for what opened or
 * closed it. A press swallowed for it starts the time again, so a mashed key takes a pause.
 */
export const DOUBLE_PRESS_MS = 400;
let changedAt = -Infinity;
/** The clock an event’s `timeStamp` is on. */
const now = () => new Event('now').timeStamp;
// When it was pressed, not handled: a phone busy drawing the next screen handles it late. One
// pressed before that dialog opened or closed is too soon too.
const again = (e: KeyboardEvent) => e.repeat || e.timeStamp - changedAt < DOUBLE_PRESS_MS;

/** The fields a finger or pen gets a keyboard for. */
const TYPED =
  'textarea, input:not([type="radio"], [type="checkbox"], [type="range"], [type="button"], [type="submit"])';

/**
 * The page after a dialog closed: the key that closed it, still held or doubled, presses nothing
 * there either (a held Enter on Close opened the panel again). The first fresh press takes this off.
 */
let spaceHeldBack = false;
let spaceDown = false;
/** The last key pressed, forgotten at a click. */
let lastKey = '';
if (typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (e) => {
      lastKey = e.key;
      if (e.key === ' ') spaceDown = true;
      // What a key closes wasn't closed by a tap. And a press by key ends a double tap, as a tap
      // elsewhere does. Its keydown says so, not its click: a script's click looks the same.
      lastTap = closedBy = null;
    },
    true,
  );
  document.addEventListener('keyup', (e) => e.key === ' ' && (spaceDown = false), true);
  document.addEventListener('pointerdown', () => (lastKey = ''), true);
}
/** The last click of a finger or mouse, and the one a dialog closed by. */
type Tap = { at: number; x: number; y: number; within?: number; again?: true };
/** Until then no tap or click in `heldIn` presses anything (`holdTaps`). */
let heldUntil = -Infinity;
let heldIn: Element | null = null;
let lastTap: Tap | null = null;
let closedBy: Tap | null = null;
/** Is this the second tap? For what hears `pointerdown`, which no cancelled click stops. */
export const tapHeldBack = (e: { timeStamp: number; clientX: number; clientY: number }) =>
  !!closedBy &&
  e.timeStamp - closedBy.at < 500 &&
  Math.hypot(e.clientX - closedBy.x, e.clientY - closedBy.y) < (closedBy.within ?? 40);

/**
 * The second tap of a double tap on a dialog's way back presses nothing on what lay under it,
 * another dialog included (#1194): soon after, on the same spot. The first tap swallowed starts the
 * time again, so a third presses nothing either (#1463); only the first, so whoever taps on quickly
 * isn’t held for as long as they tap. A tap elsewhere or later, and the keyboard, are untouched.
 */
function tapped(e: MouseEvent) {
  // A click from the keyboard or a script is no tap.
  if (e.detail === 0) {
    if (e.type === 'click') lastTap = null;
    return;
  }
  if (e.timeStamp < heldUntil && (!heldIn || heldIn.contains(e.target as Node))) {
    e.preventDefault();
    e.stopPropagation();
  } else if (closedBy && tapHeldBack(e)) {
    // Cancelled at mousedown too, so nothing there takes the focus.
    e.preventDefault();
    e.stopPropagation();
    if (!closedBy.again) closedBy = { ...closedBy, at: e.timeStamp, again: true };
  } else if (e.type === 'click') {
    // One that gets through ends the double tap: after it, the first spot is a fresh one.
    closedBy = null;
    lastTap = { at: e.timeStamp, x: e.clientX, y: e.clientY };
  }
}
if (typeof window !== 'undefined') {
  // Before React, and anything else on the page, hears it.
  window.addEventListener('mousedown', tapped, true);
  window.addEventListener('click', tapped, true);
}
/** The key that changed the page: after a click or Escape, nothing is doubled. */
let heard = '';
const doubled = (e: KeyboardEvent) => e.repeat || (e.key === heard && again(e));
function pageDown(e: KeyboardEvent) {
  // With a dialog open, its own guard has the key.
  if (topDialog()) return;
  // Another key (Tab to another control) or a fresh press: nothing is doubled any more.
  if ((e.key !== 'Enter' && e.key !== ' ') || !doubled(e)) {
    document.removeEventListener('keydown', pageDown);
    document.removeEventListener('keyup', pageUp);
    return;
  }
  if (!(e.target instanceof Element && e.target.closest('button, a'))) return;
  e.preventDefault();
  changedAt = now();
  if (e.key === ' ') spaceHeldBack = true;
}
/**
 * For an Enter or Space the page handles itself, on what is no button or link, so before
 * `pageDown` can stop it: was it meant for the dialog that just closed?
 */
export function meantForDialog(e: KeyboardEvent) {
  if (!doubled(e)) return false;
  changedAt = now();
  return true;
}
// Firefox again: a Space held back mustn't click on its release.
function pageUp(e: KeyboardEvent) {
  if (e.key !== ' ' || !spaceHeldBack) return;
  e.preventDefault();
  spaceHeldBack = false;
}

/**
 * For what arrives by itself and moves the buttons in `within`: a tap or click there just after
 * presses nothing.
 */
export const holdTaps = (within: Element | null = null) => {
  heldIn = within;
  heldUntil = now() + DOUBLE_PRESS_MS;
};

/**
 * For what a tap closes or leaves that is no dialog, a card or a screen: the same, under it.
 * `within` is how near the second tap must land, for a screen with targets closer than usual.
 */
export const guardTap = (within?: number) => {
  closedBy = lastTap && { ...lastTap, within };
};

/**
 * For a screen whose buttons move what is under the finger, on its `onClickCapture`: the second of
 * a double tap on any of its buttons or links presses nothing. Fields keep their double click.
 */
export function guardButtons(e: { target: EventTarget }) {
  if (e.target instanceof Element && e.target.closest('button, a')) guardTap();
}

/**
 * After a dialog closed, or a key changed the screen: that press, held or doubled, takes nothing
 * on the page. With `heldOnly`, for a button that takes the focus within a lesson: only the key
 * still held, so a quick player’s next fresh press is taken.
 */
export function guardPage(heldOnly = false) {
  // “Held only” takes nothing away from a full guard set a moment before (a lesson’s new card).
  if (!heldOnly || now() - changedAt >= DOUBLE_PRESS_MS) heard = heldOnly ? '' : lastKey;
  if (!heldOnly) changedAt = now();
  // A Space clicks when let go: one held across the change clicks nothing (#1708).
  if (spaceDown) spaceHeldBack = true;
  // Added once however many close: the same functions.
  document.addEventListener('keydown', pageDown);
  document.addEventListener('keyup', pageUp);
}

/**
 * The rules inside an open dialog: a held or doubled Enter or Space on a button or link of it
 * presses nothing. Firefox has clicked on a Space’s keyup even when its keydown was cancelled, so
 * that release is cancelled too.
 */
function dialogGuard() {
  /** A Space this dialog saw go down, and let through. */
  let spaceDown = false;
  return {
    down(e: KeyboardEvent, dialog: Element) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const press = e.target instanceof Element ? e.target.closest('button, a') : null;
      const swallow = again(e) && !!press && dialog.contains(press);
      if (swallow) {
        e.preventDefault();
        changedAt = now();
        // The dialog may be gone by the release (the Keeper’s room shuts a moment after its key).
        if (e.key === ' ' && !e.repeat) spaceHeldBack = true;
      }
      if (e.key === ' ' && !e.repeat) spaceDown = !swallow;
    },
    up(e: KeyboardEvent, dialog: Element | null) {
      if (e.key !== ' ') return;
      // Still open at the release, so the dialog answers for it.
      if (dialog) spaceHeldBack = false;
      const button = e.target instanceof Element ? e.target.closest('button') : null;
      if (!spaceDown && button && dialog?.contains(button)) e.preventDefault();
      spaceDown = false;
    },
  };
}

/**
 * For a dialog that keeps its own focus (the Keeper’s sheet): the same guard against a held or
 * doubled press, inside it and as it opens and shuts. Put these on the dialog’s element.
 */
export function useDoublePress() {
  const [guard] = useState(dialogGuard);
  useEffect(() => {
    changedAt = now();
    return guardPage;
  }, []);
  return {
    onKeyDown(e: PressEvent) {
      guard.down(e.nativeEvent, e.currentTarget);
    },
    onKeyUp(e: PressEvent) {
      guard.up(e.nativeEvent, e.currentTarget);
    },
  };
}

/**
 * The dialog on top: the last in the page, where celebrations come (App.tsx). One painted over a
 * dialog that follows it would break this: the Keeper's sheet over the first page, which App.tsx
 * therefore keeps closed until the sheet is.
 */
const topDialog = () => [...document.querySelectorAll(MODAL)].at(-1);

/**
 * A dialog's focus: its main button (or the dialog itself, where long words come first) takes
 * focus when it opens, Tab and Shift+Tab stay inside
 * the dialog while it's open (the page behind takes no focus), and focus goes back to where it
 * was when it closes, so a keyboard or screen-reader player isn't dropped at the top of the page
 * or behind the overlay (review, 2026-11-15). With two open, only the one on top takes and holds
 * the focus. Focus that falls out of it goes back to where it was inside, or to the dialog itself
 * if that is gone or disabled: Escape is still heard, and Enter presses nothing. A held or doubled
 * Enter or Space presses nothing either (#1194): a level-up over a rank card took the rank unseen,
 * and what opened a dialog shut it again. After a finger or pen, a field doesn't get the focus
 * back: its keyboard can be tapped away. Nor does one while words are selected, which focusing it
 * would clear.
 * Attach the returned ref to the button, inside the `aria-modal` element, or to that element.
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
    // One that opens under another starts no time: the player didn't see it come.
    if (onTop()) {
      ref.current?.focus();
      changedAt = now();
    }
    const guard = dialogGuard();
    const keepInside = (e: KeyboardEvent) => {
      const dialog = onTop();
      if (!dialog) return;
      guard.down(e, dialog);
      // A tap on plain words leaves the focus on the page until it is brought back a moment later:
      // an Escape pressed in between is passed on to the dialog.
      if (e.key === 'Escape' && e.target === document.body && !e.defaultPrevented) {
        e.preventDefault(); // one Escape, one dialog
        bringBack();
        const to = document.activeElement;
        if (to && dialog.contains(to))
          to.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, repeat: e.repeat }),
          );
        return;
      }
      if (e.key !== 'Tab') return;
      // What a closed `details` folds away takes no focus, so it is no end of the round.
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => !el.closest('details:not([open]) > :not(summary)'),
      );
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
    const spaceUp = (e: KeyboardEvent) => guard.up(e, onTop() ?? null);
    /** Where the focus last was in this dialog. */
    let held: HTMLElement | null = null;
    let pointerDown = false;
    /** The last press was a finger’s or a pen’s. */
    let touch = false;
    const bringBack = () => {
      const dialog = ref.current?.closest<HTMLElement>(MODAL);
      const to = held ?? ref.current;
      // The dialog takes the focus for a button that is gone (“Remove”) or disabled (“Save”), for a
      // field a finger or pen tapped away from, so its keyboard stays away, and for a field while
      // words are selected, so they stay.
      if (
        dialog &&
        to &&
        (!to.isConnected ||
          to.matches(':disabled') ||
          (to.matches(TYPED) && (touch || getSelection()?.isCollapsed === false)))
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
      // The body, or the backdrop around the dialog.
      if (dialog && document.activeElement?.contains(dialog)) bringBack();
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
      guardPage();
      guardTap();
      // The button that opened it may be gone with what it did (a chest opened, a round over),
      // or only a hidden title had the focus: then this screen's own place, else the page's title.
      if (before?.isConnected && !isLost(before)) before.focus();
      else moveFocus(screenSpot() ?? document.querySelector('h1[tabindex]'));
    };
  }, []);
  return ref;
}
