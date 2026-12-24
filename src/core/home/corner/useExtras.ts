// What the corner room does without: its coziness, the mail and the trophies (#1024).
import { useEffect, useState } from 'react';

export interface Extras {
  held: number | null;
  mail: boolean;
}

export function useExtras(
  onHeld?: () => Promise<string[]>,
  onNotes?: () => Promise<readonly unknown[]>,
  onTrophies?: () => Promise<unknown>,
): Extras {
  // Unread, the shelf and letterbox stay plain and no line shows.
  const [held, setHeld] = useState<number | null>(null);
  const [mail, setMail] = useState(false);
  useEffect(() => {
    let live = true;
    const unreadable = (error: unknown) =>
      console.warn('Part of the room couldn’t be read.', error);
    onHeld?.().then((h) => live && setHeld(h.length), unreadable);
    onNotes?.().then((n) => live && setMail(n.length > 0), unreadable);
    return () => {
      live = false;
    };
  }, [onHeld, onNotes]);
  useEffect(() => {
    void onTrophies?.();
  }, [onTrophies]);
  return { held, mail };
}
