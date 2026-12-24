import { useLayoutEffect, useRef } from 'react';

/** For a box our keys type into: it isn't focused then, so it would show the start of your line.
 * Scrolls to the end when the text changes; a caret put in the middle is left alone. */
export function useShowNewest(value: string) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const input = ref.current;
    if (input && input.selectionStart === value.length) input.scrollLeft = -input.scrollWidth;
  }, [value]);
  return ref;
}
