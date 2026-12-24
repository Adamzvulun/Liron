import type { CSSProperties, ReactNode } from 'react';
import { LockIcon } from '../player/icons.tsx';
import { Button } from '../ui/Button.tsx';

export interface HallStation {
  /** Its name under `stations` in places.json. */
  id: string;
  title: string;
  /** The second line. While locked, why, or what opens it. */
  note: ReactNode;
  /** A small drawing for the round badge. */
  icon: ReactNode;
  onOpen: () => void;
  locked?: boolean;
  /** The player's next step is here: the gold board. */
  next?: boolean;
}

/**
 * A station's sign over the room: badge, title, second line. A locked one wears a padlock, and a
 * press says why in a panel.
 */
export function StationSign({
  title,
  note,
  icon,
  onOpen,
  onLocked,
  locked,
  next,
  style,
}: Omit<HallStation, 'id'> & { style?: CSSProperties; onLocked: () => void }) {
  return (
    <Button
      kind="quiet"
      className={`hall-spot hall-sign${locked ? ' is-locked' : next ? ' is-next' : ''}`}
      style={style}
      onClick={locked ? onLocked : onOpen}
    >
      <span className="hall-sign__badge" aria-hidden="true">
        {locked ? <LockIcon /> : icon}
      </span>
      <span className="hall-sign__board">
        <span className="hall-sign__title">
          {locked && (
            <span className="tag-lock" aria-hidden="true">
              <LockIcon />
            </span>
          )}
          {title}
        </span>
        <span className="visually-hidden">. </span>
        <span className="hall-sign__note">{note}</span>
        {locked && <span className="visually-hidden">, not open yet</span>}
        {next && !locked && <span className="visually-hidden">, your next step</span>}
      </span>
    </Button>
  );
}
