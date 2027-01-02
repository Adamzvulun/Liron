import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlayerHistory } from '../../src/core/admin/history.ts';
import { preparedDatabase } from './database.ts';

// A bet on yourself (#1911): 50 gold that the daily goal is reached seven days running, 75 back.

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const key = (n: number) => `be7be7be-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface Bet {
  price: number;
  pays: number;
  starts: string;
  goal: number;
  bet: {
    state: string;
    goal: number;
    first_day: string;
    today: string;
    days: boolean[];
  } | null;
  wallet?: { gold: number; gems: number; streak_shields: number };
}

let db: PGlite;

async function as<T>(uid: string | null, sql: string, params: unknown[] = []) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  try {
    const r = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return Object.values((r.rows[0] ?? {}) as object)[0] as T;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;

const myBet = (uid = A) => as<Bet>(uid, `select my_bet()`);
const place = (n = 1, uid = A) => as<Bet>(uid, `select place_bet($1)`, [key(n)]);
/** A save of `minutes`; what it answers under `today`. */
const save = async (minutes: number, uid = A) =>
  (
    await as<{ today: { bet_paid: number } }>(uid, `select record_progress('morse', 0, $1)`, [
      minutes,
    ])
  ).today;
const check = (uid = A) => as<{ bet_paid: number }>(uid, `select check_daily_goal()`);
const gold = async (uid = A) =>
  (await rows<{ gold: number }>(`select gold from wallets where user_id = $1`, [uid]))[0]?.gold;
const purse = (n: number, uid = A) =>
  rows(`update wallets set gold = $2 where user_id = $1`, [uid, n]);

/** Midnight passes: everything saved is one day older. Two steps, so no day meets itself. */
async function night(days = 1) {
  for (const [table, column] of [
    ['daily_activity', 'day'],
    ['daily_chests', 'day'],
    ['bets', 'first_day'],
  ]) {
    await db.query(`update ${table} set ${column} = ${column} - 10000`);
    await db.query(`update ${table} set ${column} = ${column} + 10000 - $1::int`, [days]);
  }
}
/** One day of practice for each number, with a night between. What each save paid the bet. */
async function week(minutes: number[]) {
  const paid: number[] = [];
  for (const [i, m] of minutes.entries()) {
    if (i) await night();
    paid.push(m ? (await save(m)).bet_paid : 0);
  }
  return paid;
}
const SIX = [15, 15, 15, 15, 15, 15];

/** Every row of every table. */
async function everything() {
  const tables = await rows<{ t: string }>(
    `select tablename as t from pg_tables where schemaname = 'public' order by 1`,
  );
  const all: Record<string, unknown> = {};
  for (const { t } of tables)
    all[t] = await rows(`select to_jsonb(x)::text as r from public.${t} x order by 1`);
  return all;
}

beforeAll(async () => {
  db = await preparedDatabase();
});
beforeEach(async () => {
  await db.exec('begin');
  for (const id of [A, B]) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@x.com`]);
    await db.query(`insert into wallets (user_id, gold) values ($1, 100) on conflict do nothing`, [
      id,
    ]);
    await purse(100, id);
  }
});
afterEach(() => db.exec('rollback'));

describe('a bet on yourself (#1911)', () => {
  it('says the price and the pay, and changes nothing', async () => {
    const before = await everything();
    expect(await myBet()).toEqual({ price: 50, pays: 75, starts: 'today', goal: 15, bet: null });
    expect(await everything()).toEqual(before);
  });

  it('takes 50 once for one key, also after the bet is over', async () => {
    const first = await place();
    expect(first).toMatchObject({
      bet: { state: 'on', goal: 15, days: Array(7).fill(false) },
      wallet: { gold: 50, gems: 0, streak_shields: 0 },
    });
    expect(first.bet?.first_day).toBe(first.bet?.today);
    expect(await place()).toEqual(first);
    await night(3);
    expect(await place()).toMatchObject({ bet: { state: 'lost' }, wallet: { gold: 50 } });
    expect(await rows(`select 1 from bets`)).toHaveLength(1);
  });

  it('pays 75 for seven days running, once, also when the last save is sent again', async () => {
    await place();
    expect(await week(SIX)).toEqual([0, 0, 0, 0, 0, 0]);
    await night();
    const before = (await gold()) as number;
    // 20 for the day’s own chest.
    expect((await save(15)).bet_paid).toBe(75);
    expect(await gold()).toBe(before + 20 + 75);
    expect((await save(15)).bet_paid).toBe(0);
    expect((await check()).bet_paid).toBe(0);
    expect(await gold()).toBe(before + 20 + 75);
    expect(await myBet()).toMatchObject({ bet: { state: 'won', days: Array(7).fill(true) } });
    await night(30);
    expect(await myBet()).toMatchObject({ bet: { state: 'won' } });
  });

  it('pays when the day’s own goal, made larger since, isn’t reached', async () => {
    await place();
    await as(A, `select set_daily_goal(60)`);
    expect(await week([...SIX, 15])).toEqual([0, 0, 0, 0, 0, 0, 75]);
    expect(await rows(`select 1 from daily_chests`)).toHaveLength(0);
    expect(await myBet()).toMatchObject({ goal: 60, bet: { state: 'won', goal: 15 } });
  });

  it('pays when today’s chest was already paid', async () => {
    await as(A, `select set_daily_goal(5)`);
    await as(A, `select set_daily_goal(15)`);
    await place();
    await week(SIX);
    await night();
    await as(A, `select set_daily_goal(5)`);
    expect((await save(5)).bet_paid).toBe(0);
    expect((await save(10)).bet_paid).toBe(75);
  });

  it.each([
    ['six days and a miss', [...SIX, 0]],
    ['a short day in the middle', [15, 15, 14, 15, 15, 15, 15]],
  ])('pays nothing for %s', async (_, minutes) => {
    await place();
    expect((await week(minutes)).every((p) => p === 0)).toBe(true);
    await night();
    expect((await check()).bet_paid).toBe(0);
    expect(await myBet()).toMatchObject({ bet: { state: 'lost' } });
  });

  it('pays nothing for six days and a shielded one', async () => {
    await rows(`update wallets set streak_shields = 1 where user_id = $1`, [A]);
    await place();
    expect(await week([15, 15, 15, 0, 15, 15, 15])).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(await rows(`select 1 from daily_activity where shielded`)).toHaveLength(1);
    expect(await myBet()).toMatchObject({
      bet: { state: 'lost', days: [true, true, true, false, true, true, true] },
    });
  });

  it('keeps the goal of the bet when the player lowers theirs', async () => {
    await place();
    await as(A, `select set_daily_goal(5)`);
    expect(await week(Array(7).fill(5) as number[])).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(await myBet()).toMatchObject({ goal: 5, bet: { goal: 15, state: 'lost' } });
  });

  it('is not lost while the day is still running', async () => {
    await place();
    await save(5);
    expect(await myBet()).toMatchObject({ bet: { state: 'on', days: Array(7).fill(false) } });
    await night();
    expect(await myBet()).toMatchObject({ bet: { state: 'lost' } });
  });

  it('starts tomorrow once today’s goal is reached, by the goal of that moment', async () => {
    await save(15);
    await as(A, `select set_daily_goal(30)`);
    expect((await myBet()).starts).toBe('tomorrow');
    const { bet } = await place();
    expect(bet).toMatchObject({ state: 'on', goal: 30 });
    expect((bet?.first_day as string) > (bet?.today as string)).toBe(true);
    // Today is none of the seven.
    await night(7);
    await save(30);
    expect(await myBet()).toMatchObject({ bet: { state: 'lost' } });
  });

  it('takes a new bet once the last is won or lost, and shows the newest', async () => {
    await purse(1000);
    await place(1);
    await expect(place(2)).rejects.toThrow('a bet is on');
    await night();
    await place(2);
    await week([...SIX, 15]);
    // The seventh day is done, so the next week starts tomorrow.
    const next = await place(3);
    expect(next).toMatchObject({ starts: 'tomorrow', bet: { state: 'on' } });
    expect(await rows(`select 1 from bets`)).toHaveLength(3);
  });

  it.each([
    ['too little gold', async () => void (await purse(49))],
    ['a bet is on', async () => void (await place(1))],
  ])('refuses with “%s”, changing nothing', async (message, set) => {
    await set();
    const before = await everything();
    await expect(place(2)).rejects.toMatchObject({ message, code: '22023' });
    expect(await everything()).toEqual(before);
  });

  it('refuses a visitor, and no key', async () => {
    await expect(as(null, `select place_bet($1)`, [key(1)])).rejects.toThrow(
      'permission denied for function place_bet',
    );
    // Signed in by role, but with no claim: the function’s own check.
    await db.exec('savepoint anonymous');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await expect(db.query(`select place_bet($1)`, [key(1)])).rejects.toMatchObject({
      code: '42501',
    });
    await db.exec('rollback to savepoint anonymous');
    await expect(as(A, `select place_bet(null)`)).rejects.toMatchObject({ code: '22023' });
    expect(await gold()).toBe(100);
  });

  it('is nobody else’s to read or write, and nobody writes their own', async () => {
    await place();
    expect(await as(B, `select count(*)::int from bets`)).toBe(0);
    expect(await myBet(B)).toMatchObject({ bet: null });
    for (const uid of [A, B])
      for (const sql of [
        `insert into bets (user_id, key, goal_minutes, first_day) values ('${uid}', gen_random_uuid(), 5, current_date)`,
        `update bets set paid_at = now()`,
        `delete from bets`,
      ])
        await expect(as(uid, sql)).rejects.toThrow('permission denied');
    // The same key is another try for another player.
    expect(await place(1, B)).toMatchObject({ wallet: { gold: 50 } });
    for (const call of [
      'bet_rules()',
      `bet_days('${A}', current_date, 1)`,
      `bet_first_day('${A}', current_date, 1)`,
    ])
      await expect(as(A, `select ${call}`)).rejects.toThrow('permission denied');
  });

  // Twelve hours each side of UTC: a whole day apart.
  const zone = (z: string) => rows(`update profiles set time_zone = $2 where id = $1`, [A, z]);

  it('a day skipped by travel is a day missed', async () => {
    await zone('Etc/GMT+12');
    await place();
    await save(15);
    await night();
    await zone('Etc/GMT-12');
    expect(await myBet()).toMatchObject({ bet: { state: 'lost' } });
    expect((await save(15)).bet_paid).toBe(0);
  });

  // Only the database’s owner can move a day back: set_time_zone refuses to.
  it('a day moved back by the database’s owner pays nothing twice and is in no second bet', async () => {
    await purse(1000);
    await zone('Etc/GMT-12');
    await place(1);
    expect((await week([...SIX, 15])).at(-1)).toBe(75);
    await zone('Etc/GMT+12');
    const paid = await gold();
    expect((await check()).bet_paid).toBe(0);
    expect((await save(15)).bet_paid).toBe(0);
    expect(await gold()).toBe(paid);
    // Today is now the day before the won week’s last, which is done: neither counts again.
    const { bet } = await place(2);
    expect(bet).toMatchObject({ state: 'on', days: Array(7).fill(false) });
    const [{ after }] = await rows<{ after: boolean }>(
      `select $1::date > max(day) as after from daily_activity`,
      [bet?.first_day],
    );
    expect(after).toBe(true);
  });

  // Written as the database’s owner: a lost bet’s days can’t be filled in through the app.
  it('only the newest bet can still be won, even with an older one’s days all written in', async () => {
    await purse(1000);
    await place(1);
    await night();
    await place(2); // the first is lost
    await db.query(
      `insert into daily_activity (user_id, day, minutes)
       select user_id, first_day + n, 15 from bets, generate_series(0, 6) n where key = $1`,
      [key(1)],
    );
    expect((await check()).bet_paid).toBe(0);
    expect(await rows(`select 1 from bets where paid_at is not null`)).toHaveLength(0);
  });

  it('is in the keeper’s player history when placed and when paid', async () => {
    await place();
    await week([...SIX, 15]);
    const admin = '00000000-0000-0000-0000-0000000000a1';
    await db.query(`insert into auth.users (id, email) values ($1, 'k@x.com')`, [admin]);
    await db.query(`insert into admins (user_id) values ($1)`, [admin]);
    await db.query(`select set_config('request.jwt.claims', '{"aal":"aal2"}', false)`);
    const history = await as<PlayerHistory>(admin, `select admin_player_history($1)`, [A]);
    expect(history.events.filter((e) => e.kind === 'bet').map((e) => [e.what, e.key])).toEqual([
      ['paid', '75'],
      ['placed', '50'],
    ]);
  });
});
