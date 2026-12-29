import { useEffect, useMemo, useRef, useState } from 'react';
import type { Look } from '../avatar/looks.ts';
import { PlaceScreen } from '../city/PlaceScreen.tsx';
import { guardTap } from '../player/useDialogFocus.ts';
import { Button } from '../ui/Button.tsx';
import { coziness } from '../home/cozy.ts';
import {
  byTheWindow,
  parseLayout,
  ROOM,
  STARTER,
  type Layout,
  type RoomId,
} from '../home/layout.ts';
import { CornerRoom } from '../home/corner/CornerRoom.tsx';
import { walkable } from '../home/corner/pictures.ts';
import { useNews } from '../home/corner/useNews.ts';
import type { Friend } from '../home/corner/useFriends.ts';
import { useGathering, type LiveApi } from '../home/live.ts';
import { LeaveNote } from './Notes.tsx';
import { Panel } from '../ui/Panel.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { FlameIcon } from '../player/icons.tsx';
import {
  achievementNames,
  rankName,
  type FellowshipSource,
  type FriendCard,
} from './fellowship.ts';
import './fellowship.css';

type Visit = { card: FriendCard; layout: Layout; roof: Layout | null };

/**
 * A friend's house (task 7.9, the-home.md §8; first built in task 3.2, #327): their room as they
 * arranged it, from `home_of`, with them standing by the window in their saved look. You walk in
 * through their door as yourself. You can walk, sit and light their lamps for yourself; their
 * shelf shows their card, their letterbox takes a note from the set (task 8.1), and their cupboard
 * and desk only say a line. If they opened their roof, the stairs go up to it (task 8.4). Nothing
 * here changes their rooms: there is no Decorate.
 */
export function FriendHouse({
  id,
  source,
  look,
  live,
}: {
  id: string;
  source: FellowshipSource;
  /** Seeing each other walk, when they're home too (task 9.1, §17). */
  live?: LiveApi;
  /** Your own look, to walk in as; the room waits for it. */
  look?: Look;
}) {
  const [visit, setVisit] = useState<Visit | null | 'loading' | 'failed'>('loading');
  const [where, setWhere] = useState<RoomId>('home');
  // Bumped by “Try again”: the effect below drops the last read and starts one.
  const [tries, setTries] = useState(0);
  const retry = useRef<HTMLButtonElement>(null);
  const again = () => {
    // The button goes while it reads: the keyboard waits on the title.
    document.querySelector<HTMLElement>('h1[tabindex]')?.focus();
    setVisit('loading');
    setTries((n) => n + 1);
  };
  useEffect(() => {
    // Failed once more: back on the button, unless the player has gone elsewhere meanwhile.
    if (tries && visit === 'failed' && document.activeElement?.matches('h1[tabindex]'))
      retry.current?.focus();
  }, [visit, tries]);
  useEffect(() => {
    let live = true;
    // The route takes an id in any case; the database's ids are lowercase.
    const friend = id.toLowerCase();
    Promise.all([
      source.cards(),
      source.home(friend),
      // Their roof, if they opened one (task 8.4); a roof that won't load just isn't shown.
      source.home(friend, 'roof').catch(() => null),
    ]).then(
      ([cards, raw, roof]) => {
        if (!live) return;
        const card = cards.find((c) => c.id === friend && !c.me);
        // A friend who never decorated has the starter room (`home_of` gives it too).
        setVisit(
          card
            ? {
                card,
                layout: parseLayout(raw) ?? STARTER,
                roof: roof === null ? null : parseLayout(roof),
              }
            : null,
        );
      },
      () => live && setVisit('failed'),
    );
    return () => {
      live = false;
    };
  }, [id, source, tries]);

  const card = typeof visit === 'object' && visit ? visit.card : null;
  const friend = card?.id ?? null;
  const [mates, move] = useGathering(live, friend, friend ? [friend] : null);
  const host = mates.find((m) => m.id === friend);
  const elsewhere = host && host.room !== where;
  const theirs = typeof visit === 'object' && visit ? visit.layout : null;
  const theirRoof = typeof visit === 'object' && visit ? visit.roof : null;
  const load = useMemo(
    () => (of: RoomId) => Promise.resolve(of === 'roof' ? theirRoof : theirs),
    [theirs, theirRoof],
  );
  // Where they stand while they aren't home.
  // The window didn’t move when the house grew (#1294): it is the middle of the first 14 columns.
  const byWindow = useMemo(
    () => theirs && byTheWindow(walkable(theirs), { ...ROOM, cols: 14 }),
    [theirs],
  );
  const company = !card
    ? ''
    : host
      ? // Without their roof here there are no stairs, so none is named.
        elsewhere && (where === 'roof' || theirRoof)
        ? host.room === 'roof'
          ? `${card.name} is home, up on the roof.`
          : `${card.name} is home, down in their room.`
        : `${card.name} is home.`
      : '';
  const news = useNews(
    card && host
      ? [
          {
            id: card.id,
            name: card.name,
            // With no stairs here their climbs change nothing you can be told: said once (#1387).
            room: theirRoof ? host.room : 'home',
            words: company.replace(/\.$/, ' now.'),
          },
        ]
      : [],
  );
  const stairs = where === 'roof' ? 'Down to their room' : 'Up to their roof';
  const climb = () => {
    // WebKit's second tap counts as a first one (#981): it mustn't press the stairs back.
    guardTap();
    setWhere(where === 'roof' ? 'home' : 'roof');
  };
  if (card && look && byWindow) {
    const them = { id: card.id, name: card.name, look: card.look, host: true };
    // Not home, they stand by their window: never up on the roof.
    const friends: Friend[] = !host
      ? where === 'home'
        ? [{ ...them, at: byWindow, seat: null, still: true }]
        : []
      : host.room === where
        ? [{ ...them, at: host.at, seat: host.seat }]
        : [];
    return (
      <CornerRoom
        key={where}
        where={where}
        onLoad={load}
        look={look}
        visit={{
          name: card.name,
          titles: {
            trophies: `${card.name}’s trophies`,
            fellowship: `${card.name}’s letterbox`,
          },
        }}
        panels={{
          trophies: <Shelf card={card} />,
          fellowship: <LeaveNote friend={card.id} name={card.name} source={source} />,
        }}
        friends={friends}
        onMove={move}
        whoIsHome={company}
        news={news}
        more={
          theirRoof && (
            // The second tap of a double tap would take you straight back.
            <Button kind="plain" onClick={(e) => e.detail < 2 && climb()}>
              {stairs}
            </Button>
          )
        }
      />
    );
  }
  return (
    <PlaceScreen
      place="house"
      wide
      title={card ? `${card.name}’s house` : 'A friend’s house'}
      back={{ href: '/house', to: 'Back to your house' }}
    >
      {(visit === 'loading' || (card && !look)) && (
        <PlaceWait of="answer" className="place__loading">
          Knocking at the door…
        </PlaceWait>
      )}
      {/* Always here, so a second failure is read out too. */}
      <p className="friend-house__note" role="status">
        {visit === 'failed' && 'Couldn’t reach this house just now.'}
      </p>
      {visit === 'failed' && (
        <Button
          ref={retry}
          kind="plain"
          // A held Enter is one press, and so is a double tap.
          onKeyDown={(e) => e.key === 'Enter' && e.repeat && e.preventDefault()}
          onClick={(e) => e.detail < 2 && again()}
        >
          Try again
        </Button>
      )}
      {visit === null && (
        <p className="friend-house__note" role="status">
          This door is closed. Only friends in each other’s Fellowship can visit.
        </p>
      )}
    </PlaceScreen>
  );
}

function Shelf({ card }: { card: FriendCard }) {
  const trophies = achievementNames(card.achievements);
  return (
    <Panel title={card.name} className="friend-house">
      <p className="friend-house__line">
        Level {card.level}
        {card.title && <> · {card.title}</>}
      </p>
      <p className="friend-house__line">Their room: {coziness(card.cozy).tier.name}</p>
      <section aria-label="Trophies">
        <p className="friend-house__line">
          <span className="fellowship__flame">
            <FlameIcon />
          </span>{' '}
          {card.streak === 1 ? '1 day' : `${card.streak} days`} in a row
        </p>
        <h3 className="friend-house__heading">Ranks</h3>
        {card.ranks.length > 0 ? (
          <ul className="fellowship__ranks">
            {card.ranks.map((r) => (
              <li key={r}>{rankName(r)}</li>
            ))}
          </ul>
        ) : (
          <p className="friend-house__note">No rank yet: the road is still ahead.</p>
        )}
        <h3 className="friend-house__heading">Achievements</h3>
        {trophies.length > 0 ? (
          <ul className="friend-house__trophies">
            {trophies.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        ) : (
          <p className="friend-house__note">None on the wall yet.</p>
        )}
      </section>
    </Panel>
  );
}
