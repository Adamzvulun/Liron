import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { reloadWarning, useSaveFirst } from './useSaveFirst.ts';
import './place-wait.css';

/** How long a wait is, before it is too long. */
export const LATE_AFTER_MS = 10_000;

/**
 * A place's waiting line, while its code loads or its first answer is awaited (#1204). Neither is
 * ever given up on, so after 10 seconds it says so and offers a reload; what was asked for may
 * still arrive. In the startup script: a fallback can't depend on a file that never comes.
 */
export function PlaceWait({
  of,
  className,
  quiet = false,
  onLeave,
  children,
}: {
  /** What is awaited, told apart in a failed browser test's report. */
  of: 'code' | 'answer';
  /** The line's class in its place. */
  className: string;
  /** Nothing to see until it is late: for a wait that showed nothing before, so none flashes. */
  quiet?: boolean;
  /** For a wait with no other way out: offered with the reload, once it is late. */
  onLeave?: () => void;
  children: ReactNode;
}) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  const box = useRef<HTMLDivElement>(null);
  const { unsaved, mayLeave } = useSaveFirst();
  // The place opening takes the button away: a keyboard on it goes to the place's title, not nowhere.
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (el?.contains(document.activeElement))
        document.querySelector<HTMLElement>('h1[tabindex]')?.focus();
    };
  }, []);
  // A way out that comes late, below a line in sight, is brought into sight too.
  useEffect(() => {
    if (late && onLeave) box.current?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it turns late
  }, [late]);
  const again = () => {
    if (mayLeave()) window.location.reload();
  };
  return (
    <div className="place-wait" ref={box}>
      <p
        className={`${className} place-wait__line place-wait--${of}${quiet && !late ? ' visually-hidden' : ''}`}
        role="status"
      >
        {children}
        {late && ' This is taking longer than it should.'}
        {unsaved && ` ${reloadWarning(unsaved)}`}
      </p>
      {late && (
        <Button kind="plain" onClick={again}>
          Try again
        </Button>
      )}
      {late && onLeave && (
        <Button kind="quiet" onClick={onLeave}>
          Leave
        </Button>
      )}
    </div>
  );
}
