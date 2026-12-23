import { useCallback, useLayoutEffect, useRef } from 'react';
import { Button } from './Button.tsx';
import { UNSAVED, useSaveFirst } from './useSaveFirst.ts';

const reload = () => window.location.reload();

/**
 * "Reload", beside a message about something that failed: with something unsaved it says so
 * instead (#1224). Put it where a new sentence is announced, such as inside an alert.
 */
export function Reload({
  warning = UNSAVED,
  anyway = false,
  home = false,
}: {
  warning?: string;
  /** After a crash the player may not be able to play on, so they can still reload. */
  anyway?: boolean;
  /** A way to the square that loads the page afresh, so it takes the same care. */
  home?: boolean;
}) {
  const { unsaved, mayLeave } = useSaveFirst();
  const button = useRef<HTMLButtonElement>(null);
  // A small box may scroll: the button stays in sight under the new sentence.
  useLayoutEffect(() => {
    if (unsaved) button.current?.scrollIntoView({ block: 'nearest' });
  }, [unsaved]);
  // Once the save gets through, "Reload anyway" goes: a keyboard on it goes to "Reload".
  const keepFocus = useCallback(
    (el: HTMLButtonElement | null) => () => {
      if (el === document.activeElement) button.current?.focus();
    },
    [],
  );
  return (
    <>
      {unsaved && `${warning} `}
      {home && (
        <>
          <a
            href="/"
            onClick={(e) => {
              // A new tab leaves this page as it is.
              if (!(e.metaKey || e.ctrlKey || e.shiftKey) && !mayLeave()) e.preventDefault();
            }}
          >
            Back to the square
          </a>{' '}
        </>
      )}
      <Button kind="plain" ref={button} onClick={() => mayLeave() && reload()}>
        Reload
      </Button>
      {unsaved && anyway && (
        <>
          {' '}
          {/* Not the second tap of a double tap, which may land here as the lines move. */}
          <Button kind="plain" ref={keepFocus} onClick={(e) => e.detail < 2 && reload()}>
            Reload anyway
          </Button>
        </>
      )}
    </>
  );
}
