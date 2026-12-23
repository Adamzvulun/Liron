import { useCallback, useLayoutEffect, useRef } from 'react';
import { Button } from './Button.tsx';
import { UNSAVED, useSaveFirst } from './useSaveFirst.ts';
import './reload.css';

const reload = () => window.location.reload();

/**
 * "Reload", beside a message about something that failed: with something unsaved it says so
 * instead (#1224). Put it where a new sentence is announced, such as inside an alert.
 */
export function Reload({
  calm,
  warning = UNSAVED,
  anyway = false,
  home = false,
}: {
  /** Said only while nothing is known to be unsaved: beside the warning it would contradict it. */
  calm?: string;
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
  const shownAt = useRef(0);
  // Notes when "Reload anyway" came. Once the save gets through it goes, and a keyboard on it
  // goes to "Reload".
  const anywayRef = useCallback((el: HTMLButtonElement | null) => {
    shownAt.current = performance.now();
    return () => {
      if (el === document.activeElement) button.current?.focus();
    };
  }, []);
  return (
    <>
      {unsaved ? `${warning} ` : calm && `${calm} `}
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
      <Button
        kind="plain"
        ref={button}
        className="reload-first"
        onClick={() => mayLeave() && reload()}
      >
        Reload
      </Button>
      {unsaved && anyway && (
        // On a line of its own, so it never comes up under a pointer resting on "Reload".
        <span className="reload-anyway">
          {/* A tap or click in its first moment does nothing: the second of a double tap may land
              here as the lines move (as Panel's `settle`). Keys work at once. */}
          <Button
            kind="plain"
            ref={anywayRef}
            onClick={(e) => {
              if (e.detail > 0 && e.timeStamp - shownAt.current < 400) return;
              reload();
            }}
          >
            Reload anyway
          </Button>
        </span>
      )}
    </>
  );
}
