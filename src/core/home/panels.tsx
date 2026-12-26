// A panel over a room of Your House (§5), and the room's coziness line.
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { useBackStep } from '../ui/backStep.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { CloseGuardContext } from '../ui/closeGuard.ts';
import { coziness, toSetOut } from './cozy.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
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
  // Just as it opens, no pointer can press what is in it (panels.css): the second tap of a double
  // tap was meant for what opened it. `useDialogFocus` does the same for Enter and Space.
  const [opening, setOpening] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setOpening(false), 500);
    return () => clearTimeout(timer);
  }, []);
  // What is in the panel may hold it open for one more press (the Wardrobe, #1398).
  const guard = useRef<((at: number) => boolean) | null>(null);
  /** True when the panel stays open. */
  const leave = (at: number) => {
    const may = guard.current?.(at) ?? true;
    if (may) onClose();
    return !may;
  };
  // The browser’s Back is the same way out (#1407).
  useBackStep(leave);
  return (
    <div
      className={opening ? 'room-panel room-panel--opening' : 'room-panel'}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      // The focus stays on the way back.
      onMouseDown={(e) => {
        if (opening) e.preventDefault();
      }}
      onKeyDown={(e) => {
        // A key held down is one press.
        if (e.key === 'Escape' && !e.repeat) leave(e.timeStamp);
      }}
    >
      <div className="room-panel__sheet">
        <BackLink
          ref={close}
          className="room-panel__close"
          onClick={(e: MouseEvent) => leave(e.timeStamp)}
        >
          ← Back to the room
        </BackLink>
        <MessageIcon />
        <CloseGuardContext value={guard}>{children}</CloseGuardContext>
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
