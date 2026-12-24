import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sampleRoofs } from '../fellowship/samples.ts';
import type { Look } from '../avatar/looks.ts';
import { parseLayout, ROOF_PRICE, STARTER, type Layout, type RoomId } from './layout.ts';
import { coziness, withHeld } from './cozy.ts';
import { Decorate } from './Decorate.tsx';
import { useGathering, type LiveApi } from './live.ts';
import { Cozy, PanelDialog } from './panels.tsx';
import { Room, type Guest } from './Room.tsx';
import { isPanel, TITLES, usePanels, type Panel } from './usePanels.ts';
import { PlaceWait } from '../ui/PlaceWait.tsx';

/**
 * Your House's room (tasks 7.5 and 7.6): the layout saved with `save_home`, or the starter room
 * for a player who never decorated, or whose saved room this build can't read (R1). The cupboard,
 * the shelf, the desk and the letterbox open their panels over the room (§5); a panel that isn't
 * there (the Fellowship without an account) leaves the piece saying its line. `/house#wardrobe`
 * and the like open the room with that panel open.
 *
 * Above it is the roof (task 8.4, §16): opened once with gems, then reached by the stairs, its
 * own layout to decorate. `/house#roof` opens on the roof.
 */
export function HouseRoom({
  onLoad,
  look,
  panels,
  owned = [],
  onSave,
  onHeld,
  gems = null,
  onOpenRoof,
  live,
  company,
  samples = [],
}: {
  /** The keeper's samples among what is owned: marked, and not counted as cozier (#1249). */
  samples?: readonly string[];
  /** Reads a room as saved: the house (the starter room if none), or the roof (null if closed). */
  onLoad: (where: RoomId) => Promise<unknown>;
  look: Look;
  panels: Partial<Record<Panel, ReactNode>>;
  /** The item ids the player owns, for the furniture they may place. */
  owned?: readonly string[];
  /** Saves a decorated room (§6); without it there is no Decorate button. */
  onSave?: (layout: Layout, where: RoomId) => Promise<void>;
  /** What the rooms have ever held (task 8.2), for their coziness; without it, none is shown. */
  onHeld?: () => Promise<string[]>;
  /** The player's gems, for the roof's price. */
  gems?: number | null;
  /** Opens the roof for its gems: null, or why not. Without it the roof isn't offered. */
  onOpenRoof?: () => Promise<string | null>;
  /** Friends who come by, seen walking in your rooms (task 9.1, §17). */
  live?: LiveApi;
  /** You and your friends: your id (`me`), and each friend's name and look. */
  company?: () => Promise<{ id: string; name: string; look: Look; me?: boolean }[]>;
}) {
  const [people, setPeople] = useState<{
    me: string;
    friends: { id: string; name: string; look: Look }[];
  } | null>(null);
  useEffect(() => {
    if (!company) return;
    let on = true;
    company().then(
      (all) => {
        const me = all.find((c) => c.me)?.id;
        if (on && me) setPeople({ me, friends: all.filter((c) => !c.me) });
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [company]);
  const friendIds = useMemo(() => people?.friends.map((f) => f.id) ?? null, [people]);
  const [mates, move] = useGathering(live, people?.me ?? null, friendIds);
  const guests: Guest[] = mates.flatMap((m) => {
    const f = people?.friends.find((p) => p.id === m.id);
    return f ? [{ ...m, name: f.name, look: f.look }] : [];
  });
  const [where, setWhere] = useState<RoomId>('home');
  const [roof, setRoof] = useState<Layout | 'closed' | null>(null);
  // Set with the roof, from the read itself: the two never disagree.
  const [sampleRoof, setSampleRoof] = useState(false);
  // Counts saves of rooms with samples, to read them back.
  const [saves, setSaves] = useState(0);
  const [roofSaid, setRoofSaid] = useState('');
  const [asking, setAsking] = useState(false);
  const [opening, setOpening] = useState(false);
  // `#roof` opens the roof once: a later read (the samples switched) moves nobody.
  const arrived = useRef(false);
  useEffect(() => {
    let live = true;
    onLoad('roof').then(
      (raw) => {
        if (!live) return;
        const l = raw === null ? null : parseLayout(raw);
        setRoof(l ?? 'closed');
        setSampleRoof(sampleRoofs.has(raw as object));
        if (l && !arrived.current && window.location.hash === '#roof') setWhere('roof');
        arrived.current = true;
      },
      // A read that failed leaves what is on screen.
      () => live && setRoof((old) => old ?? 'closed'),
    );
    return () => {
      live = false;
    };
  }, [onLoad, saves]);
  const [held, setHeld] = useState<string[] | null>(null);
  const [cozier, setCozier] = useState('');
  useEffect(() => {
    if (!onHeld) return;
    let live = true;
    onHeld().then(
      (h) => live && setHeld(h),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [onHeld]);
  const [layout, setLayout] = useState<Layout | null>(null);
  // The room couldn't be read: the starter is shown to walk in, but saving it would replace the real room.
  const [homeFailed, setHomeFailed] = useState(false);
  const [decorating, setDecorating] = useState(false);
  const { open, openPanel, closePanel } = usePanels(panels);
  const homeRead = useRef(false);
  useEffect(() => {
    let live = true;
    onLoad('home').then(
      (raw) => {
        if (!live) return;
        homeRead.current = true;
        setLayout(parseLayout(raw) ?? STARTER);
      },
      () => {
        // A later read that failed leaves the room on screen, which is the saved one.
        if (!live || homeRead.current) return;
        setLayout(STARTER);
        setHomeFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad, saves]);
  const roofOpen = roof !== null && roof !== 'closed';
  // A sample roof taken away from under you: back to the room, saving nothing as the roof.
  if (where === 'roof' && roof === 'closed') {
    setWhere('home');
    setDecorating(false);
  }
  // The room shown, and the one below or above it, whose pieces can't stand here too.
  const shown = where === 'roof' && roofOpen ? roof : layout;
  const other = where === 'roof' ? layout : roofOpen ? roof : null;

  const openRoof = async () => {
    if (!onOpenRoof) return;
    setOpening(true);
    const why = await onOpenRoof();
    setOpening(false);
    setAsking(false);
    if (why) {
      setRoofSaid(why);
      return;
    }
    const raw = await onLoad('roof').catch(() => null);
    const l = raw === null ? null : parseLayout(raw);
    if (!l) {
      setRoofSaid('Couldn’t open the roof. Try again in a moment.');
      return;
    }
    setRoof(l);
    setSampleRoof(false);
    setWhere('roof');
    setRoofSaid('The roof is yours. Decorate it with anything you own.');
  };

  const climb = (to: RoomId) => {
    setWhere(to);
    setRoofSaid('');
    setCozier('');
  };

  return (
    <>
      {shown && decorating && onSave ? (
        <Decorate
          key={where}
          layout={shown}
          look={look}
          owned={owned}
          where={where}
          elsewhere={other?.pieces.map((p) => p.id)}
          samples={samples}
          onSave={(l) => onSave(l, where)}
          onDone={(l) => {
            if (where === 'roof') setRoof(l);
            else setLayout(l);
            setDecorating(false);
            // Samples taken away while it saved are not put back by it: read the room again.
            if (samples.length > 0 || (where === 'roof' && sampleRoof)) setSaves((n) => n + 1);
            // Saved: the database added what the room now holds, so count it here too.
            if (held) {
              const now = withHeld(held, l).filter((h) => !samples.includes(h.replace(':', '-')));
              if (now.length > held.length) {
                const was = coziness(held.length).tier;
                const is = coziness(now.length).tier;
                setCozier(
                  is.at > was.at
                    ? `Your room is cozier: ${is.name}.`
                    : 'Your room is a little cozier.',
                );
              }
              setHeld(now);
            }
          }}
          onCancel={() => setDecorating(false)}
        />
      ) : shown ? (
        <Room
          key={where}
          layout={shown}
          look={look}
          where={where}
          guests={guests}
          // Friends are told nothing of a roof you haven't got.
          onMove={where === 'roof' && sampleRoof ? undefined : move}
          onUse={(def) => {
            if (!isPanel(def.does) || !panels[def.does]) return def.line;
            openPanel(def.does);
            return undefined;
          }}
        />
      ) : (
        // The line waits over the box's top: under a box this tall it would be off the screen.
        <div className="room-wait">
          <div className="room room--loading" aria-busy="true" />
          <PlaceWait of="answer" className="place__loading" quiet>
            Opening the doors…
          </PlaceWait>
        </div>
      )}
      {shown && onSave && !decorating && (
        <div className="room-cozy">
          <div className="room-cozy__buttons">
            {homeFailed ? (
              <p className="room-cozy__said" role="status">
                Your room couldn’t be loaded, so it can’t be decorated now. Try again later.
              </p>
            ) : (
              <button type="button" className="decorate__start" onClick={() => setDecorating(true)}>
                Decorate
              </button>
            )}
            {where === 'roof' ? (
              <button type="button" className="decorate__start" onClick={() => climb('home')}>
                Down to your room
              </button>
            ) : roofOpen ? (
              <button type="button" className="decorate__start" onClick={() => climb('roof')}>
                Up to the roof
              </button>
            ) : (
              roof === 'closed' &&
              onOpenRoof &&
              !asking && (
                <button type="button" className="decorate__start" onClick={() => setAsking(true)}>
                  The roof…
                </button>
              )
            )}
          </div>
          {asking && (
            <div className="room-cozy__ask" role="group" aria-label="Open the roof">
              <p>
                Stairs lead up to a flat roof over the city, a second room to set out what you own.
                It opens for {ROOF_PRICE} gems, once
                {gems === null ? '' : `; you have ${gems}`}.
              </p>
              <button
                type="button"
                className="decorate__start"
                onClick={() => void openRoof()}
                disabled={opening || (gems !== null && gems < ROOF_PRICE)}
              >
                {opening ? 'Opening…' : `Open the roof for ${ROOF_PRICE} gems`}
              </button>
              <button type="button" className="decorate__start" onClick={() => setAsking(false)}>
                Not now
              </button>
              {gems !== null && gems < ROOF_PRICE && (
                <p className="room-cozy__more">
                  {ROOF_PRICE - gems} more {ROOF_PRICE - gems === 1 ? 'gem' : 'gems'} to go.
                  Achievements and chests give gems.
                </p>
              )}
            </div>
          )}
          {held && <Cozy n={held.length} />}
          <p className="room-cozy__company" role="status">
            {companyLine(guests, where)}
          </p>
          {where === 'roof' && sampleRoof && (
            <p className="room-cozy__said">
              Sample roof. It isn’t open yet: what you set out here stays on this device.
            </p>
          )}
          <p className="room-cozy__said" role="status">
            {roofSaid || cozier}
          </p>
        </div>
      )}
      {open && (
        <PanelDialog title={TITLES[open]} onClose={closePanel}>
          {panels[open]}
        </PanelDialog>
      )}
    </>
  );
}

/** Who has come by (§17): here, or in your other room. */
function companyLine(guests: readonly Guest[], where: RoomId): string {
  const names = (gs: readonly Guest[]) =>
    gs.length === 1
      ? (gs[0]?.name ?? '')
      : `${gs
          .slice(0, -1)
          .map((g) => g.name)
          .join(', ')} and ${gs.at(-1)?.name ?? ''}`;
  const here = guests.filter((g) => g.room === where);
  const there = guests.filter((g) => g.room !== where);
  const lines: string[] = [];
  if (here.length) lines.push(`${names(here)} ${here.length === 1 ? 'is' : 'are'} here.`);
  if (there.length)
    lines.push(
      `${names(there)} ${there.length === 1 ? 'is' : 'are'} ${where === 'roof' ? 'down in your room' : 'up on your roof'}.`,
    );
  return lines.join(' ');
}
