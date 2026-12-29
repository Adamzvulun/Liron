import { useContext, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { holdBack } from '../router.ts';
import { Button } from '../ui/Button.tsx';
import { hasDraft, leaveAsked, maybeSent, unsentToo } from './draft.ts';
import { levelOf, RoomContext, type Room } from './room.ts';
import '../ui/panel.css';

/** Asked before something half-written is dropped. The safe answer has the focus; Escape keeps. */
function LeaveQuestion({ onKeep, onDrop }: { onKeep: () => void; onDrop: () => void }) {
  const title = useId();
  const words = useId();
  const keep = useDialogFocus();
  // As it stood when asked.
  const [{ head, body, stay, go }] = useState(() => {
    const write = { stay: 'Keep writing', go: 'Discard it' };
    if (hasDraft('delete'))
      return {
        head: 'Leave anyway?',
        body: 'The delete is still on its way.',
        stay: 'Stay',
        go: 'Leave',
      };
    // A lost gift or post is both: typed here, and perhaps gone through.
    if (maybeSent('gift'))
      return {
        ...write,
        head: 'Leave this page?',
        body: 'Your gift may or may not have gone through. Leaving now clears what you’ve typed.',
      };
    if (maybeSent('message'))
      return {
        ...write,
        head: 'Leave anyway?',
        body: `The message may be up already.${unsentToo() ? ' Leaving now throws away what you’ve typed.' : ''}`,
      };
    const unsaved = hasDraft('setting');
    return {
      ...write,
      head: unsaved ? 'Leave it unsaved?' : 'Leave it unsent?',
      body: `What you’ve typed hasn’t been ${unsaved ? 'saved' : 'sent'}. Leaving now throws it away.`,
    };
  });
  return (
    <div
      className="dialog"
      role="presentation"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onKeep();
      }}
    >
      <div
        className="dialog__board wood-board"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={title}
        aria-describedby={words}
      >
        <h2 id={title} className="dialog__title">
          {head}
        </h2>
        <p id={words}>{body}</p>
        <div className="dialog__foot dialog__foot--two">
          <Button ref={keep} className="dialog__go" onClick={onKeep}>
            {stay}
          </Button>
          <Button kind="plain" onClick={onDrop}>
            {go}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Asking({ atRef, goingRef, asksRef, leave }: Room) {
  /** The level the keeper asked to leave for, while the question is up. */
  const [asking, setAsking] = useState<0 | 1 | null>(null);
  useEffect(() => {
    // Back to the list drops what is on the player's page only.
    const drops = (to: number) => (to === 0 ? hasDraft() : hasDraft('gift') || hasDraft('setting'));
    asksRef.current = (to) => {
      if (!drops(to)) return false;
      if (to === 0) leaveAsked();
      setAsking(to);
      return true;
    };
    const release = holdBack(() => {
      const to = levelOf(window.history.state, window.location.pathname);
      const from = atRef.current;
      const was = goingRef.current;
      goingRef.current = null;
      if (was === 'leaving') return false;
      if (was !== null) {
        // Only now: a redraw before the step forward would read the other entry.
        setAsking(was);
        return true;
      }
      if (to >= from || !drops(to)) return false;
      // Step forward again, so nothing typed is unmounted.
      if (to === 0) leaveAsked();
      goingRef.current = to as 0 | 1;
      window.history.go(from - to);
      return true;
    });
    return () => {
      asksRef.current = null;
      release();
    };
  }, [atRef, goingRef, asksRef]);
  if (asking === null) return null;
  // Outside the sheet, so it is the dialog on top.
  return createPortal(
    <LeaveQuestion
      onKeep={() => setAsking(null)}
      onDrop={() => {
        setAsking(null);
        leave(asking);
      }}
    />,
    document.body,
  );
}

/** The room's guard on the way out. In its chunk: there is nothing to drop before that loads. */
export function Leaving() {
  const room = useContext(RoomContext);
  return room && <Asking {...room} />;
}
