// The roof as both views of your house hold it (task 8.4, #1027): closed or open, the offer to
// open it, what was said about it, and which of the two rooms you're in.
import { useEffect, useState } from 'react';
import { parseLayout, type Layout, type RoomId } from './layout.ts';

export function useRoof(
  onLoad: (where: RoomId) => Promise<unknown>,
  onOpenRoof?: () => Promise<string | null>,
) {
  const [where, setWhere] = useState<RoomId>('home');
  /** Null until read; a roof that can't be read counts as closed. */
  const [roof, setRoof] = useState<Layout | 'closed' | null>(null);
  const [said, setSaid] = useState('');
  const [asking, setAsking] = useState(false);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    let live = true;
    onLoad('roof').then(
      (raw) => {
        if (!live) return;
        const l = raw === null ? null : parseLayout(raw);
        setRoof(l ?? 'closed');
        if (l && window.location.hash === '#roof') setWhere('roof');
      },
      (error: unknown) => {
        console.warn('The roof couldn’t be read.', error);
        if (live) setRoof('closed');
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad]);

  const open = async () => {
    if (!onOpenRoof) return;
    setOpening(true);
    const why = await onOpenRoof();
    setOpening(false);
    setAsking(false);
    if (why) {
      setSaid(why);
      return;
    }
    const raw = await onLoad('roof').catch((error: unknown) => {
      console.warn('The new roof couldn’t be read.', error);
      return null;
    });
    const l = raw === null ? null : parseLayout(raw);
    if (!l) {
      setSaid('Couldn’t open the roof. Try again in a moment.');
      return;
    }
    setRoof(l);
    setWhere('roof');
    setSaid('The roof is yours. Decorate it with anything you own.');
  };

  const climb = (to: RoomId) => {
    setWhere(to);
    setSaid('');
  };

  return { where, roof, setRoof, said, asking, setAsking, opening, open, climb };
}
