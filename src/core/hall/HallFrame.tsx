import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { nextTab } from '../admin/gate.ts';
import { PlacePicture } from '../places/PlacePicture.tsx';
import type { PlaceId } from '../places/pictures.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { Button } from '../ui/Button.tsx';
import { DialogPanel } from '../ui/Panel.tsx';
import { SIGN, shapes, spotStyle } from './layout.ts';
import { StationSign, type HallStation } from './StationSign.tsx';
import './hall-frame.css';

export interface HallRoom {
  id: string;
  /** Its words on the switch. */
  name: string;
  place: PlaceId;
  stations: readonly HallStation[];
  /** Anything else in the room, each placed with `hall-spot` and `spotStyle`. */
  children?: ReactNode;
}

export interface HallFrameProps {
  /** The guild's color: the chosen room and the badges. */
  color: string;
  rooms: readonly HallRoom[];
  /** The chosen room's id. The hall keeps it, so a station's way back returns to its room. */
  room: string;
  onRoom: (id: string) => void;
  /** The rank's name on its button, and what its panel shows. */
  rank: { name: string; panel: ReactNode };
  /** The bar at the bottom. Left out while there is nothing to say yet. */
  next?: {
    /** The room the step is in: the other room's tab gets the dot. */
    room?: string;
    icon: ReactNode;
    /** The chapter's name; a button when there is a story to open. */
    chapter: string;
    story?: ReactNode;
    line: ReactNode;
    /** Left out when there is nowhere to go (the road waits, or has ended). */
    onGo?: () => void;
  };
}

const rem = (px: number) => `${px / 18}rem`;

const SIGN_VARS = {
  '--sign-wide': rem(SIGN.wide.width),
  '--sign-phone': rem(SIGN.phone.width),
  '--gap-wide': rem(SIGN.wide.gap),
  '--gap-phone': rem(SIGN.phone.gap),
  '--sign-badge': rem(SIGN.badge),
  '--board-full': rem(SIGN.board),
  '--board-short': rem(SIGN.shortBoard),
  '--sign-edge': `${SIGN.edge}px`,
};

/**
 * A hall (ADR 0070): the way back, the room switch, the rank, the chosen room's picture with its
 * signs, and the bar with the next step. It fills the window and names no subject.
 */
export function HallFrame({ color, rooms, room, onRoom, rank, next }: HallFrameProps) {
  const [panel, setPanel] = useState<'rank' | 'story' | HallStation | null>(null);
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(
    0,
    rooms.findIndex((r) => r.id === room),
  );
  const here = rooms[at];
  if (!here) return null;
  const { wide, tall } = shapes(here.place);

  const onKey = (e: KeyboardEvent) => {
    const to = nextTab(e, at, rooms.length);
    const chosen = to === null ? undefined : rooms[to];
    if (to === null || !chosen) return;
    e.preventDefault();
    onRoom(chosen.id);
    tabs.current[to]?.focus();
  };

  return (
    <div
      className="place-scene hall-frame"
      style={{ ...SIGN_VARS, '--hall-color': color } as CSSProperties}
    >
      <div className="hall-frame__top">
        <BackLink href="/">← Square</BackLink>
        <div role="tablist" aria-label="Rooms" className="hall-switch wood-board" onKeyDown={onKey}>
          {rooms.map((r, i) => (
            <Button
              key={r.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              kind="quiet"
              role="tab"
              id={`${id}-${r.id}`}
              aria-selected={i === at}
              aria-controls={`${id}-room`}
              tabIndex={i === at ? 0 : -1}
              className="hall-switch__tab"
              onClick={() => onRoom(r.id)}
            >
              {r.name}
              {i !== at && next?.room === r.id && (
                <>
                  <span className="hall-switch__dot" aria-hidden="true" />
                  <span className="visually-hidden">, your next step is here</span>
                </>
              )}
            </Button>
          ))}
        </div>
        <div className="hall-frame__slot">
          <Button kind="plain" className="hall-frame__rank" onClick={() => setPanel('rank')}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M5 2h2.4v20H5zM7.4 4l12 4.5-12 5z" />
            </svg>
            <span className="visually-hidden">Your rank: </span>
            {rank.name}
          </Button>
        </div>
      </div>

      <div
        role="tabpanel"
        id={`${id}-room`}
        aria-labelledby={`${id}-${here.id}`}
        className="hall-room"
        style={
          {
            '--wide-ratio': wide.width / wide.height,
            '--tall-ratio': tall.width / tall.height,
          } as CSSProperties
        }
      >
        <PlacePicture place={here.place} />
        {here.children}
        {here.stations.map((station) => {
          const { id: spot, ...sign } = station;
          return (
            <StationSign
              key={spot}
              {...sign}
              style={spotStyle(here.place, spot)}
              onLocked={() => setPanel(station)}
            />
          );
        })}
      </div>

      {next && (
        <div className="hall-next wood-board">
          <span className="hall-sign__badge" aria-hidden="true">
            {next.icon}
          </span>
          <div className="hall-next__words">
            {next.story ? (
              <Button kind="quiet" className="hall-next__chapter" onClick={() => setPanel('story')}>
                <span className="hall-next__name">{next.chapter}</span>
              </Button>
            ) : (
              <p className="hall-next__chapter hall-next__name">{next.chapter}</p>
            )}
            <p className="hall-next__line">{next.line}</p>
          </div>
          {next.onGo && (
            <Button className="hall-next__go" onClick={next.onGo}>
              Go
            </Button>
          )}
        </div>
      )}

      {(panel === 'rank' || panel === 'story') && (
        <DialogPanel
          kicker={panel === 'rank' ? 'Your rank' : 'The story'}
          title={panel === 'rank' ? rank.name : next?.chapter}
          go="Close"
          onClose={() => setPanel(null)}
        >
          {panel === 'rank' ? rank.panel : next?.story}
        </DialogPanel>
      )}
      {typeof panel === 'object' && panel && (
        <DialogPanel
          kicker="Not open yet"
          title={panel.title}
          go="Close"
          onClose={() => setPanel(null)}
        >
          <p>{panel.note}</p>
        </DialogPanel>
      )}
    </div>
  );
}
