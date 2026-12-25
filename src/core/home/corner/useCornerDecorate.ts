// Opening Decorate in the corner room (#1025), and the browser’s Back while it is open (#1387).
import { useEffect, useRef, useState } from 'react';

/** Marks the history entry Decorate adds, at the same address, for Back to take. */
const MARK = 'wmDecorate';
const marked = () => !!(window.history.state as Record<string, unknown> | null)?.[MARK];
// Our own step back isn't the player's Back.
let dropping = false;
/** Takes that entry out again, when Decorate closes some other way; then `after`. */
export function dropBackStep(after?: () => void) {
  if (!marked()) return after?.();
  dropping = true;
  window.addEventListener(
    'popstate',
    () => {
      dropping = false;
      after?.();
    },
    { once: true },
  );
  window.history.back();
}

/** While mounted, Back asks `stays` first: true keeps the player where they are. */
export function useBackStep(stays: () => boolean) {
  const latest = useRef(stays);
  useEffect(() => {
    latest.current = stays;
  });
  useEffect(() => {
    const at = window.location.href;
    const step = () =>
      window.history.pushState({ ...(window.history.state as object), [MARK]: true }, '');
    // Mounted twice (StrictMode), it is there already.
    if (!marked()) step();
    const back = () => {
      if (!dropping && !marked() && window.location.href === at && latest.current()) step();
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
}

/** Whether Decorate is open. Focus goes back to the button that opened it. */
export function useCornerDecorate() {
  const [decorating, setDecorating] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  // A reload in Decorate, or a link out of it, leaves its entry behind: it goes.
  const tidied = useRef(false);
  useEffect(() => {
    if (!tidied.current) dropBackStep();
    tidied.current = true;
  }, []);
  useEffect(() => {
    // With a picture missing there is no Decorate: the failure line’s Reload has the focus.
    if (was.current && !decorating)
      (button.current ?? document.querySelector<HTMLElement>('.corner__failed button'))?.focus();
    was.current = decorating;
  }, [decorating]);
  return { decorating, setDecorating, button };
}
