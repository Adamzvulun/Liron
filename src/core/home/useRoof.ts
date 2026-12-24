// The roof as both views of your house hold it (task 8.4, #1027): closed or open, the offer to
// open it, what was said about it, and which of the two rooms you're in.
import { useEffect, useState } from 'react';
import { parseLayout, type Layout, type RoomId } from './layout.ts';

/**
 * Watches, until called, for the player going on to something else than the offer: any press or
 * key but Tab, except on the offer's own words (Not now is a button, so it counts).
 */
function gone() {
  let went = false;
  const look = (e: Event) => {
    const on = e.target as Element;
    if (on === document.body || (e as KeyboardEvent).key === 'Tab') return;
    if (!on.closest('.room-cozy__ask') || on.closest('button')) went = true;
  };
  document.addEventListener('click', look, true);
  document.addEventListener('keydown', look, true);
  return () => {
    document.removeEventListener('click', look, true);
    document.removeEventListener('keydown', look, true);
    return went;
  };
}

export function useRoof(
  onLoad: (where: RoomId) => Promise<unknown>,
  onOpenRoof?: () => Promise<string | null>,
  /** What is said once it's bought. */
  yours = 'The roof is yours. Decorate it with anything you own.',
) {
  const [where, setWhere] = useState<RoomId>('home');
  /** Null until read; 'unread' when there is no telling, so it isn't offered for sale. */
  const [roof, setRoof] = useState<Layout | 'closed' | 'unread' | null>(null);
  const [said, setSaid] = useState('');
  const [asking, setAsking] = useState(false);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    let live = true;
    const untold = () => {
      setRoof('unread');
      setSaid('Couldn’t read your roof. Reload the page to try again.');
    };
    onLoad('roof').then(
      (raw) => {
        if (!live) return;
        const l = raw === null ? null : parseLayout(raw);
        if (!l && raw !== null) return untold();
        setRoof(l ?? 'closed');
        if (l && window.location.hash === '#roof') setWhere('roof');
      },
      (error: unknown) => {
        console.warn('The roof couldn’t be read.', error);
        if (live) untold();
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad]);

  const open = async () => {
    if (!onOpenRoof) return;
    setOpening(true);
    // The same refusal twice is still news the second time.
    setSaid('');
    const left = gone();
    const why = await onOpenRoof();
    // The offer stays, and stays busy, until the new roof is read: it can't be bought again.
    const raw = why
      ? null
      : await onLoad('roof').catch((error: unknown) => {
          console.warn('The new roof couldn’t be read.', error);
          return null;
        });
    const moved = left();
    setOpening(false);
    setAsking(false);
    if (why) {
      setSaid(why);
      return;
    }
    const l = raw === null ? null : parseLayout(raw);
    if (!l) {
      setRoof('unread');
      setSaid('The roof is yours. Reload the page to see it.');
      return;
    }
    setRoof(l);
    // Only someone still at the offer is taken up: a round of Decorate must not change rooms.
    if (!moved) setWhere('roof');
    setSaid(yours);
  };

  const climb = (to: RoomId) => {
    setWhere(to);
    setSaid('');
  };

  return { where, roof, setRoof, said, setSaid, asking, setAsking, opening, open, climb };
}
