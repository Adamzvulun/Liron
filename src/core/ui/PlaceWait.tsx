import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { unsentWork } from '../staleTab.ts';
import { Button } from './Button.tsx';
import './place-wait.css';

const LATE_AFTER_MS = 10_000;

/**
 * A place's waiting line, while its code loads or its first answer is awaited (#1204). Neither is
 * ever given up on, so after 10 seconds it says so and offers a reload; what was asked for may
 * still arrive. In the startup script: a fallback can't depend on a file that never comes.
 */
export function PlaceWait({
  of,
  className,
  quiet = false,
  children,
}: {
  /** What is awaited, told apart in a failed browser test's report. */
  of: 'code' | 'answer';
  /** The line's class in its place. */
  className: string;
  /** Nothing to see until it is late: for a wait that showed nothing before, so none flashes. */
  quiet?: boolean;
  children: ReactNode;
}) {
  const [late, setLate] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  // Nothing tells us when a save gets through, so while the sentence shows, look.
  useEffect(() => {
    if (!unsaved) return;
    const look = setInterval(() => {
      if (!unsentWork()) setUnsaved(false);
    }, 1000);
    return () => clearInterval(look);
  }, [unsaved]);
  // The place opening takes the button away: a keyboard on it goes to the place's title, not nowhere.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (el?.contains(document.activeElement))
        document.querySelector<HTMLElement>('h1[tabindex]')?.focus();
    };
  }, []);
  const again = () => {
    if (unsentWork()) setUnsaved(true);
    else window.location.reload();
  };
  return (
    <div className="place-wait" ref={box}>
      <p
        className={`${className} place-wait__line place-wait--${of}${quiet && !late ? ' visually-hidden' : ''}`}
        role="status"
      >
        {children}
        {late && ' This is taking longer than it should.'}
        {unsaved &&
          ' Your progress isn’t all saved yet, and reloading now would lose it. Go back to the square and finish another round where you last played to save it.'}
      </p>
      {late && (
        <Button kind="plain" onClick={again}>
          Try again
        </Button>
      )}
    </div>
  );
}
