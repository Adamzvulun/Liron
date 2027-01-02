// The telegraph table for a room of the house (#1959): the friends are handed in.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMoving } from '../city/movement.ts';
import { lessonsPaused } from '../pause.ts';
import { tune } from '../sound/sound.ts';
import { useSaid } from './corner/useNews.ts';
import { NOBODY, tap, telegraphQueue, type Caller, type Telling } from './telegraph.ts';

export function useTelegraph(
  /** Friends in your house now. */
  friends: readonly Caller[],
  {
    code,
    away = false,
    quiet = false,
  }: {
    /** A subject’s `morseCode`. */
    code: Telling['code'];
    /** On the roof or in Decorate: nothing taps till it is false again. */
    away?: boolean;
    /** Something with sound is on (a song, the bird): lamp and words only. */
    quiet?: boolean;
  },
) {
  const moving = useMoving();
  const [lit, setLit] = useState(false);
  const [said, say] = useSaid();
  const latest = useRef({ code, quiet, moving });
  const sounding = useRef<(() => void) | undefined>(undefined);
  const queue = useRef<ReturnType<typeof telegraphQueue>>(null);
  // Made first: the effects after it hand it what they know, and it ends with the room.
  useEffect(() => {
    const made = telegraphQueue(
      (name, done) =>
        tap(
          name,
          {
            code: () => latest.current.code(),
            sound: (list) => (sounding.current = tune('tones', list)),
            quiet: () => latest.current.quiet || lessonsPaused(),
            moving: () => latest.current.moving,
            lamp: setLit,
            say,
          },
          done,
        ),
      () => say(NOBODY),
    );
    queue.current = made;
    return () => made.end();
  }, [say]);
  useEffect(() => {
    latest.current = { code, quiet, moving };
    // A song that starts while a name is tapped takes the sound over.
    if (quiet) sounding.current?.();
  });
  const key = JSON.stringify(friends.map((f) => ({ id: f.id, name: f.name })));
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const changed = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  // Held first, so a friend who comes as the roof opens isn’t started and cut at once.
  useEffect(() => queue.current?.hold(away || hidden), [away, hidden]);
  useEffect(() => queue.current?.visitors(JSON.parse(key) as Caller[]), [key]);
  const use = useCallback(() => queue.current?.use(), []);
  const stop = useCallback(() => queue.current?.stop(), []);
  return { lit, said, use, stop };
}
