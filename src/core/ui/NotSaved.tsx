import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SaveStatus, SubjectApi } from '../subject.ts';
import { Button } from './Button.tsx';
import { DialogPanel } from './Panel.tsx';
import { moveFocus } from './screenFocus.ts';
import { noticeSpot, useNoticeSpot } from './noticeSpot.ts';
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

  const spot = useNoticeSpot();
  // Where the spot can’t make room (large text), the message goes back to where the screen put it:
  // it must not push a key from under a thumb.
  useLayoutEffect(() => {
    const held = spot?.parentElement;
    if (held && held.scrollHeight > held.clientHeight + 1) noticeSpot(null);
  }, [spot, status]);
  const said = (
    <>
      {(status === 'kept' || status === 'open') && (
        <div className="lesson__warning not-saved">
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
  return spot ? createPortal(said, spot) : said;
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
