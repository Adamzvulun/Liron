import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { nextTab } from '../admin/gate.ts';
import { PlacePicture } from '../places/PlacePicture.tsx';
import { fetchPicturesAhead, type PlaceId } from '../places/pictures.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { Button } from '../ui/Button.tsx';
import { LockIcon } from '../player/icons.tsx';
import { NextBar } from '../ui/NextBar.tsx';
import { DialogPanel } from '../ui/Panel.tsx';
import { useMedia } from '../useMedia.ts';
import { FLOW, REACH, SIGN, STACK, clearArea, shapes, spotStyle } from './layout.ts';
import { StationSign, type HallStation } from './StationSign.tsx';
import './hall-frame.css';
import { ShelfThing, You, thingStyle } from './samples.tsx';
import './samples.css';

// THROWAWAY (#1295): which sample to show, set by the script that takes the pictures.
const SAMPLE = (window as unknown as { __sample?: 'A' | 'B' | 'C' }).__sample;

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
    /** The chapter's name: a press shows it in full, with its story if it has one. */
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
  '--sign-board': rem(SIGN.board),
  '--sign-edge': `${SIGN.edge}px`,
  '--reach-side': REACH.side,
  '--reach-up': REACH.up,
  '--top-phone': `${clearArea(0).top}px`,
  '--top-wide': `${clearArea(600).top}px`,
  '--sign-of-stage': SIGN.ofStage,
  '--sign-of-screen': `${SIGN.ofScreen * 100}cqw`,
};

/** A line's dot stays with the word before it, so no line starts with one; a chapter with its number. */
const tied = (note: ReactNode) =>
  typeof note === 'string'
    ? note.replaceAll(' · ', '\u00a0· ').replace(/Chapter (?=\d)/g, 'Chapter\u00a0')
    : note;

/**
 * A hall (ADR 0070): the way back, the room switch, the rank, the chosen room's picture with its
 * signs, and the bar with the next step. It fills the window and names no subject.
 */
export function HallFrame({ color, rooms, room, onRoom, rank, next }: HallFrameProps) {
  const [panel, setPanel] = useState<'rank' | 'story' | HallStation | null>(null);
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  // The order on screen is the order in the page, for Tab and a screen reader, so these two move
  // the elements themselves; CSS order would not. React keeps the focus on a moved one.
  const flow = useMedia(FLOW) && !SAMPLE;
  const roomy = useMedia('(min-height: 740px)');
  const oneRow = !!SAMPLE && !(SAMPLE === 'A' && roomy);
  const narrow = useMedia(STACK);
  const stacked = !oneRow && (narrow || flow);
  const [told, setTold] = useState<HallStation | null>(null);
  // The other room's picture too, so the switch doesn't show bare ground.
  const [roomPlaces] = useState(() => rooms.map((r) => r.place));
  useEffect(() => fetchPicturesAhead(roomPlaces), [roomPlaces]);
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

  const switcher = (
    <div
      key="switch"
      role="tablist"
      aria-label="Rooms"
      className="hall-switch wood-board"
      onKeyDown={onKey}
    >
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
          onClick={() => {
            setTold(null);
            onRoom(r.id);
          }}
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
  );
  const slot = (
    <div key="slot" className="hall-frame__slot">
      <Button kind="plain" className="hall-frame__rank" onClick={() => setPanel('rank')}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M5 2h2.4v20H5zM7.4 4l12 4.5-12 5z" />
        </svg>
        <span className="visually-hidden">Your rank: </span>
        <span className="hall-frame__rank-name">{rank.name}</span>
      </Button>
    </div>
  );
  const picture = (
    <div
      key="room"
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
      {SAMPLE && <You place={here.place} />}
      {SAMPLE !== 'C' && here.stations.map((station) => {
        const { id: spot, ...sign } = station;
        return (
          <StationSign
            key={spot}
            {...sign}
            note={
              SAMPLE === 'A' && sign.locked && typeof sign.note === 'string'
                ? sign.note.split(' · ')[0]
                : tied(sign.note)
            }
            style={SAMPLE === 'B' ? thingStyle(here.place, spot) : spotStyle(here.place, spot)}
            onLocked={() => (SAMPLE === 'B' ? setTold(station) : setPanel(station))}
          />
        );
      })}
    </div>
  );
  const bar = told && SAMPLE === 'B' ? (
    <NextBar
      key="next"
      icon={<LockIcon />}
      className="is-told"
      heading={<p className="hall-next__chapter">Not open yet</p>}
      line={
        <>
          {told.title}. {tied(told.note)}
        </>
      }
    >
      <Button kind="plain" onClick={() => setTold(null)}>
        Close
      </Button>
    </NextBar>
  ) : next && (
    <NextBar
      key="next"
      icon={next.icon}
      heading={
        <Button kind="quiet" className="hall-next__chapter" onClick={() => setPanel('story')}>
          <span className="hall-next__name">{next.chapter}</span>
        </Button>
      }
      line={next.line}
    >
      {next.onGo && (
        <Button className="hall-next__go" onClick={next.onGo}>
          Go
        </Button>
      )}
    </NextBar>
  );

  return (
    <div
      className={`place-scene hall-frame${stacked ? ' hall-frame--stack' : ''}${flow ? ' hall-frame--flow' : ''}${SAMPLE ? ` sample sample-${SAMPLE}` : ''}${oneRow ? ' sample--one-row' : ''}`}
      style={{ ...SIGN_VARS, '--hall-color': color } as CSSProperties}
    >
      <div className="hall-frame__top">
        <BackLink href="/">← Square</BackLink>
        {stacked ? [slot, switcher] : [switcher, slot]}
      </div>

      {SAMPLE === 'C' ? (
        <>
          {picture}
          <div className="shelf wood-board">
            <div className="shelf__things">
              {here.stations.map((s) => (
                <ShelfThing
                  key={s.id}
                  place={here.place}
                  station={s}
                  onLocked={() => setPanel(s)}
                />
              ))}
            </div>
            {bar}
          </div>
        </>
      ) : flow ? (
        [bar, picture]
      ) : (
        [picture, bar]
      )}

      {(panel === 'rank' || panel === 'story') && (
        <DialogPanel
          kicker={panel === 'rank' ? 'Your rank' : next?.story ? 'The story' : 'The chapter'}
          title={panel === 'rank' ? rank.name : next?.chapter}
          go="Close"
          settle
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
          settle
          onClose={() => setPanel(null)}
        >
          <p>{tied(panel.note)}</p>
        </DialogPanel>
      )}
    </div>
  );
}
