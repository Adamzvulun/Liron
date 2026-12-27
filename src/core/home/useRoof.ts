// The roof as your house holds it (task 8.4, #1027): closed or open, the offer to
// open it, what was said about it, and which of the two rooms you're in.
import { useEffect, useRef, useState } from 'react';
import { sampleRoofs } from '../fellowship/samples.ts';
import { SAVE_WAIT_MS } from './savesFirst.ts';
import { parseLayout, ROOF_PRICE, type Layout, type RoomId } from './layout.ts';

export const UNREAD_ROOF = 'Couldn’t read your roof. Try again in a moment.';
export const REREADING_ROOF = 'Reading your roof…';
/** Under the room’s own failure line, which says what to do. */
export const UNREAD_ROOF_TOO = 'Couldn’t read your roof either.';
const UNSEEN_ROOF = 'The roof is yours. Reload the page to see it.';
export const READING_ROOF = 'Your roof is still being read.';
/** Here, not in player.ts: the first load has no room for it. */
export const UNREAD_PURSE = 'Your records couldn’t be read. Check your connection.';
export const ROOF_YOURS = 'The roof is yours.';
export const ROOF_OPENED = `${ROOF_YOURS} Decorate it with anything you own.`;

/**
 * Watches, until called, for the player going on to something else than the offer: any press or
 * key but Tab outside it, one of its ways to close it, or the browser’s Back. `data-roof` marks the button that
 * opens it: pressed again after that, the player is back.
 */
function gone() {
  let went = false;
  const look = (e: Event) => {
    const on = e.target as Element;
    const { key } = e as KeyboardEvent;
    if (on === document.body || key === 'Tab') return;
    const opener = on.closest('[data-roof]');
    if (opener) went = opener.getAttribute('aria-expanded') === 'true';
    else if (
      key === 'Escape' ||
      on.closest('button') ||
      !on.closest('.room-cozy__ask, .corner__offer .panel')
    )
      went = true;
  };
  const stepped = () => (went = true);
  window.addEventListener?.('popstate', stepped);
  document.addEventListener('click', look, true);
  document.addEventListener('keydown', look, true);
  return () => {
    window.removeEventListener?.('popstate', stepped);
    document.removeEventListener('click', look, true);
    document.removeEventListener('keydown', look, true);
    return went;
  };
}

/**
 * A line for a status line, given to it once it is on the page, or a screen reader doesn't say
 * it. `off` while the line isn't there to be seen.
 */
export function useTold(line: string, off: boolean) {
  const [told, setTold] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    timer.current = setTimeout(() => setTold(off ? '' : line), off ? 0 : 100);
    return () => clearTimeout(timer.current);
  }, [line, off]);
  /** Clears the line for good: the words on their way are dropped too. */
  const hush = () => {
    clearTimeout(timer.current);
    setTold('');
  };
  // Empty as soon as the line changes: the same words again within the wait are still news.
  return [told === line ? told : '', hush] as const;
}

export function useRoof(
  onLoad: (where: RoomId) => Promise<unknown>,
  onOpenRoof?: () => Promise<string | null>,
  /** The player's gems, as last read. */
  gems: number | null = null,
) {
  const purse = useRef(gems);
  useEffect(() => {
    purse.current = gems;
  });
  const [where, setWhere] = useState<RoomId>('home');
  /** Null until read; 'unread' when there is no telling, so it isn't offered for sale. */
  const [roof, setRoof] = useState<Layout | 'closed' | 'unread' | null>(null);
  const [said, setSaid] = useState('');
  const [asking, setAsking] = useState(false);
  const [opening, setOpening] = useState(false);
  // No answer to the purchase yet: the offer says so and can be pressed again (the server
  // takes the price once, open_roof).
  const [late, setLate] = useState(false);
  const tries = useRef(0);
  // The keeper's sample of a roof that isn't open (#1249): set with the roof, from the read itself.
  const [sample, setSample] = useState(false);
  const [reads, setReads] = useState(0);
  // “Try again for the roof” was pressed: said while it reads, and a failure is said again.
  // Null until it is first pressed.
  const [rereading, setRereading] = useState<boolean | null>(null);
  const retrying = useRef(false);
  // `#roof` opens the roof once: a later read (the samples switched) moves nobody.
  const wasRead = useRef(false);
  // Gone on to something else, however many reads ago.
  const wentOn = useRef(false);
  useEffect(() => {
    let live = true;
    // A link to the roof: a first read this late mustn't take you out of what you went on to.
    const left = gone();
    const untold = () => {
      setRoof('unread');
      setSaid(UNREAD_ROOF);
    };
    onLoad('roof').then(
      (raw) => {
        const moved = left() || wentOn.current;
        if (!live) return;
        retrying.current = false;
        setRereading((was) => was && false);
        const l = raw === null ? null : parseLayout(raw);
        if (!l && raw !== null) return untold();
        // A failed read's line goes with a good one.
        setSaid((line) => (line === UNREAD_ROOF || line === UNSEEN_ROOF ? '' : line));
        setRoof(l ?? 'closed');
        setSample(sampleRoofs.has(raw as object));
        if (l && !moved && !wasRead.current && window.location.hash === '#roof') setWhere('roof');
        wasRead.current = true;
      },
      (error: unknown) => {
        left();
        console.warn('The roof couldn’t be read.', error);
        if (!live) return;
        // A later read that failed leaves the roof that was read.
        if (!wasRead.current) untold();
        else if (retrying.current) setSaid(UNREAD_ROOF);
        retrying.current = false;
        setRereading((was) => was && false);
        // Read or not, the link has had its turn: a later good read moves nobody.
        wasRead.current = true;
      },
    );
    return () => {
      const went = left();
      wentOn.current ||= went;
      live = false;
    };
  }, [onLoad, reads]);
  // A sample roof taken away from under you: back to the room.
  if (where === 'roof' && roof === 'closed') setWhere('home');
  // A sample roof that came while the offer was open: a roof you're shown isn't offered.
  if (asking && sample && !opening) setAsking(false);

  const open = async () => {
    if (!onOpenRoof) return;
    const mine = ++tries.current;
    setOpening(true);
    setLate(false);
    // The same refusal twice is still news the second time.
    setSaid('');
    const left = gone();
    const wait = setTimeout(() => {
      setOpening(false);
      setLate(true);
    }, SAVE_WAIT_MS);
    const no = await onOpenRoof();
    clearTimeout(wait);
    // A newer press has its own answer to come: an older failure says nothing.
    if (mine !== tries.current && no !== null) return void left();
    setOpening(true);
    setLate(false);
    // '' is a lost answer with the gems unread too (player.ts).
    const why = no === '' ? UNREAD_PURSE : no;
    // The offer stays, and stays busy, until the new roof is read: it can't be bought again. Read
    // after a failure too: the roof may be paid for, and only the answer lost.
    let unread = false;
    const raw = await onLoad('roof').catch((error: unknown) => {
      unread = true;
      console.warn('The new roof couldn’t be read.', error);
      return null;
    });
    const moved = left();
    setOpening(false);
    setAsking(false);
    const l = raw === null ? null : parseLayout(raw);
    // The keeper's sample roof is nobody's purchase.
    if (why && (!l || sampleRoofs.has(raw as object))) {
      // Paid for, perhaps: with the gems gone and the roof unread there is nothing to press again.
      const spent = unread && purse.current !== null && purse.current < ROOF_PRICE;
      if (spent) setRoof('unread');
      setSaid(spent ? UNREAD_ROOF : why);
      return;
    }
    if (!l) {
      setRoof('unread');
      setSaid(UNSEEN_ROOF);
      return;
    }
    setRoof(l);
    setSample(false);
    // Only someone still at the offer is taken up: a round of Decorate must not change rooms.
    if (!moved) setWhere('roof');
    setSaid(ROOF_OPENED);
  };

  const climb = (to: RoomId) => {
    setWhere(to);
    setSaid('');
  };

  const reread = () => setReads((n) => n + 1);
  const retry = () => {
    retrying.current = true;
    setRereading(true);
    reread();
  };

  /** An older line gives way to a round of Decorate; why there is no roof button stays. */
  const hush = () => {
    if (roof !== 'unread') setSaid('');
  };

  return {
    where,
    roof,
    setRoof,
    sample,
    reread,
    retry,
    rereading,
    said,
    hush,
    asking,
    setAsking,
    opening,
    late,
    open,
    climb,
  };
}
