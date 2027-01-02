import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SaveStatus, SubjectApi } from '../subject.ts';
import { Button } from './Button.tsx';
import { DialogPanel } from './Panel.tsx';
import { moveFocus } from './screenFocus.ts';
import { leaveSpot, placeNotice, unstyle, useNoticeSpot } from './noticeSpot.ts';
import './notSaved.css';

/**
 * What a screen says when a round didn't get through (#1698): that it waits, a way to send it now,
 * and that it got through once it has. Its box is the hall's own warning.
 */
export function NotSaved({ api }: { api: SubjectApi }) {
  const [status, setStatus] = useState<SaveStatus>(null);
  // Only what was seen waiting is later said to be saved.
  const [waited, setWaited] = useState(false);
  const [trying, setTrying] = useState(false);
  useEffect(
    () =>
      api.watchSaves((now) => {
        setStatus(now);
        if (now === 'kept' || now === 'open') setWaited(true);
      }),
    [api],
  );
  const saved = status === 'saved' && waited;
  // The keyboard on a button that goes away moves to the line that replaces it.
  const lost = useRef(false);
  const button = useCallback((el: HTMLButtonElement | null) => {
    return () => {
      lost.current = el === document.activeElement;
    };
  }, []);
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (saved && lost.current && line.current) moveFocus(line.current);
  }, [saved]);

  // On a desk with a spot for it, the message is laid over the spot at each draw.
  const warning = useRef<HTMLDivElement>(null);
  const spot = useNoticeSpot();
  const placed = useRef<{ box: HTMLElement; spot: HTMLElement } | null>(null);
  useLayoutEffect(() => {
    const box = warning.current ?? (saved ? line.current : null);
    const was = placed.current;
    // The room is handed back only when the message or its desk goes (noticeSpot.ts).
    if (was && (!box || was.spot !== spot)) leaveSpot(was.box, was.spot);
    // “It’s saved now.” takes the warning’s place: the old box only loses its styles.
    else if (was && was.box !== box) unstyle(was.box);
    placed.current = box && spot ? { box, spot } : null;
    if (!box || !spot) return;
    const place = () => placeNotice(box, spot);
    place();
    // A new screen size fits anew, once the desk has let go of its height.
    let frame = 0;
    let width = window.innerWidth;
    const resized = () => {
      // Only a new width wraps the words anew: a phone’s bars coming and going keep the room.
      if (window.innerWidth !== width) delete spot.dataset.tallest;
      // Kept here too: the message may not be drawn again before the next resize.
      width = window.innerWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener('resize', resized);
    // What stands over the spot may change its height after this.
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    for (const el of spot.parentElement?.children ?? []) if (el !== spot) watch?.observe(el);
    return () => {
      window.removeEventListener('resize', resized);
      cancelAnimationFrame(frame);
      watch?.disconnect();
    };
  });
  useLayoutEffect(
    () => () => {
      const was = placed.current;
      if (was) leaveSpot(was.box, was.spot);
    },
    [],
  );
  return (
    <>
      {(status === 'kept' || status === 'open') && (
        <div className="lesson__warning not-saved" ref={warning}>
          <p role="alert">
            {status === 'kept'
              ? 'Not saved yet. It’s kept on this device, and Waymark tries again by itself.'
              : 'Not saved yet. Keep this page open: Waymark tries again by itself.'}
          </p>
          <Button
            kind="plain"
            ref={button}
            busy={trying}
            onClick={() => {
              setTrying(true);
              void api.saveNow().finally(() => setTrying(false));
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {/* Always there, so a screen reader says the text when it comes. */}
      <p
        className={saved ? 'lesson__warning not-saved not-saved--done' : 'visually-hidden'}
        role="status"
        ref={line}
      >
        {saved && 'It’s saved now.'}
      </p>
    </>
  );
}

/**
 * After another device’s progress won (#1698): said once the screen has opened with it, in the
 * house dialog, so it covers no control that can still be pressed.
 */
export function Newest({ api }: { api: SubjectApi }) {
  const [status, setStatus] = useState<SaveStatus>(null);
  useEffect(() => api.watchSaves(setStatus), [api]);
  return status === 'newest' ? (
    <DialogPanel
      kicker="From another device"
      title="Your newest progress"
      go="Got it"
      onClose={api.heard}
    >
      <p>You played on another device meanwhile. This is your newest progress.</p>
    </DialogPanel>
  ) : null;
}
