import { describe, expect, it } from 'vitest';
import { everyRow } from '../everyRow.fixture.ts';
import type { Db } from '../auth/db.ts';
import { Refused, Unreachable } from './store.ts';
import { supabaseStore } from './supabaseStore.ts';

type Result = { data: unknown; error: { message: string } | null; status?: number };
const fail: Result = { data: null, error: { message: 'boom' } };

/** A client whose rpc and table queries answer from the given functions; `from` is where a range starts. */
// Checks error wrapping and row mapping, not query shape (every call gets the same answer);
// the queries themselves are covered by supabase/tests.
function fakeClient(opts: {
  rpc?: (fn: string) => Result;
  table?: (table: string, from: number) => Result;
  userId?: string;
}) {
  const from = (table: string) => {
    let start = 0;
    const b: Record<string, unknown> = {};
    const answer = () => (opts.table ?? (() => fail))(table, start);
    for (const m of [
      'select',
      'eq',
      'is',
      'gt',
      'gte',
      'lte',
      'in',
      'or',
      'order',
      'limit',
      'returns',
      'update',
    ]) {
      b[m] = () => b;
    }
    b.range = (f: number) => {
      start = f;
      return b;
    };
    b.maybeSingle = () => Promise.resolve(answer());
    b.then = (ok: (r: Result) => unknown, no: (e: unknown) => unknown) =>
      Promise.resolve(answer()).then(ok, no);
    return b;
  };
  return {
    rpc: async (fn: string) => (opts.rpc ?? (() => fail))(fn),
    from,
    auth: {
      getSession: async () => ({
        data: { session: opts.userId ? { user: { id: opts.userId } } : null },
      }),
    },
  } as unknown as Db;
}

const date = new Date('2026-12-01T10:00:00Z');
const session = {
  sessionId: 's1',
  state: {},
  reviews: [],
  results: [],
  xp: 1,
  minutes: 1,
  events: [],
};

// Plausible arguments per method; the default is none.
const args: Record<string, unknown[]> = {
  record: ['arabic', 10, 5],
  openChest: ['c1'],
  buyItem: ['i1'],
  finishPairs: ['k1'],
  saveSession: ['arabic', session],
  setDailyGoal: [10],
  setTimeZone: ['UTC'],
  setTitle: ['Scout'],
  setAvatar: [{}],
  markGuideSeen: [['g1']],
  saveHome: [[]],
  setDisplayName: ['Ada'],
  summary: ['arabic'],
  loadState: ['arabic'],
  cardSummary: ['arabic'],
  reviewsSince: ['arabic', date],
  saveMilestoneCheck: ['arabic', [1], 0],
  reviewCards: ['arabic', ['a']],
  dueCards: ['arabic', date, 5],
  skillRatings: ['arabic'],
  itemRatings: ['arabic', 'read', ['a']],
  saveState: ['arabic', {}],
};

// These never reach the database by design (ADR 0031): they always throw their own message.
const alwaysThrow: Record<string, string> = {
  saveReview: 'Reviews are saved with saveSession',
  saveResult: 'Results are saved with saveSession',
};

describe('supabaseStore errors', () => {
  const store = supabaseStore(fakeClient({ userId: 'u1' }));
  const methods = store as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  const call = (name: string) =>
    Reflect.apply(methods[name] as never, store, args[name] ?? []) as Promise<unknown>;

  it('every method rejects with a readable error when Supabase fails', () =>
    everyRow(
      Object.keys(store),
      (name) => name,
      async (name) => {
        if (name in alwaysThrow) {
          await expect.soft(call(name), name).rejects.toThrow(alwaysThrow[name]);
          return;
        }
        const err = await call(name).then(
          () => null,
          (e: unknown) => e,
        );
        expect.soft(err, name).toBeInstanceOf(Error);
        expect.soft((err as Error | null)?.message, name).toMatch(/^Couldn't /);
        expect.soft((err as Error | null)?.message, name).toContain('boom');
      },
    ));

  it('finishPairs sends the key and reads what was paid (#1913)', async () => {
    const asked: unknown[] = [];
    const client = {
      rpc: async (...a: unknown[]) => {
        asked.push(a);
        const wallet = { gold: 30, gems: 1, streak_shields: 2 };
        return { data: { paid: 10, wallet }, error: null, status: 200 };
      },
    } as unknown as Db;
    await expect((async () => supabaseStore(client).finishPairs('k1'))()).resolves.toEqual({
      paid: 10,
      wallet: { gold: 30, gems: 1, shields: 2 },
    });
    expect(asked).toEqual([['finish_pairs', { p_key: 'k1' }]]);
  });

  it('tells a lost call (status 0) from an answer, keeping the raw words (#1288)', async () => {
    const buying = (status: number) =>
      supabaseStore(fakeClient({ rpc: () => ({ ...fail, status }) }))
        .buyItem('i1')
        .then(
          () => null,
          (e: unknown) => e as Error,
        );
    const lost = await buying(0);
    expect(lost).toBeInstanceOf(Unreachable);
    expect(lost?.message).toBe("Couldn't buy it: boom");
    expect(await buying(500)).not.toBeInstanceOf(Unreachable);
  });

  it('gives the mark of a state emptied by a reset, so the next save can go over it (#1698)', async () => {
    const row = { xp: 5, minutes: 1, state: {}, save_id: 'after-the-reset' };
    const builder: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) builder[m] = () => builder;
    builder.maybeSingle = async () => ({ data: row, error: null });
    const client = { from: () => builder } as unknown as Parameters<typeof supabaseStore>[0];
    expect(await supabaseStore(client).loadState('morse')).toEqual({
      state: null,
      mark: 'after-the-reset',
    });
  });

  it.each([
    ['P0001', true],
    ['22023', true],
    ['23514', true],
    ['PGRST202', false], // the function isn't there yet: the minutes of a release
    ['57014', false], // took too long
    ['42501', false], // not signed in
  ])('row 24: %s is the database saying no: %s (#1698)', async (code, no) => {
    const said = { data: null, error: { message: 'boom', code }, status: 400 };
    const failed = await supabaseStore(fakeClient({ rpc: () => said }))
      .saveState('morse', {}, { on: [], id: 'one' })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(failed instanceof Refused).toBe(no);
  });

  it('refuses to save a look or a name when nobody is signed in', async () => {
    const out = supabaseStore(fakeClient({}));
    await expect(out.setAvatar({} as never)).rejects.toThrow('not signed in');
    await expect(out.setDisplayName('Ada')).rejects.toThrow('not signed in');
  });

  it('skips the database for an empty guide list and empty id lists', async () => {
    await expect(store.markGuideSeen([])).resolves.toBeUndefined();
    expect((await store.reviewCards('arabic', [])).size).toBe(0);
    expect((await store.itemRatings('arabic', 'read', [])).size).toBe(0);
    expect(await store.dueCards('arabic', date, 5, date, [])).toEqual([]);
  });

  it('reads review cards in pages of 200, so a long id list keeps a short URL', async () => {
    const asked: number[] = [];
    // A client whose page starting at `failFrom` answers with an error.
    const clientFailing = (failFrom?: string) =>
      ({
        from: () => {
          const b: Record<string, unknown> = {};
          let ids: string[] = [];
          for (const m of ['select', 'eq']) b[m] = () => b;
          b.in = (_: string, v: string[]) => {
            ids = v;
            asked.push(v.length);
            return b;
          };
          b.then = (ok: (r: Result) => unknown) =>
            Promise.resolve(
              ids[0] === failFrom
                ? fail
                : { data: ids.map((id) => ({ item_id: id, card: {} })), error: null },
            ).then(ok);
          return b;
        },
      }) as unknown as Db;
    const ids = Array.from({ length: 450 }, (_, i) => `w${i}`);
    const found = await supabaseStore(clientFailing()).reviewCards('arabic', ids);
    expect(asked).toEqual([200, 200, 50]);
    expect(found.has('w449')).toBe(true);
    expect(found.size).toBe(450);
    // A failed later page fails the whole read, rather than passing its words off as new.
    await expect(supabaseStore(clientFailing('w200')).reviewCards('arabic', ids)).rejects.toThrow(
      "Couldn't read arabic reviews: boom",
    );
  });

  it('falls back to what is due now when the day-end filter fails once', async () => {
    let calls = 0;
    const s = supabaseStore(
      fakeClient({
        table: () =>
          calls++ === 0 ? fail : { data: [{ item_id: 'a', due: date.toISOString() }], error: null },
      }),
    );
    expect(await s.dueCards('arabic', date, 5)).toEqual([{ itemId: 'a', due: date }]);
    expect(calls).toBe(2);
  });
});

describe('supabaseStore mapping', () => {
  it('maps an award row to camelCase, defaulting missing optional fields', async () => {
    const s = supabaseStore(
      fakeClient({
        rpc: () => ({
          error: null,
          data: {
            xp: '120',
            gold: 5,
            gems: 2,
            xp_earned: 10,
            gold_earned: 1,
            gems_earned: 0,
            level_before: 1,
            level: 2,
            today: {
              day: '2026-12-01',
              minutes: 3,
              goal_minutes: 10,
              goal_reached: false,
              streak: 4,
            },
          },
        }),
      }),
    );
    expect(await s.record('arabic', 10, 3)).toEqual({
      xp: 120,
      gold: 5,
      gems: 2,
      xpEarned: 10,
      goldEarned: 1,
      gemsEarned: 0,
      levelBefore: 1,
      level: 2,
      today: {
        day: '2026-12-01',
        minutes: 3,
        goalMinutes: 10,
        goalReached: false,
        streak: 4,
        shields: 0,
        shieldedDays: 0,
        goalReachedNow: false,
        chestGold: 0,
        chestGems: 0,
        betPaid: 0,
      },
    });
  });

  it('maps a rating row to a StoredRating with a Date', async () => {
    const s = supabaseStore(
      fakeClient({
        table: () => ({
          error: null,
          data: [
            {
              skill: 'read',
              rating: '1500.5',
              rd: '80',
              volatility: '0.06',
              games: '3',
              rated_at: date.toISOString(),
            },
          ],
        }),
      }),
    );
    const got = (await s.skillRatings('arabic')).get('read');
    expect(got).toEqual({ rating: 1500.5, rd: 80, volatility: 0.06, games: 3, ratedAt: date });
  });

  it('reads a bet, places one, and says what a save paid it', async () => {
    const row = {
      price: 50,
      pays: 75,
      starts: 'today',
      goal: 15,
      bet: { state: 'on', goal: 15, first_day: '2027-01-04', today: '2027-01-06', days: [true] },
    };
    const wallet = { gold: 5, gems: 1, streak_shields: 2 };
    const day = { day: '2027-01-06', bet_paid: 75 };
    const s = supabaseStore(
      fakeClient({
        rpc: (fn) => ({
          error: null,
          data:
            fn === 'place_bet'
              ? { ...row, wallet }
              : fn === 'set_daily_goal'
                ? { ...day, wallet }
                : row,
        }),
      }),
    );
    const bet = {
      price: 50,
      pays: 75,
      starts: 'today',
      goal: 15,
      bet: { state: 'on', goal: 15, firstDay: '2027-01-04', today: '2027-01-06', days: [true] },
    };
    expect(await s.myBet()).toEqual(bet);
    expect(await s.placeBet('k')).toEqual({ ...bet, wallet: { gold: 5, gems: 1, shields: 2 } });
    expect((await s.setDailyGoal(15)).today.betPaid).toBe(75);
    const none = supabaseStore(
      fakeClient({ rpc: () => ({ error: null, data: { ...row, bet: null } }) }),
    );
    expect((await none.myBet()).bet).toBeNull();
  });

  it('throws the dice and then reads the throw; a refused read isn’t a refused throw', async () => {
    const table = { closed: null, minutes: 16, goal: 15, rounds_left: 9, down: -10 };
    const row = {
      dice: [5, 3],
      bet: 'over',
      stake: 10,
      paid: 20,
      wallet: { gold: 60, gems: 1, streak_shields: 2 },
      table,
    };
    const calls: [string, unknown][] = [];
    let read: { error: unknown; data: unknown } = { error: null, data: row };
    const s = supabaseStore({
      rpc: (fn: string, args: unknown) => {
        calls.push([fn, args]);
        const said = fn === 'throw_dice' ? { error: null, data: null } : read;
        return Promise.resolve({ ...said, status: said.error ? 400 : 200 });
      },
    } as never);
    const seen = { closed: null, minutes: 16, goal: 15, roundsLeft: 9, down: -10 };
    await expect((async () => s.throwDice('k', 'over', 10))()).resolves.toEqual({
      ...row,
      wallet: { gold: 60, gems: 1, shields: 2 },
      table: seen,
    });
    expect(calls).toEqual([
      ['throw_dice', { p_key: 'k', p_bet: 'over', p_stake: 10 }],
      ['dice_thrown', { p_key: 'k' }],
    ]);
    read = { error: null, data: table };
    expect(await s.myDice()).toEqual(seen);
    for (const said of [
      { error: { code: '22023', message: 'no' }, data: null },
      { error: null, data: null },
    ]) {
      read = said;
      const failed = await s.throwDice('k', 'over', 10).catch((e: unknown) => e);
      expect(failed).toBeInstanceOf(Error);
      expect(failed).not.toBeInstanceOf(Refused);
    }
  });

  it('reads the ledger in pages until a short page comes back', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ day: `d${i}`, minutes: 1 }));
    const froms: number[] = [];
    const s = supabaseStore(
      fakeClient({
        table: (_t, from) => {
          froms.push(from);
          return { error: null, data: from === 0 ? full : [{ day: 'last', minutes: 2 }] };
        },
      }),
    );
    const rows = await s.activity();
    expect(froms).toEqual([0, 1000]);
    expect(rows).toHaveLength(1001);
    expect(rows[1000]).toEqual({ day: 'last', minutes: 2 });
  });

  it('treats a missing wallet row as empty and a null ledger page as no rows', async () => {
    const s = supabaseStore(fakeClient({ table: () => ({ error: null, data: null }) }));
    expect(await s.wallet()).toEqual({ xp: 0, gold: 0, gems: 0 });
    expect(await s.activity()).toEqual([]);
  });
});
