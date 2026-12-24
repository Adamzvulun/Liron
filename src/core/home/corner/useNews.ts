// Who comes and who goes, for a screen reader (#1332): each said once.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomId } from '../layout.ts';

/** A friend gone for less than this hasn't gone: a dropped line or a reload brings them back. */
const GONE_MS = 8_000;

export interface News {
  key: number;
  text: string;
}

/**
 * `words` is the sentence for where a friend is; said when they are new or have changed floor. Your
 * own climb changes the words and not where they are.
 */
export function useNews(
  people: readonly { id: string; name: string; room: RoomId; words: string }[],
): readonly News[] {
  const [news, setNews] = useState<readonly News[]>([]);
  const known = useRef(
    new Map<string, { name: string; room: RoomId; going?: ReturnType<typeof setTimeout> }>(),
  );
  const count = useRef(0);
  // Added to, never replaced: two said at once are both read. Only the last few are kept.
  const say = useCallback((text: string) => {
    const key = ++count.current;
    setNews((all) => [...all.slice(-3), { key, text }]);
  }, []);
  const key = JSON.stringify(people);
  useEffect(() => {
    const here = JSON.parse(key) as typeof people;
    for (const { id, name, room, words } of here) {
      const was = known.current.get(id);
      clearTimeout(was?.going);
      known.current.set(id, { name, room });
      if (was?.room !== room) say(words);
    }
    for (const [id, was] of known.current) {
      if (was.going || here.some((p) => p.id === id)) continue;
      was.going = setTimeout(() => {
        known.current.delete(id);
        say(`${was.name} has left.`);
      }, GONE_MS);
    }
  }, [key, say]);
  useEffect(() => {
    const all = known.current;
    return () => all.forEach((was) => clearTimeout(was.going));
  }, []);
  return news;
}
