import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SaveStatus, SubjectApi } from '../subject.ts';
import { holdTaps } from '../player/useDialogFocus.ts';
import { Button } from './Button.tsx';
import { DialogPanel } from './Panel.tsx';
import { moveFocus } from './screenFocus.ts';
import './notSaved.css';

const LINES = {
  kept: 'Not saved yet. It’s kept on this device, and Waymark tries again by itself.',
  open: 'Not saved yet. Keep this page open: Waymark tries again by itself.',
  sending: 'Not saved yet. It’s kept on this device, and Waymark is still sending it.',
  'sending-open': 'Not saved yet. Keep this page open: Waymark is still sending it.',
};

// Results that have a box of their own, after their buttons (NextStep.tsx): there a screen's says
// nothing, so there is never a second one.
let results = 0;
const watching = new Set<() => void>();
const count = (by: number) => {
  results += by;
  watching.forEach((tell) => tell());
};
export function claimSaves() {
  count(1);
  return () => count(-1);
}
const subscribe = (tell: () => void) => {
  watching.add(tell);
  return () => void watching.delete(tell);
};

/**
 * What a screen says when a round didn't get through (#1698), or has had no answer for a while
 * (#1887): that it waits, a way to send it now if it isn't on its way, and that it got through once
 * it has. Its box is the hall's own warning. `result`: the one NextStep puts after the buttons.
 */
export function NotSaved({
  api,
  result = false,
}: {
  api: Pick<SubjectApi, 'watchSaves' | 'saveNow'>;
  result?: boolean;
}) {
  const claimed = useSyncExternalStore(
    subscribe,
    () => results > 0,
    () => false,
  );
  const [status, setStatus] = useState<SaveStatus>(null);
  // Only what was seen waiting is later said to be saved.
  const [waited, setWaited] = useState(false);
  const [trying, setTrying] = useState(false);
  useEffect(
    () =>
      api.watchSaves((now) => {
        setStatus(now);
        if (now && now in LINES) setWaited(true);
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

  // After the buttons it may sit over what is under the bottom edge. Where its button comes with
  // it, a finger already on its way there presses nothing; on a box that was up, it takes nothing.
  const waiting = status && status in LINES ? (status as keyof typeof LINES) : null;
  const canSend = waiting === 'kept' || waiting === 'open';
  const box = useRef<HTMLDivElement>(null);
  const wasUp = useRef(false);
  useEffect(() => {
    if (result && canSend && !wasUp.current) holdTaps(box.current);
    wasUp.current = !!waiting;
  }, [result, canSend, waiting]);

  if (claimed && !result) return null;
  const late = result ? ' not-saved--late' : '';
  return (
    <>
      {waiting && (
        <div className={`lesson__warning not-saved${late}`} ref={box}>
          <p role="alert">{LINES[waiting]}</p>
          {canSend && (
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
          )}
        </div>
      )}
      {/* Always there, so a screen reader says the text when it comes. */}
      <p
        className={
          saved ? `lesson__warning not-saved not-saved--done${late}` : 'visually-hidden'
        }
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
