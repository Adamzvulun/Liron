import { useId } from 'react';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { Button } from '../ui/Button.tsx';
import '../ui/panel.css';

/** Asked before something half-written is dropped. The safe answer has the focus; Escape keeps. */
export function LeaveQuestion({ onKeep, onDrop }: { onKeep: () => void; onDrop: () => void }) {
  const title = useId();
  const words = useId();
  const keep = useDialogFocus();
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
          Leave it unsent?
        </h2>
        <p id={words}>What you’ve typed hasn’t been sent. Leaving now throws it away.</p>
        <div className="dialog__foot dialog__foot--two">
          <Button ref={keep} className="dialog__go" onClick={onKeep}>
            Keep writing
          </Button>
          <Button kind="plain" onClick={onDrop}>
            Discard it
          </Button>
        </div>
      </div>
    </div>
  );
}
