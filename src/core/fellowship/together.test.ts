import { Unreachable } from '../progress/store.ts';
import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../auth/db.ts';
import {
  leagueVsLast,
  ordinal,
  readLeague,
  giftProblem,
  questLine,
  questUnit,
  readGift,
  readQuest,
  supabaseTogether,
  TogetherError,
} from './together.ts';

const raw = {
  id: 'inn-talk',
  metric: 'event',
  subject: 'arabic',
  target: 10,
  gold: 40,
  week: '2026-11-16',
  total: 7,
  mine: 3,
  collected: false,
};

describe('readQuest', () => {
  it('reads the database’s quest', () => {
    expect(readQuest(raw)).toEqual({
      id: 'inn-talk',
      metric: 'event',
      target: 10,
      gold: 40,
      week: '2026-11-16',
      total: 7,
      mine: 3,
      collected: false,
    });
  });

  it('reads nothing, or nonsense, as no quest, and bad numbers as none', () => {
    expect(readQuest(null)).toBeNull();
    expect(readQuest({ ...raw, metric: 'votes' })).toBeNull();
    expect(readQuest({ ...raw, total: -4, target: 0 })).toMatchObject({ total: 0, target: 1 });
  });
});

describe('the words', () => {
  it('says each quest as a thing to do together', () => {
    expect(questLine({ id: 'inn-talk', metric: 'event', target: 10 })).toBe(
      'Have 10 chats at the inn between you',
    );
    expect(questLine({ id: 'together-hours', metric: 'minutes', target: 600 })).toBe(
      'Learn for 10 hours between you',
    );
    expect(questLine({ id: 'new-one', metric: 'minutes', target: 90 })).toBe(
      'Learn for 90 minutes between you',
    );
    expect(questUnit({ metric: 'minutes' })).toBe('minutes');
  });

  it('names the friend when a gift can’t go', () => {
    expect(giftProblem(new TogetherError('owned'), 'Basma')).toBe('Basma already has it.');
    expect(giftProblem(new Error('down'), 'Basma')).toMatch(/couldn’t be sent/);
  });
});

describe('a gift whose answer was lost (#1305)', () => {
  it('is not called unsent', async () => {
    // supabase-js gives status 0 when the request or its answer is lost.
    const rpc = async () => ({ data: null, error: { message: 'TypeError' }, status: 0 });
    const source = supabaseTogether({ rpc } as never);
    const error = await source.give('f', 'tarboosh').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Unreachable);
    expect(giftProblem(error, 'Basma', true)).toBe(
      'No answer came. The gold in your purse shows whether it was paid.',
    );
    // The purse couldn’t be read either: nothing is claimed of it (#1418).
    expect(giftProblem(error, 'Basma')).toBe('No answer came. It may still have gone through.');
  });
});

describe('readGift', () => {
  it('reads a gift, and gives a nameless giver a name', () => {
    const g = { id: 3, from: 'x', name: '', item: 'cloak', day: '2026-11-17' };
    expect(readGift(g)).toEqual({ ...g, name: 'A traveler' });
    expect(readGift({ ...g, id: 'three' })).toBeNull();
  });
});

describe('supabaseTogether', () => {
  it('maps the database’s hints to problems', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'no', hint: 'owned' } }));
    const source = supabaseTogether({ rpc } as unknown as Db);
    await expect(source.give('b', 'cloak')).rejects.toMatchObject({ problem: 'owned' });
    expect(rpc).toHaveBeenCalledWith('give_item', { p_friend: 'b', p_item: 'cloak' });
  });

  it('returns the gold after collecting', async () => {
    const rpc = vi.fn(async () => ({ data: 1039, error: null }));
    expect(await supabaseTogether({ rpc } as unknown as Db).collect()).toBe(1039);
  });

  it('calls an odd answer a failure, never a purse of 0 (review, 2026-11-19)', async () => {
    for (const data of [null, '1039', -5]) {
      const rpc = vi.fn(async () => ({ data, error: null }));
      const source = supabaseTogether({ rpc } as unknown as Db);
      await expect(source.collect()).rejects.toMatchObject({ problem: 'failed' });
      await expect(source.give('b', 'cloak')).rejects.toMatchObject({ problem: 'failed' });
    }
  });
});

describe('the weekly league', () => {
  const row = (id: string, name: unknown, xp: unknown, me = false) => ({ id, name, xp, me });

  it('orders by XP, ties by name, and keeps each player once', () => {
    const l = readLeague({
      rows: [
        row('b', 'Basma', 5),
        row('a', 'Adam', 5, true),
        row('c', 'Chen', 9),
        row('a', 'Adam', 99),
      ],
      last_week_mine: 3,
    });
    expect(l?.rows.map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(l?.lastWeek).toBe(3);
    expect(l?.reward).toBeNull();
  });

  it('reads last week’s reward, and drops an odd one', () => {
    const rows = [row('a', 'Adam', 5, true)];
    const read = (last_week: unknown) => readLeague({ rows, last_week_mine: 0, last_week })?.reward;
    expect(read({ place: 2, gold: 30, collected: true })).toEqual({
      place: 2,
      gold: 30,
      collected: true,
    });
    for (const bad of [null, 'x', { place: 0, gold: 30 }, { place: 2, gold: 0 }, { place: 2 }]) {
      expect(read(bad)).toBeNull();
    }
  });

  it('names places', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
    ]);
  });

  it('cleans odd values and refuses nonsense', () => {
    const l = readLeague({
      rows: [row('a', 7, -4), row('b', '  ', 'x'), null, { xp: 3 }],
      last_week_mine: 'x',
    });
    expect(l?.rows).toEqual([
      { id: 'a', name: 'A traveler', xp: 0, me: false },
      { id: 'b', name: 'A traveler', xp: 0, me: false },
    ]);
    expect(l?.lastWeek).toBe(0);
    for (const bad of [null, undefined, 'x', {}, { rows: 'x' }, { rows: [] }]) {
      expect(readLeague(bad)).toBeNull();
    }
  });

  it('says ahead, level or behind your last week', () => {
    expect(leagueVsLast(30, 20)).toBe('10 XP ahead of last week (20 XP)');
    expect(leagueVsLast(20, 20)).toBe('Level with last week (20 XP)');
    expect(leagueVsLast(0, 0)).toBe('Level with last week (0 XP)');
    expect(leagueVsLast(5, 20)).toBe('15 XP behind last week (20 XP) so far');
  });

  it('reads through the database call, and a failure rejects', async () => {
    const ok = vi.fn(async () => ({ data: { rows: [row('a', 'Adam', 1, true)] }, error: null }));
    expect((await supabaseTogether({ rpc: ok } as unknown as Db).league())?.rows).toHaveLength(1);
    expect(ok).toHaveBeenCalledWith('fellowship_league', undefined);
    const bad = vi.fn(async () => ({ data: null, error: { message: 'no' } }));
    await expect(supabaseTogether({ rpc: bad } as unknown as Db).league()).rejects.toMatchObject({
      problem: 'failed',
    });
  });
});
