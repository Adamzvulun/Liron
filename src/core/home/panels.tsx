// A panel over a room of Your House (§5), and the room's coziness line: both views use them.
import { useState, type ReactNode } from 'react';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { coziness, toSetOut } from './cozy.ts';
import './panels.css';

/** A panel over the room, its focus kept inside and given back when it closes. */
export function PanelDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const close = useDialogFocus();
  const [opened] = useState(() => performance.now());
  return (
    <div
      className="room-panel"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      // The second press of a double tap on the piece that opened this, landing on nothing
      // pressable, keeps the focus on the way back. Only just after opening: later, a double
      // click selects text, such as the friend code.
      onMouseDown={(e) => {
        if (e.detail < 2 || e.timeStamp - opened >= 500) return;
        if (!(e.target as Element).closest('button, a, input, select, label')) e.preventDefault();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="room-panel__sheet">
        <BackLink ref={close} className="room-panel__close" onClick={onClose}>
          ← Back to the room
        </BackLink>
        {children}
      </div>
    </div>
  );
}

/** The room's coziness (task 8.2): its name, and how far the next one is. */
export function Cozy({ n }: { n: number }) {
  const { tier, next } = coziness(n);
  return (
    <p className="room-cozy__line">
      Coziness: <strong>{tier.name}</strong>
      {next && <span className="room-cozy__next">{` · ${toSetOut(next)}`}</span>}
    </p>
  );
}
