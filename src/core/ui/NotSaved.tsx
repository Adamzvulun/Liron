import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
} from 'react';
import type { SaveStatus, SubjectApi } from '../subject.ts';
import { guardTap, holdTaps } from '../player/useDialogFocus.ts';
import { Button } from './Button.tsx';
import { claimed as anyClaim, subscribeClaims } from './savesClaim.ts';
import { DialogPanel } from './Panel.tsx';
import { moveFocus } from './screenFocus.ts';
import { leaveSpot, placeNotice, unstyle, useNoticeSpot } from './noticeSpot.ts';
import './notSaved.css';

// Each is drawn as a `lesson__warning`, below (tests/save-warnings.test.ts).
const LINES = {
  kept: 'Not saved yet. It’s kept on this device, and Waymark tries again by itself.',
  open: 'Not saved yet. Keep this page open: Waymark tries again by itself.',
  sending: 'Not saved yet. It’s kept on this device, and Waymark is still sending it.',
  'sending-open': 'Not saved yet. Keep this page open: Waymark is still sending it.',
};

/** The keyboard on a stuck box’s button: scrolled to the box’s own place, as the browser may not. */
function showAll(e: FocusEvent<HTMLButtonElement>) {
  const box = e.currentTarget.parentElement;
  if (!box || !e.currentTarget.matches(':focus-visible')) return;
  box.style.position = 'static';
  box.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  box.style.position = '';
}

/**
 * What a screen says when a round didn't get through (#1698), or has had no answer for a while
 * (#1887): that it waits, a way to send it now if it isn't on its way, and that it got through once
 * it has. Its box is the hall's own warning. `result`: the one after a result’s buttons. `after`:
 * a screen’s own, standing after its controls as a result’s does.
 */
export function NotSaved({
  api,
  result = false,
  after = false,
}: {
  api: Pick<SubjectApi, 'watchSaves' | 'saveNow'>;
  result?: boolean;
  after?: boolean;
}) {
  // Standing after everything there is to press.
  const late = result || after;
  const claimed = useSyncExternalStore(subscribeClaims, anyClaim, () => false);
  const [status, setStatus] = useState<SaveStatus>(null);
  // Only what was seen waiting is later said to be saved.
  const [waited, setWaited] = useState(false);
  const [trying, setTrying] = useState(false);
  useEffect(
    () =>
      api.watchSaves((now) => {
        setStatus(now);
        if (now && now !== 'saved' && now !== 'newest') setWaited(true);
        // Saved while a result’s box stood in for this one: that one says so.
        else if (now === 'saved' && !result && anyClaim()) setWaited(false);
      }),
    [api, result],
  );
  // The next screen may show its box elsewhere: the second of a double tap presses nothing there.
  useEffect(() => (result ? guardTap : undefined), [result]);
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

  // After the buttons it may sit over what is under the bottom edge. Where its button comes with
  // it, a finger already on its way there presses nothing; on a box that was up, it takes nothing.
  const waiting = status === 'saved' || status === 'newest' ? null : status;
  const canSend = waiting === 'kept' || waiting === 'open';
  const warning = useRef<HTMLDivElement>(null);
  const wasUp = useRef(false);
  useEffect(() => {
    if (late && canSend && !wasUp.current) holdTaps(warning.current);
    wasUp.current = !!waiting;
  }, [late, canSend, waiting]);

  // Stuck at the bottom edge, only its top shows: the edge is set by how tall it is (notSaved.css).
  useLayoutEffect(() => {
    const box = warning.current ?? (saved ? line.current : null);
    if (!late || !box || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() =>
      box.style.setProperty('--tall', `${box.offsetHeight}px`),
    );
    watch.observe(box);
    return () => watch.disconnect();
  });

  // On a desk with a spot for it, the message is laid over the spot at each draw.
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
  if (claimed && !result) return null;
  const stands = late ? ' not-saved--late' : '';
  return (
    <>
      {waiting && (
        <div className={`lesson__warning not-saved${stands}`} ref={warning}>
          <p role="alert">{LINES[waiting]}</p>
          {canSend && (
            <Button
              kind="plain"
              ref={button}
              busy={trying}
              onFocus={late ? showAll : undefined}
              onClick={() => {
                setTrying(true);
                void api.saveNow().finally(() => setTrying(false));
              }}
            >
              {/* “Try again” on a result is the round’s or trial’s own (#1887). */}
              {result ? 'Save now' : 'Try again'}
            </Button>
          )}
        </div>
      )}
      {/* Always there, so a screen reader says the text when it comes. */}
      <p
        className={saved ? `lesson__warning not-saved not-saved--done${stands}` : 'visually-hidden'}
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
