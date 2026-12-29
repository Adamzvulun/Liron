import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { nextTab } from '../admin/gate.ts';
import { Avatar } from '../avatar/Avatar.tsx';
import { LookContext } from '../avatar/lookContext.ts';
import { AVATAR_BOX } from '../avatar/paint.ts';
import { useGuide } from '../guide/context.ts';
import { PlacePicture } from '../places/PlacePicture.tsx';
import { fetchPicturesAhead, pictureSources, type PlaceId } from '../places/pictures.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { Button } from '../ui/Button.tsx';
import { NextBar } from '../ui/NextBar.tsx';
import { DialogPanel } from '../ui/Panel.tsx';
import { guardPage, guardTap } from '../player/useDialogFocus.ts';
import { isLost, moveFocus, screenSpot } from '../ui/screenFocus.ts';
import { useMedia } from '../useMedia.ts';
import {
  FLOW,
  PHONE,
  REACH,
  SHELF,
  SIGN,
  STACK,
  clearArea,
  crop,
  shapes,
  spotStyle,
  thingStyle,
  youSpot,
} from './layout.ts';
import { FollowContext } from './follow.ts';
import { ShelfStation, StationSign, type HallStation } from './StationSign.tsx';
import { chapterOf, dueStory, holdStory, newStory } from './storySeen.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import './hall-frame.css';

export interface HallRoom {
  id: string;
  /** Its words on the switch. */
  name: string;
  place: PlaceId;
  stations: readonly HallStation[];
  /** What is drawn onto the picture as it stands (Cutout): in the room, and on the shelf's small
   *  pictures of its things. */
  laid?: ReactNode;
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
  /** Back from a station: its sign's id, which takes the focus as the hall comes; after the
   *  journey, `journey`, and the chapter's name in the bar takes it. */
  from?: string;
  /** The rank's name on its button, and what its panel shows. */
  rank: { name: string; panel: ReactNode };
  /** The bar at the bottom. Left out while there is nothing to say yet. */
  next?: {
    /** The room the step is in: the other room's tab gets the dot. */
    room?: string;
    icon: ReactNode;
    /** The chapter's name: a press opens its panel, with its story if it has one. */
    chapter: string;
    /** `heldStart`: the chapter's opening comes late, so it goes above today's line. */
    story?: (heldStart: boolean) => ReactNode;
    /**
     * Which story that is, as ids. A chapter's intro or outro (`2:intro`) that this player hasn't
     * seen on this device opens by itself (#1009).
     */
    storyId?: { subject: string; id: string };
    line: ReactNode;
    /** Left out when there is nowhere to go (the road waits, or has ended). */
    onGo?: () => void;
  };
}

const rem = (px: number) => `${px / 18}rem`;

const SIGN_VARS = {
  '--sign-wide': rem(SIGN.wide.width),
  '--gap-wide': rem(SIGN.wide.gap),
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

/** Your own figure in a phone's room (#1295). */
function You({ place }: { place: PlaceId }) {
  const look = useContext(LookContext);
  const { x, y, tall } = youSpot(place);
  // One px of the figure's drawing, in picture widths.
  const k = tall / AVATAR_BOX.feetY;
  return (
    <div
      className="hall-you"
      role="img"
      aria-label="Your character"
      style={{ '--x': x, '--y': y, '--k': k, '--feet': AVATAR_BOX.feetY } as CSSProperties}
    >
      <Avatar
        look={look}
        shadow
        width={`calc(${AVATAR_BOX.width * k} * var(--stage))`}
        height={`calc(${(AVATAR_BOX.height + 10) * k} * var(--stage))`}
      />
    </div>
  );
}

/** A station's piece of its room's picture, for the shelf. */
function thumb(place: PlaceId, station: string): CSSProperties | undefined {
  const at = crop(place, station);
  if (!at) return;
  const side = 'var(--thumb)';
  const { width, height } = shapes(place).tall;
  return {
    // For what is laid on it (hall-frame.css).
    '--ratio': width / height,
    '--size': at.size,
    '--crop-x': at.x,
    '--crop-y': at.y,
    backgroundImage: `url("${pictureSources(place).tall}")`,
    backgroundSize: `calc(${at.size} * ${side}) auto`,
    backgroundPosition: `calc(${-at.x} * ${side}) calc(${-at.y} * ${side})`,
  } as CSSProperties;
}

/**
 * A hall (ADR 0070): the way back, the room switch, the rank, the chosen room's picture with its
 * signs, and the bar with the next step. On an upright phone the things in the picture are the
 * buttons, or a shelf under it (#1295). It fills the window and names no subject.
 */
export function HallFrame({ color, rooms, room, onRoom, from, rank, next }: HallFrameProps) {
  const [panel, setPanel] = useState<'rank' | 'story' | HallStation | null>(null);
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  // The order on screen is the order in the page, for Tab and a screen reader, so these two move
  // the elements themselves; CSS order would not. React keeps the focus on a moved one.
  const phone = useMedia(PHONE);
  const small = useMedia(SHELF);
  const shelf = phone && small;
  // Large text, or the narrowest phones: the switch takes a row of its own under the way back and
  // the rank. Measured in `rem`, so text made larger on the page counts too.
  const top = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const row = top.current;
    if (!phone || !row) return;
    const watch = new ResizeObserver(() => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setNarrow(row.clientWidth <= 18 * rem);
    });
    watch.observe(row);
    // The way back’s words grow with the text where the row’s own height may not.
    if (row.firstElementChild) watch.observe(row.firstElementChild);
    return () => watch.disconnect();
  }, [phone]);
  const flow = useMedia(FLOW) && !phone;
  // The shelf has the way back and the rank on one row too, whatever its text size.
  const stacked = (useMedia(STACK) && !phone) || flow || shelf;
  // The other room's picture too, so the switch doesn't show bare ground.
  const [roomPlaces] = useState(() => rooms.map((r) => r.place));
  useEffect(() => fetchPicturesAhead(roomPlaces), [roomPlaces]);
  // The loading screen's message icon (#1555) and way back go as the frame comes: the focus on
  // either moves to this one's. Back from a station, the way back's focus is for the sign (below).
  useLayoutEffect(() => {
    for (const spot of from ? ['.message-icon'] : ['.message-icon', '.back'])
      if (document.activeElement?.matches(`.place-screen > ${spot}`))
        document.querySelector<HTMLElement>(`.hall-frame ${spot}`)?.focus();
  }, [from]);
  // The sign may be gone (a trial passed): then the room's tab.
  useEffect(() => {
    if (!from) return;
    guardPage();
    const sign = document.querySelector(
      from === 'journey' ? '.hall-next__chapter' : `[data-station="${from}"]`,
    );
    sign?.setAttribute('data-came-from', '');
    if (isLost(document.activeElement)) moveFocus(sign ?? screenSpot());
  }, [from]);
  // A station redrawn as another element (tags ↔ shelf) would take the focus with it: it is noted
  // as it goes, and its new button gets it.
  const kept = useRef<string>(undefined);
  const keep = (spot: string) => (el: HTMLButtonElement | null) => () => {
    if (el && el === document.activeElement) kept.current = spot;
  };
  useLayoutEffect(() => {
    const spot = kept.current;
    kept.current = undefined;
    if (spot && isLost(document.activeElement))
      moveFocus(document.querySelector(`[data-station="${spot}"]`));
  });
  // A locked station's panel may close onto another drawing of the room. This runs after the
  // dialog's own way back, which then found no opener.
  const asked = typeof panel === 'object' ? panel?.id : undefined;
  useEffect(() => {
    if (!asked) return;
    return () => moveFocus(document.querySelector(`[data-station="${asked}"]`));
  }, [asked]);
  // The story opens by itself (#1009): decided once per visit, when the profile says whether
  // Nour's card is due, and never over something the player pressed while it was on its way.
  const userId = useGuide()?.userId;
  const { subject, id: storyId } = next?.storyId ?? {};
  const chapterName = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const decided = useRef(false);
  const [held, setHeld] = useState<string>();
  useEffect(() => {
    const press = () => {
      pressed.current = true;
    };
    const events = ['pointerdown', 'keydown'] as const;
    for (const e of events) document.addEventListener(e, press, true);
    return () => {
      for (const e of events) document.removeEventListener(e, press, true);
    };
  }, []);
  // After the sign’s effect above: closing the story returns to where the focus is now.
  useEffect(() => {
    if (!userId || !subject || !storyId || decided.current) return;
    decided.current = true;
    const card = document.querySelector('.first-visit');
    const due = dueStory(userId, subject, storyId, card !== null);
    if (!due) return;
    // Only now known, from the device and the page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (due !== storyId) setHeld(due);
    // Nour’s card, a level up, a rank up: those come first, and the story waits for a next visit.
    if (card || pressed.current || document.querySelector('[aria-modal="true"]')) {
      holdStory(userId, subject);
      return;
    }
    if (!newStory(userId, subject, due)) return;
    if (isLost(document.activeElement)) moveFocus(chapterName.current);
    setPanel('story');
  }, [userId, subject, storyId]);
  // The story is off (#1487): the bar says so, and offers it again where Go was.
  const follow = useContext(FollowContext);
  const unread = follow === 'unread';
  const off = typeof follow === 'function';
  // The buttons come as the choice does: a double tap under way there presses nothing.
  const wasUnread = useRef(unread);
  useLayoutEffect(() => {
    if (wasUnread.current && !unread) guardTap();
    wasUnread.current = unread;
  }, [unread]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const followAgain = () => {
    if (!off || sending.current) return;
    sending.current = true;
    // Go comes where this button was: the second of a double tap presses nothing.
    guardTap();
    setSaving(true);
    setFailed(false);
    void follow().then((ok) => {
      sending.current = false;
      setSaving(false);
      setFailed(!ok);
      if (ok) guardTap();
    });
  };
  const wasOff = useRef(off);
  useEffect(() => {
    if (wasOff.current && !off && isLost(document.activeElement)) {
      // A held Enter doesn’t follow where the focus goes.
      guardPage();
      moveFocus(chapterName.current);
    }
    wasOff.current = off;
  }, [off]);
  // A late start belongs to its chapter: the hall can move on without remounting (the finale).
  const late = held && storyId && chapterOf(held) === chapterOf(storyId) ? held : undefined;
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
  );
  const slot = (
    <div key="slot" className="hall-frame__slot">
      <Button kind="plain" className="hall-frame__rank" onClick={() => setPanel('rank')}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M5 2h2.4v20H5zM7.4 4l12 4.5-12 5z" />
        </svg>
        <span className="visually-hidden">Your rank: </span>
        {/* A phone's rank is its flag (#1295): the name is still read out. */}
        <span className={phone ? 'visually-hidden' : 'hall-frame__rank-name'}>{rank.name}</span>
      </Button>
      <MessageIcon />
    </div>
  );
  const tabPanel = {
    role: 'tabpanel',
    id: `${id}-room`,
    'aria-labelledby': `${id}-${here.id}`,
  } as const;
  const scene = (
    <div
      {...(!shelf && tabPanel)}
      className="hall-room"
      style={
        {
          '--wide-ratio': wide.width / wide.height,
          '--tall-ratio': tall.width / tall.height,
          ...(phone && { '--you-y': youSpot(here.place).y }),
        } as CSSProperties
      }
    >
      <PlacePicture place={here.place} />
      {here.laid}
      {here.children}
      {phone && <You place={here.place} />}
      {!shelf &&
        here.stations.map((station) => {
          const { id: spot, ...sign } = station;
          return (
            <StationSign
              key={spot}
              ref={keep(spot)}
              spot={spot}
              {...sign}
              tag={phone}
              note={tied(sign.note)}
              style={phone ? thingStyle(here.place, spot) : spotStyle(here.place, spot)}
              onLocked={() => setPanel(station)}
            />
          );
        })}
    </div>
  );
  // One element whatever the layout, so a change of it keeps the picture and the focus.
  const picture = (
    <div key="room" {...(shelf && tabPanel)} className={shelf ? 'hall-shelved' : 'hall-stage'}>
      {scene}
      {shelf && (
        <div className="hall-shelf wood-board">
          {here.stations.map((station) => {
            const { id: spot, ...sign } = station;
            return (
              <ShelfStation
                key={spot}
                ref={keep(spot)}
                spot={spot}
                {...sign}
                note={tied(sign.note)}
                picture={thumb(here.place, spot)}
                laid={here.laid}
                onLocked={() => setPanel(station)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
  const bar = next && (
    <NextBar
      key="next"
      // Hidden, not gone: the bar keeps its size, and there is nothing to read out or press.
      className={unread ? 'hall-next--unread' : undefined}
      icon={next.icon}
      heading={
        <Button
          ref={chapterName}
          kind="quiet"
          className="hall-next__chapter"
          onClick={() => {
            // Opened by hand, it is seen.
            if (userId && subject && storyId) newStory(userId, subject, late ?? storyId);
            setPanel('story');
          }}
        >
          <span className="hall-next__name">{next.chapter}</span>
        </Button>
      }
      line={
        off ? (
          <span role="status" className="hall-next__off">
            {failed ? 'Couldn’t save that. Try again.' : 'Its quests are off.'}
          </span>
        ) : (
          next.line
        )
      }
    >
      {/* Keyed: one DOM button for both would leave the keyboard, or a held Enter, on Go. */}
      {off ? (
        <Button key="follow" className="hall-next__follow" busy={saving} onClick={followAgain}>
          Follow this story again
        </Button>
      ) : (
        next.onGo && (
          <Button key="go" className="hall-next__go" onClick={next.onGo}>
            Go
          </Button>
        )
      )}
    </NextBar>
  );

  return (
    <div
      className={`place-scene hall-frame${stacked ? ' hall-frame--stack' : ''}${flow ? ' hall-frame--flow' : ''}${phone ? ' hall-frame--phone' : ''}${shelf ? ' hall-frame--shelf' : ''}${phone && narrow ? ' hall-frame--narrow' : ''}`}
      style={{ ...SIGN_VARS, '--hall-color': color } as CSSProperties}
    >
      <div ref={top} className="hall-frame__top">
        <BackLink href="/">← Square</BackLink>
        {stacked || (phone && narrow) ? [slot, switcher] : [switcher, slot]}
      </div>

      {flow ? [bar, picture] : [picture, bar]}

      {(panel === 'rank' || panel === 'story') && (
        <DialogPanel
          kicker={panel === 'rank' ? 'Your rank' : next?.story ? 'The story' : 'The chapter'}
          title={panel === 'rank' ? rank.name : next?.chapter}
          go="Close"
          settle
          describedBy={panel === 'story' && next?.story ? `${id}-story` : undefined}
          onClose={() => setPanel(null)}
        >
          {panel === 'rank' ? (
            rank.panel
          ) : (
            <div id={`${id}-story`} className="dialog__words">
              {next?.story?.(late !== undefined)}
            </div>
          )}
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
