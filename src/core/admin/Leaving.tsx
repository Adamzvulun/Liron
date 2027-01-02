import { useContext, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { holdBack } from '../router.ts';
import { Button } from '../ui/Button.tsx';
import { hasDraft, leaveAsked, leaveWords } from './draft.ts';
import { levelOf, RoomContext, type Room } from './room.ts';
import '../ui/panel.css';

/** Asked before something half-written is dropped. The safe answer has the focus; Escape keeps. */
function LeaveQuestion({
  to,
  onKeep,
  onDrop,
}: {
  to: 0 | 1;
  onKeep: () => void;
  onDrop: () => void;
}) {
  const title = useId();
  const words = useId();
  const keep = useDialogFocus();
  // As it stood when asked.
  const [{ head, body, stay, go }] = useState(() => leaveWords(to));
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

function Asking({ atRef, entryRef, goingRef, asksRef, leave }: Room) {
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
      // Step back where we were, so nothing typed is unmounted. A Forward can look like a Back (an
      // opened step lies ahead): stepping the wrong way lands nowhere and leaves the Back held.
      const here = window.navigation?.currentEntry?.index;
      const drawn = entryRef.current;
      if (to === 0) leaveAsked();
      goingRef.current = to as 0 | 1;
      window.history.go(here === undefined || drawn === undefined ? from - to : drawn - here);
      return 'undoing';
    });
    return () => {
      asksRef.current = null;
      release();
    };
  }, [atRef, entryRef, goingRef, asksRef]);
  if (asking === null) return null;
  // Outside the sheet, so it is the dialog on top.
  return createPortal(
    <LeaveQuestion
      to={asking}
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
