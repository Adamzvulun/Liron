import type { CSSProperties, ReactNode, Ref } from 'react';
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
  spot,
  tag,
  ref,
}: Omit<HallStation, 'id'> & {
  ref?: Ref<HTMLButtonElement>;
  /** The station's id, for the way back to find. */
  spot?: string;
  style?: CSSProperties;
  onLocked: () => void;
  /** An upright phone (#1295): the thing in the picture is the button, its name on a tag. */
  tag?: boolean;
}) {
  return (
    <Button
      kind="quiet"
      className={`hall-spot hall-sign${locked ? ' is-locked' : next ? ' is-next' : ''}`}
      style={style}
      ref={ref}
      data-station={spot}
      onClick={locked ? onLocked : onOpen}
    >
      {!tag && (
        <span className="hall-sign__badge" aria-hidden="true">
          {locked ? <LockIcon /> : icon}
        </span>
      )}
      <span className={`hall-sign__board${tag ? ' hall-tag' : ''}`}>
        {tag && locked && <LockIcon />}
        <span className="hall-sign__title">{title}</span>
        <span className="visually-hidden">. </span>
        <span className={tag ? 'hall-sign__note visually-hidden' : 'hall-sign__note'}>{note}</span>
        {locked && <span className="visually-hidden">, not open yet</span>}
        {next && !locked && <span className="visually-hidden">, your next step</span>}
      </span>
    </Button>
  );
}

/** A station on a phone's shelf (#1295): a small picture of its thing, and its name. */
export function ShelfStation({
  title,
  note,
  icon,
  onOpen,
  onLocked,
  locked,
  next,
  spot,
  picture,
  laid,
  ref,
}: Omit<HallStation, 'id'> & {
  ref?: Ref<HTMLButtonElement>;
  spot: string;
  onLocked: () => void;
  /** Its piece of the room's picture; without one, its drawing. */
  picture?: CSSProperties;
  /** The room's cut-outs, laid on the piece as on the room. */
  laid?: ReactNode;
}) {
  return (
    <Button
      kind="quiet"
      className={`hall-thing${locked ? ' is-locked' : next ? ' is-next' : ''}`}
      ref={ref}
      data-station={spot}
      // The row is shared by the names' lengths, so a long one breaks less.
      style={{ flexGrow: title.length }}
      onClick={locked ? onLocked : onOpen}
    >
      <span className="hall-thing__frame" aria-hidden="true">
        <span className="hall-thing__picture" style={picture}>
          {picture ? laid : icon}
        </span>
        {locked && <LockIcon />}
      </span>
      <span className="hall-thing__name">{title}</span>
      <span className="visually-hidden">
        . {note}
        {locked ? ', not open yet' : next ? ', your next step' : ''}
      </span>
    </Button>
  );
}
