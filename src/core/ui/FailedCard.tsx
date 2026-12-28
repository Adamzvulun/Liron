import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { Reload } from './Reload.tsx';
import { holdPlace, Retry, useRetry, useTries } from './retry.ts';
import { isLost, moveFocus } from './screenFocus.ts';
import './failed-card.css';

// A screen that couldn’t load what it needs reads again without loading the page (#1311): a round
// the device couldn’t keep is held only by the page.

/** As `reloadWarning`, with the way on that works here. */
const warning = (lesson: string) =>
  `Your progress isn’t all saved yet, and reloading now would lose it. Try again, then finish ${lesson} to save it.`;

/** “Try again” on a card inside mounts all of this afresh, so it reads again. */
export function RetryBoundary({ children }: { children: ReactNode }) {
  const { key, tries, again, worked } = useTries();
  useEffect(() => (key ? holdPlace() : undefined), [key]);
  const value = useMemo(() => ({ tries, again, worked }), [tries, again, worked]);
  return (
    <Retry value={value}>
      <Fragment key={key}>{children}</Fragment>
    </Retry>
  );
}

export function FailedCard({
  children,
  className = 'lesson__card wood-board',
  retry,
}: {
  /** What couldn’t be done. */
  children: string;
  className?: string;
  /** For a part of a screen that reads again by itself: it keeps its own count and focus. */
  retry?: { tries: number; again: () => void };
}) {
  const around = useRetry();
  const { tries, again } = retry ?? around;
  const card = useRef<HTMLParagraphElement>(null);
  const takesPlace = !retry;
  useLayoutEffect(() => {
    if (takesPlace && isLost(document.activeElement)) moveFocus(card.current);
  }, [takesPlace]);
  return (
    <p className={className} role="alert" ref={card}>
      {children} Check your connection.
      <span className="failed-card__ways">
        <Button onClick={() => { void again; window.location.reload(); }}>Try again</Button>
        {tries > 0 && <Reload warning={warning} />}
      </span>
    </p>
  );
}
