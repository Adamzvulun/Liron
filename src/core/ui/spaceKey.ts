// Where Space is a lesson’s own key (the sending key, a gap in a Koch run), a button the focus was
// brought to by keyboard still takes it, as buttons do. One a click or tap left the focus on
// doesn’t (#1574). `:focus-visible` can’t tell at the key press: the press itself turns it on.

/** Buttons a finger or mouse used, until the keyboard reaches them again. */
const pointed = new WeakSet<Element>();
/** The last press was one inside a dialog: what gets the focus back was left by it. */
let fromDialog = false;

if (typeof document !== 'undefined') {
  const inDialog = (e: Element) => !!e.closest('[role="dialog"]');
  document.addEventListener(
    'pointerdown',
    ({ target }) => {
      if (!(target instanceof Element)) return;
      fromDialog = inDialog(target);
      const button = target.closest('button');
      if (button && !fromDialog) pointed.add(button);
    },
    true,
  );
  document.addEventListener('keydown', () => (fromDialog = false), true);
  document.addEventListener(
    'focusin',
    ({ target }) => {
      if (!(target instanceof Element)) return;
      // Reached by Tab, or given back after a key: the keyboard’s again.
      if (target.matches(':focus-visible')) pointed.delete(target);
      else if (fromDialog && !inDialog(target)) pointed.add(target);
    },
    true,
  );
}

/**
 * Is this Space the focused button’s? If a click or tap left the focus there, no: the focus is
 * let go of, so no ring says the button would take it.
 */
export function spaceIsForButton(target: EventTarget | null): boolean {
  const button = target instanceof Element ? target.closest('button') : null;
  if (!button) return false;
  if (!pointed.has(button)) return true;
  button.blur();
  return false;
}
