// Opening Decorate in the corner room (#1025).
import { useEffect, useRef, useState } from 'react';
import { useBackTidy } from '../../ui/backStep.ts';

/** Whether Decorate is open. Focus goes back to the button that opened it. */
export function useCornerDecorate() {
  const [decorating, setDecorating] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  // Set as Decorate closes itself under a player who is on the way out.
  const wayOutRef = useRef(false);
  useBackTidy();
  useEffect(() => {
    // With a picture missing there is no Decorate: the failure line’s Reload has the focus.
    if (was.current && !decorating) {
      const out = wayOutRef.current && document.querySelector<HTMLElement>('.corner__back');
      wayOutRef.current = false;
      (
        out ||
        button.current ||
        document.querySelector<HTMLElement>('.corner__failed button')
      )?.focus();
    }
    was.current = decorating;
  }, [decorating]);
  return { decorating, setDecorating, button, wayOutRef };
}
