import { useCallback, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { navigate } from '../router.ts';
import { unsentWork } from '../staleTab.ts';
import { Button } from './Button.tsx';
import { reloadWarning, useSaveFirst } from './useSaveFirst.ts';
import './reload.css';

const reload = () => window.location.reload();

/**
 * The second button under a warning that something isn't saved (#1224, #1244): goes on anyway.
 * Once it is gone (the save got through), a keyboard on it goes `back`.
 */
export function Anyway({
  back,
  onPress,
  children,
}: {
  back: RefObject<HTMLElement | null>;
  onPress: () => void;
  children: ReactNode;
}) {
  const shownAt = useRef(0);
  // Notes when it came.
  const came = useCallback(
    (el: HTMLButtonElement | null) => {
      shownAt.current = performance.now();
      return () => {
        if (el === document.activeElement) back.current?.focus();
      };
    },
    [back],
  );
  return (
    // A tap or click in its first moment does nothing: the second of a double tap may land here as
    // the lines move (as Panel's `settle`). Keys work at once.
    <Button
      kind="plain"
      ref={came}
      onClick={(e) => {
        if (e.detail > 0 && e.timeStamp - shownAt.current < 400) return;
        onPress();
      }}
    >
      {children}
    </Button>
  );
}

/**
 * "Reload", beside a message about something that failed: with something unsaved it says so
 * instead (#1224). Put it where a new sentence is announced, such as inside an alert.
 */
export function Reload({
  calm,
  warning,
  anyway = false,
  home = false,
  inApp = false,
}: {
  /** Said only while nothing is known to be unsaved: beside the warning it would contradict it. */
  calm?: string;
  /** Or built from what would save it, so it follows as halls are saved. */
  warning?: string | ((lesson: string) => ReactNode);
  /** After a crash the player may not be able to play on, so they can still reload. */
  anyway?: boolean;
  /** A way to the square, loading the page afresh. */
  home?: boolean;
  /**
   * The app still runs around this: with something unsaved, the way to the square goes there inside
   * the app and keeps it. Without, loading it takes the same care as "Reload".
   */
  inApp?: boolean;
}) {
  const { unsaved, mayLeave } = useSaveFirst();
  const button = useRef<HTMLButtonElement>(null);
  // A small box may scroll: the button stays in sight under the new sentence.
  const warned = !!unsaved;
  useLayoutEffect(() => {
    if (warned) button.current?.scrollIntoView({ block: 'nearest' });
  }, [warned]);
  const said = (lesson: string) => {
    const words = typeof warning === 'string' ? warning : (warning ?? reloadWarning)(lesson);
    return typeof words === 'string' ? `${words} ` : words;
  };
  return (
    <>
      {unsaved ? said(unsaved) : calm && `${calm} `}
      {home && (
        <>
          <a
            href="/"
            onClick={(e) => {
              // A new tab leaves this page as it is.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              if (inApp ? !unsentWork() : mayLeave()) return;
              e.preventDefault();
              if (inApp) navigate('/');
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
      {!!unsaved && anyway && (
        // On a line of its own, so it never comes up under a pointer resting on "Reload".
        <span className="reload-anyway">
          <Anyway back={button} onPress={reload}>
            Reload anyway
          </Anyway>
        </span>
      )}
    </>
  );
}
