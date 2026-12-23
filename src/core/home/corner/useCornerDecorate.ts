// Opening Decorate in the corner room (#1025).
import { useEffect, useRef, useState } from 'react';

/** Whether Decorate is open. Focus goes back to the button that opened it. */
export function useCornerDecorate() {
  const [decorating, setDecorating] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !decorating) button.current?.focus();
    was.current = decorating;
  }, [decorating]);
  return { decorating, setDecorating, button };
}
