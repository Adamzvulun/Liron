// The roof as both views of your house hold it (task 8.4, #1027): closed or open, the offer to
// open it, what was said about it, and which of the two rooms you're in.
import { useEffect, useRef, useState } from 'react';
import { sampleRoofs } from '../fellowship/samples.ts';
import { parseLayout, type Layout, type RoomId } from './layout.ts';

export function useRoof(
  onLoad: (where: RoomId) => Promise<unknown>,
  onOpenRoof?: () => Promise<string | null>,
) {
  const [where, setWhere] = useState<RoomId>('home');
  /** Null until read; 'unread' when there is no telling, so it isn't offered for sale. */
  const [roof, setRoof] = useState<Layout | 'closed' | 'unread' | null>(null);
  const [said, setSaid] = useState('');
  const [asking, setAsking] = useState(false);
  const [opening, setOpening] = useState(false);
  // The keeper's sample of a roof that isn't open (#1249): set with the roof, from the read itself.
  const [sample, setSample] = useState(false);
  const [reads, setReads] = useState(0);
  // `#roof` opens the roof once: a later read (the samples switched) moves nobody.
  const wasRead = useRef(false);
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
        setSample(sampleRoofs.has(raw as object));
        if (l && !wasRead.current && window.location.hash === '#roof') setWhere('roof');
        wasRead.current = true;
      },
      (error: unknown) => {
        console.warn('The roof couldn’t be read.', error);
        // A later read that failed leaves the roof that was read.
        if (live && !wasRead.current) untold();
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad, reads]);
  // A sample roof taken away from under you: back to the room.
  if (where === 'roof' && roof === 'closed') setWhere('home');

  const open = async () => {
    if (!onOpenRoof) return;
    setOpening(true);
    // The same refusal twice is still news the second time.
    setSaid('');
    const why = await onOpenRoof();
    // The offer stays, and stays busy, until the new roof is read: it can't be bought again.
    const raw = why
      ? null
      : await onLoad('roof').catch((error: unknown) => {
          console.warn('The new roof couldn’t be read.', error);
          return null;
        });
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
    setSample(false);
    setWhere('roof');
    setSaid('The roof is yours. Decorate it with anything you own.');
  };

  const climb = (to: RoomId) => {
    setWhere(to);
    setSaid('');
  };

  const reread = () => setReads((n) => n + 1);
  return {
    where,
    roof,
    setRoof,
    sample,
    reread,
    said,
    setSaid,
    asking,
    setAsking,
    opening,
    open,
    climb,
  };
}
