import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// The dice table (#1963, ADR 0079): two dice, under seven, seven or over, for gold.

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const key = (n: number) => `d1ced1ce-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface Table {
  closed: 'goal' | 'rounds' | 'down' | null;
  minutes: number;
  goal: number;
  rounds_left: number;
  down: number;
}
interface Thrown {
  dice: [number, number];
  bet: string;
  stake: number;
  paid: number;
  wallet: { gold: number; gems: number; streak_shields: number };
  table: Table;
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

const myDice = (uid = A) => as<Table>(uid, `select my_dice()`);
const toss = (n = 1, bet = 'under', stake = 5, uid = A) =>
  as(uid, `select throw_dice($1, $2, $3)`, [key(n), bet, stake]);
const thrown = (n = 1, uid = A) => as<Thrown | null>(uid, `select dice_thrown($1)`, [key(n)]);
const purse = (gold: number) => rows(`update wallets set gold = $2 where user_id = $1`, [A, gold]);
const gold = async () =>
  (await rows<{ gold: number }>(`select gold from wallets where user_id = $1`, [A]))[0]?.gold;
/** Today's goal, reached by a save as in the app. */
const practice = (minutes = 15, uid = A) =>
  as(uid, `select record_progress('morse', 0, $1)`, [minutes]);
/** Earlier throws of today that lost `stake` each, written as the database's owner. */
const lost = async (...stakes: number[]) => {
  for (const [i, stake] of stakes.entries())
    await db.query(
      `insert into dice_throws (user_id, key, day, bet, stake, die1, die2, paid)
       select $1, $2, (now() at time zone 'UTC')::date, 'under', $3, 6, 6, 0`,
      [A, key(900 + i), stake],
    );
};
/** Every row of every table, to see that nothing at all changed. */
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
  await db.query(`insert into auth.users (id, email) values ($1, 'a@x'), ($2, 'b@x')`, [A, B]);
  await db.query(
    `insert into wallets (user_id) values ($1), ($2) on conflict (user_id) do nothing`,
    [A, B],
  );
});
beforeEach(async () => {
  await db.exec('begin');
});
afterEach(async () => {
  await db.exec('rollback');
});

describe('the sum over the 36 ways', () => {
  it('gives back 30 of 36 on each bet', async () => {
    const back = await rows(
      `select bet, sum(dice_pays(bet, 1, a, b))::int as n
       from unnest(array['under', 'seven', 'over']) bet,
         generate_series(1, 6) a, generate_series(1, 6) b
       group by bet order by bet`,
    );
    expect(back).toEqual([
      { bet: 'over', n: 30 },
      { bet: 'seven', n: 30 },
      { bet: 'under', n: 30 },
    ]);
  });
});

describe('the table', () => {
  it('opens once today’s goal is reached, and says how far it is', async () => {
    await purse(100);
    await practice(9);
    expect(await myDice()).toEqual({
      closed: 'goal',
      minutes: 9,
      goal: 15,
      rounds_left: 10,
      down: 0,
    });
    await expect(toss()).rejects.toThrow('table closed');
    await practice(6);
    expect(await myDice()).toMatchObject({ closed: null, minutes: 15 });
    await toss();
    expect(await thrown()).not.toBeNull();
  });

  it('stays closed on a day a shield saved', async () => {
    await purse(100);
    await rows(`update wallets set streak_shields = 1 where user_id = $1`, [A]);
    await rows(
      `insert into daily_activity (user_id, day, minutes, goal_reached)
       values ($1, (now() at time zone 'UTC')::date - 2, 15, true)`,
      [A],
    );
    await as(A, `select check_daily_goal()`);
    expect(await rows(`select streak_shields from wallets where user_id = $1`, [A])).toEqual([
      { streak_shields: 0 },
    ]);
    expect((await myDice()).closed).toBe('goal');
    await expect(toss()).rejects.toThrow('table closed');
  });

  it('takes the stake, rolls, pays by the dice and answers nothing', async () => {
    await practice();
    await purse(100);
    for (const [n, bet] of ['under', 'seven', 'over'].entries()) {
      const had = (await gold()) as number;
      expect(await toss(n, bet, 10)).toBe('');
      const t = (await thrown(n)) as Thrown;
      const sum = t.dice[0] + t.dice[1];
      const win = { under: sum < 7, seven: sum === 7, over: sum > 7 }[bet as 'under'];
      expect(t).toMatchObject({ bet, stake: 10, paid: win ? (bet === 'seven' ? 50 : 20) : 0 });
      expect(await gold()).toBe(had - 10 + t.paid);
      expect(t.wallet.gold).toBe(await gold());
      expect(t.table).toEqual(await myDice());
      expect(t.table.rounds_left).toBe(9 - n);
    }
  });

  it('refuses the eleventh round of the day', async () => {
    await practice();
    await purse(100);
    await lost(...Array<number>(9).fill(5));
    await toss(1);
    expect(await myDice()).toMatchObject({ closed: 'rounds', rounds_left: 0 });
    await expect(toss(2)).rejects.toThrow('no rounds left');
  });

  it('refuses a stake that could pass 60 down: 20 at 45 down, while 10 is taken', async () => {
    await practice();
    await purse(100);
    await lost(20, 20, 5);
    expect(await myDice()).toMatchObject({ closed: null, down: 45 });
    await expect(toss(1, 'over', 20)).rejects.toThrow('too much for today');
    await toss(2, 'over', 10);
    expect(await thrown(2)).not.toBeNull();
  });

  it('takes a stake that reaches 60 down exactly, and closes past the smallest', async () => {
    await practice();
    await purse(100);
    await lost(20, 20, 10);
    await toss(1, 'over', 10);
    expect(await thrown(1)).not.toBeNull();
    await rows(`delete from dice_throws`);
    await lost(20, 20, 20);
    expect(await myDice()).toMatchObject({ closed: 'down', down: 60, rounds_left: 7 });
    await expect(toss(2)).rejects.toThrow('too much for today');
  });

  it('the same key again changes nothing, also with the table closed or a day later', async () => {
    await practice();
    await purse(100);
    await toss(1);
    const first = await thrown(1);
    for (const change of [
      `select 1`,
      `update dice_throws set day = day - 1`,
      `delete from daily_activity`,
    ]) {
      await rows(change);
      const before = await everything();
      // Whatever is asked for with it now.
      await toss(1, 'no such', 999);
      expect(await everything()).toEqual(before);
      expect(await thrown(1)).toMatchObject({ dice: first?.dice, paid: first?.paid });
    }
  });

  it.each<[string, string | null, number | null, () => Promise<unknown>]>([
    ['no such bet', 'eleven', 5, async () => {}],
    ['no such bet', null, 5, async () => {}],
    ['no such bet', 'under', 7, async () => {}],
    ['no such bet', 'under', -5, async () => {}],
    ['no such bet', 'under', null, async () => {}],
    ['table closed', 'under', 5, () => rows(`delete from daily_activity`)],
    ['no rounds left', 'under', 5, () => lost(...Array<number>(10).fill(5))],
    ['too much for today', 'under', 20, () => lost(20, 20, 5)],
    ['too little gold', 'under', 20, () => purse(19)],
  ])('refuses with “%s” (%s, %s) and changes nothing', async (why, bet, stake, arrange) => {
    await practice();
    await purse(100);
    await arrange();
    const before = await everything();
    await expect(as(A, `select throw_dice($1, $2, $3)`, [key(1), bet, stake])).rejects.toThrow(why);
    expect(await everything()).toEqual(before);
    expect(await thrown(1)).toBeNull();
  });

  it('refuses a throw without a key', async () => {
    await practice();
    await expect(as(A, `select throw_dice(null, 'under', 5)`)).rejects.toThrow('no such bet');
  });
});

describe('another player’s throws', () => {
  it('are neither read, by call or table, nor written', async () => {
    await practice();
    await purse(100);
    await toss(1);
    expect(await thrown(1, B)).toBeNull();
    expect(await as(B, `select count(*)::int from dice_throws`)).toBe(0);
    for (const sql of [
      `update dice_throws set paid = 1000`,
      `delete from dice_throws`,
      `insert into dice_throws (user_id, key, day, bet, stake, die1, die2, paid)
       values ('${A}', gen_random_uuid(), current_date, 'over', 5, 6, 6, 10)`,
    ])
      await expect(as(A, sql)).rejects.toThrow('permission denied');
  });
});

describe('who may call what', () => {
  it('the helpers are no player’s, and anon calls nothing', async () => {
    for (const call of [
      'dice_rules()',
      `dice_pays('under', 5, 1, 1)`,
      `dice_table('${A}', current_date)`,
    ])
      await expect(as(A, `select ${call}`)).rejects.toThrow('permission denied');
    for (const call of [
      'my_dice()',
      `throw_dice(gen_random_uuid(), 'under', 5)`,
      'dice_thrown(gen_random_uuid())',
    ])
      await expect(as(null, `select ${call}`)).rejects.toThrow('permission denied');
  });

  it('only the call that rolls changes anything, and it answers void', async () => {
    expect(
      await rows(
        `select proname, prorettype::regtype::text as gives, provolatile from pg_proc
         where proname in ('my_dice', 'throw_dice', 'dice_thrown') order by proname`,
      ),
    ).toEqual([
      { proname: 'dice_thrown', gives: 'jsonb', provolatile: 's' },
      { proname: 'my_dice', gives: 'jsonb', provolatile: 's' },
      { proname: 'throw_dice', gives: 'void', provolatile: 'v' },
    ]);
  });
});
