import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Look } from '../avatar/looks.ts';
import { parseLayout, STARTER, type Layout, type RoomId } from './layout.ts';
import { coziness, withHeld } from './cozy.ts';
import { Decorate } from './Decorate.tsx';
import { companyLine, useCompany, type Company, type LiveApi } from './live.ts';
import { Cozy, PanelDialog } from './panels.tsx';
import { RoofOffer } from './RoofOffer.tsx';
import { Room } from './Room.tsx';
import { isPanel, TITLES, usePanels, type Panel } from './usePanels.ts';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { moveFocus } from '../ui/screenFocus.ts';
import { guardPage } from '../player/useDialogFocus.ts';
import { useRoof, useTold } from './useRoof.ts';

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
  company?: Company;
}) {
  const [guests, move] = useCompany(live, company);
  const climbs = useRoof(onLoad, onOpenRoof);
  const { where, roof, setRoof, asking, setAsking, opening } = climbs;
  // The roof’s offer takes the place of its button, and the focus goes with it and back.
  const asked = useRef(asking);
  const bought = useRef(false);
  useEffect(() => {
    if (asked.current === asking) return;
    asked.current = asking;
    if (asking) moveFocus(document.querySelector('.room-cozy__ask'));
    else if (document.activeElement === document.body) {
      const button = document.querySelector('[data-roof]');
      if (button) moveFocus(button);
      else bought.current = true;
      // “Not now” held or doubled doesn’t ask again.
      guardPage();
    }
  }, [asking]);
  // Counts saves of rooms with samples, to read them back.
  const [saves, setSaves] = useState(0);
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
        setHomeFailed(false);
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
  const roofOpen = typeof roof === 'object' && roof !== null;
  // A sample roof taken away from under you (useRoof takes you down): nothing is saved as it.
  if (where === 'roof' && roof === 'closed') setDecorating(false);
  // The room shown, and the one below or above it, whose pieces can't stand here too.
  const shown = where === 'roof' && roofOpen ? roof : layout;
  const other = where === 'roof' ? layout : roofOpen ? roof : null;

  const [told] = useTold([cozier, climbs.said].filter(Boolean).join(' '), decorating || !shown);
  // Bought, the offer’s button is gone: the focus goes to the new room. Only once the line about it
  // is in: a focused room would hold the page where it is while the line pushes in under it.
  useEffect(() => {
    if (!bought.current || !told) return;
    bought.current = false;
    const room = document.querySelector<HTMLElement>('.room');
    if (document.activeElement !== document.body || !room) return;
    room.focus({ preventScroll: true });
    // Only a keyboard player is taken to it: a finger’s or a mouse’s screen stays still.
    if (room.matches(':focus-visible')) room.scrollIntoView({ block: 'nearest' });
  }, [told]);

  const climb = (to: RoomId) => {
    climbs.climb(to);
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
          sampleRoof={where === 'roof' && climbs.sample}
          onSave={(l) => onSave(l, where)}
          onDone={(l) => {
            if (where === 'roof') setRoof(l);
            else setLayout(l);
            setDecorating(false);
            // Samples taken away while it saved are not put back by it: read the room again.
            if (samples.length > 0 || (where === 'roof' && climbs.sample)) {
              setSaves((n) => n + 1);
              climbs.reread();
            }
            // Saved: the database added what the room now holds, so count it here too.
            // Nothing set out on a sample roof is saved, so none of it counts.
            if (held && !(where === 'roof' && climbs.sample)) {
              // What the database holds already stays, sample or not.
              const now = withHeld(held, l).filter(
                (h) => held.includes(h) || !samples.includes(h.replace(':', '-')),
              );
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
          samples={samples}
          // Friends are told nothing of a roof you haven't got.
          onMove={where === 'roof' && climbs.sample ? undefined : move}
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
              <button
                type="button"
                className="decorate__start"
                onClick={() => {
                  // An older line gives way; one that comes during the round shows after it.
                  climbs.hush();
                  setCozier('');
                  setDecorating(true);
                }}
              >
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
                <button
                  type="button"
                  className="decorate__start"
                  data-roof
                  onClick={() => setAsking(true)}
                >
                  The roof…
                </button>
              )
            )}
          </div>
          {asking && (
            <RoofOffer
              gems={gems}
              opening={opening}
              onOpen={() => void climbs.open()}
              onLater={() => setAsking(false)}
              press={(props) => <button type="button" className="decorate__start" {...props} />}
            />
          )}
          {/* Nothing set out on a sample roof counts, so it takes the coziness line's place. */}
          {where === 'roof' && climbs.sample ? (
            <p className="room-cozy__line">
              Sample roof. It isn’t open yet: what you set out here stays on this device.
            </p>
          ) : (
            held && <Cozy n={held.length} />
          )}
          <p className="room-cozy__company" role="status">
            {companyLine(guests, where)}
          </p>
          <p className="room-cozy__said" role="status">
            {told}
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
