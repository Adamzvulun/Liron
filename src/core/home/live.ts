// Visiting together, live, on the screen (task 9.1, #482; the-home.md §17): the hook that opens
// a house's lines (liveLink.ts) while a room is shown.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Look } from '../avatar/looks.ts';
import { COLS, ROWS } from './corner/grid.ts';
import { ROOMS, type RoomId } from './layout.ts';
import type { LiveApi, LiveLink, Mate, Standing } from './liveLink.ts';

export type { LiveApi, Mate, Seat, Standing } from './liveLink.ts';

/**
 * Inside its room's grid: anything else isn't drawn. `corner`: the house is seen on the corner
 * view's floor (#1026); the roof keeps its own.
 */
export const inRoom = (m: Mate, corner = false) => {
  const r = ROOMS[m.room];
  const [cols, rows] = corner && m.room === 'home' ? [COLS, ROWS] : [r.cols, r.rows];
  // A seat's row is today's, which the point is drawn by.
  return m.at[0] < cols && m.at[1] < rows && (!m.seat || m.seat.row < r.rows);
};

/**
 * Opens a house's lines while the screen is up: who else is in it, and where to tell them you
 * are. `friends` null waits (still loading); a change of house or friends opens new lines.
 */
export function useGathering(
  api: LiveApi | undefined,
  house: string | null,
  friends: readonly string[] | null,
  corner = false,
): [Mate[], (spot: Standing) => void] {
  const [mates, setMates] = useState<Mate[]>([]);
  const link = useRef<LiveLink | null>(null);
  const last = useRef<Standing | null>(null);
  const key = friends?.join(',') ?? null;
  useEffect(() => {
    if (!api || !house || key === null || key === '') return;
    const l = api.join(house, key.split(','), (m) =>
      setMates(m.filter((mate) => inRoom(mate, corner))),
    );
    link.current = l;
    if (last.current) l.move(last.current);
    return () => {
      l.close();
      link.current = null;
      setMates([]);
    };
  }, [api, house, key, corner]);
  const move = useCallback((s: Standing) => {
    last.current = s;
    link.current?.move(s);
  }, []);
  return [mates, move];
}

/** You and your friends: your id (`me`), and each friend's name and look. */
export type Company = () => Promise<{ id: string; name: string; look: Look; me?: boolean }[]>;

/** Your own house's lines: the friends who have come by, and where to tell them you are. */
export function useCompany(api: LiveApi | undefined, company?: Company, corner = false) {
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
  const [mates, move] = useGathering(api, people?.me ?? null, friendIds, corner);
  const guests = mates.flatMap((m) => {
    const f = people?.friends.find((p) => p.id === m.id);
    return f ? [{ ...m, name: f.name, look: f.look }] : [];
  });
  return [guests, move] as const;
}

/** Who has come by (§17): here, or in your other room. */
export function companyLine(
  guests: readonly { name: string; room: RoomId }[],
  where: RoomId,
): string {
  const names = (gs: readonly { name: string }[]) =>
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
