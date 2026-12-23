import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../ui/Button.tsx';

export interface HallStation {
  /** Its name under `stations` in places.json. */
  id: string;
  title: string;
  /** The second line. While locked, why, or what opens it. */
  note: string;
  /** A small drawing for the round badge. */
  icon: ReactNode;
  onOpen: () => void;
  locked?: boolean;
  /** The player's next step is here: the gold board. */
  next?: boolean;
}

/**
 * A station's sign over the room: badge, title, second line. A locked one is not a button, so
 * nothing looks pressable that isn't, and its reason is read with it.
 */
export function StationSign({
  title,
  note,
  icon,
  onOpen,
  locked,
  next,
  style,
}: Omit<HallStation, 'id'> & { style?: CSSProperties }) {
  const words = (
    <>
      <span className="hall-sign__badge" aria-hidden="true">
        {icon}
      </span>
      <span className="hall-sign__board">
        <span className="hall-sign__title">{title}</span>
        <span className="visually-hidden">. </span>
        <span className="hall-sign__note">{note}</span>
      </span>
    </>
  );
  const look = `hall-spot hall-sign${locked ? ' is-locked' : next ? ' is-next' : ''}`;
  return locked ? (
    <div className={look} style={style}>
      {words}
    </div>
  ) : (
    <Button kind="quiet" className={look} style={style} onClick={onOpen}>
      {words}
    </Button>
  );
}
