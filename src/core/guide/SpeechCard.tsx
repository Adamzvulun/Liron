import { useEffect, useState, type MouseEvent as PressEvent } from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { Button } from '../ui/Button.tsx';
import { NOUR, NOUR_LOOK } from './nour.ts';
import { wayOn, type Point } from './words.ts';
import './guide.css';

/** How long a double press lasts: as long as the Arabic drills give it (doubleTap.ts). */
const DOUBLE_PRESS_MS = 500;

/**
 * The next card is smaller, or gone, so a second press would land on what stood under the first:
 * pointer presses do nothing for a moment. Keys (`detail` 0) pass. It takes itself off, also
 * after the card is gone.
 */
function holdPresses() {
  const hold = (e: MouseEvent) => {
    if (e.detail === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('click', hold, true);
  setTimeout(() => window.removeEventListener('click', hold, true), DOUBLE_PRESS_MS);
}

export interface Line {
  text: string;
  /** What glows while the line shows. */
  point?: Point;
}

/**
 * Nour speaking (the-guide.md §3.2, #409): a card under the top (in the bar's place on an upright phone), never a dialog, so it traps no
 * focus and the square stays usable. While a line shows, the thing it names glows: the page's
 * root carries `data-guide-point`, and guide.css rings the matching part of the screen.
 */
export function SpeechCard({
  lines,
  begin,
  next,
  done,
  skip,
  hold,
  onDone,
}: {
  lines: readonly Line[];
  /** The button on the meeting, the step that points at Nour. */
  begin?: string;
  next: string;
  done: string;
  skip?: string;
  /** Hold pointer presses for a moment after each press on the card (the welcome). */
  hold?: boolean;
  /** Called once, when the last line is closed or the player skips. */
  onDone: () => void;
}) {
  const [at, setAt] = useState(0);
  const line = lines[at];
  const point = line?.point;
  useEffect(() => {
    const root = document.documentElement;
    if (point) root.dataset.guidePoint = point;
    else delete root.dataset.guidePoint;
    return () => {
      delete root.dataset.guidePoint;
    };
  }, [point]);
  // Very large text: an upright view slides down, and Nour, met above the card, goes up with it.
  useEffect(() => {
    const view = document.querySelector('.city__view');
    const content = view?.firstElementChild;
    if (point !== 'nour' || !view || !content || typeof ResizeObserver === 'undefined') return;
    // Told at once and at each new height: a square that opens with the card hasn’t its own yet.
    const sized = new ResizeObserver(() => view.scrollTo({ top: view.scrollHeight }));
    sized.observe(content);
    return () => sized.disconnect();
  }, [point]);
  if (!line) return null;
  const last = at === lines.length - 1;
  // Meeting Nour (#963): the big portrait and their job under the name.
  const meet = point === 'nour';
  const press = (e: PressEvent, then: () => void) => {
    if (hold && e.detail > 0) holdPresses();
    then();
  };
  return (
    <section
      className={`guide wood-board${meet ? ' guide--meet' : ''}`}
      aria-label={`${NOUR}, the lamplighter`}
    >
      <Avatar look={NOUR_LOOK} view="portrait" className="guide__face" />
      <div className="guide__body">
        <p className="guide__name">{NOUR}</p>
        {meet && <p className="guide__job">The lamplighter</p>}
        <p className="guide__text" role="status">
          {line.text}
        </p>
        <div className="guide__buttons">
          {skip && !last && (
            <Button kind="quiet" onClick={(e) => press(e, onDone)}>
              {skip}
            </Button>
          )}
          <Button
            onClick={(e) => {
              // At very large text the card scrolls: the next line starts at its top (#1700).
              e.currentTarget.closest('section')?.scrollTo(0, 0);
              press(e, last ? onDone : () => setAt(at + 1));
            }}
          >
            {wayOn(lines, at, { begin, next, done })}
          </Button>
        </div>
      </div>
    </section>
  );
}
