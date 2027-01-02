// What the corner room does without: its coziness, the mail and the trophies (#1024).
import { useEffect, useState } from 'react';
import { cozierAfter } from '../cozy.ts';
import type { Layout } from '../layout.ts';

export interface Extras {
  held: number | null;
  mail: boolean;
  /** A friend's offer of a trade waits (#1948). */
  offer: boolean;
  /** Counts a saved room without reading again; what to say of it, or ''. */
  saved: (room: Layout, samples: readonly string[]) => string;
}

export function useExtras(
  onHeld?: () => Promise<string[]>,
  onNotes?: () => Promise<readonly unknown[]>,
  onTrophies?: () => Promise<unknown>,
  /** What came by trade: like a sample, it adds nothing, as the database counts (#1947). */
  traded: readonly string[] = [],
  /** Is an offer of a trade waiting? A new one is asked again. */
  onOffers?: () => Promise<boolean>,
): Extras {
  // Unread, the shelf and letterbox stay plain and no line shows.
  const [held, setHeld] = useState<string[] | null>(null);
  const [mail, setMail] = useState(false);
  useEffect(() => {
    let live = true;
    const unreadable = (error: unknown) =>
      console.warn('Part of the room couldn’t be read.', error);
    onHeld?.().then((h) => live && setHeld(h), unreadable);
    onNotes?.().then((n) => live && setMail(n.length > 0), unreadable);
    return () => {
      live = false;
    };
  }, [onHeld, onNotes]);
  const [offer, setOffer] = useState(false);
  useEffect(() => {
    let live = true;
    onOffers?.().then(
      (o) => live && setOffer(o),
      (error: unknown) => console.warn('The letterbox couldn’t be read.', error),
    );
    return () => {
      live = false;
    };
  }, [onOffers]);
  useEffect(() => {
    void onTrophies?.();
  }, [onTrophies]);
  const saved = (room: Layout, samples: readonly string[]) => {
    if (!held) return '';
    const now = cozierAfter(held, room, [...samples, ...traded]);
    setHeld(now.held);
    return now.line;
  };
  return { held: held?.length ?? null, mail: mail || offer, offer, saved };
}
