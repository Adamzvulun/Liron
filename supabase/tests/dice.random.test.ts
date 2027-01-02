import { beforeAll, describe, expect, it } from 'vitest';
import { caseTimeout } from '../../tests/random.ts';
import { preparedDatabase } from './database.ts';

// Many throws through the real function (#1963, ADR 0079): each bet gives back 30 of 36 of what
// was staked, and each of the 36 ways comes up equally often. The roll is really random, so a
// short run allows four standard errors. The long run, about 10 minutes, asks for 83% give or
// take 1, and runs only when asked: DICE=1 npx vitest run supabase/tests/dice.random
const { env, stdout } = (
  globalThis as unknown as {
    process: {
      env: Record<string, string | undefined>;
      stdout: { write: (text: string) => void };
    };
  }
).process;
const LONG = Boolean(env.DICE);
// “Exactly seven” swings the most: at 100,000 throws, 1 point is under 2 standard errors and a
// fair table would miss it one run in ten. At 600,000 it is over 4.
const THROWS = { under: LONG ? 100_000 : 3_000, seven: LONG ? 600_000 : 3_000 };
const BETS = [
  ['under', 2, 15 / 36, THROWS.under],
  ['seven', 5, 6 / 36, THROWS.seven],
  ['over', 2, 15 / 36, THROWS.under],
] as const;

let db: Awaited<ReturnType<typeof preparedDatabase>>;
beforeAll(async () => {
  db = await preparedDatabase();
  // One statement for many throws. Ten rounds a day, so after ten the day’s throws are moved to
  // another day; the smallest stake, so that ten losses stay under the 60.
  await db.exec(`
    create function pg_temp.throws(uid uuid, bet text, n int) returns void language plpgsql as $$
    begin
      for i in 1..n loop
        perform public.throw_dice(gen_random_uuid(), bet, 5);
        if i % 10 = 0 then
          update public.dice_throws set day = '2000-01-01'
            where user_id = uid and day = public.player_today();
        end if;
      end loop;
    end $$`);
});

describe.each(BETS)('throws on “%s” (#1963)', (bet, pays, p, throws) => {
  it(
    `${throws.toLocaleString('en-US')} give back 83%, each way equally often`,
    async () => {
      // A player for each thousand: one wallet row updated forever gets slow.
      for (let i = 0; i * 1000 < throws; i++) {
        const [row] = (
          await db.query<{ id: string }>(`select md5($1)::uuid as id`, [`${bet}:${i}`])
        ).rows;
        const id = row?.id as string;
        await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@x`]);
        await db.query(
          `insert into wallets (user_id, gold) values ($1, 100000)
           on conflict (user_id) do update set gold = 100000`,
          [id],
        );
        await db.query(
          `insert into daily_activity (user_id, day, goal_reached)
           values ($1, (now() at time zone 'UTC')::date, true)`,
          [id],
        );
        await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
        await expect(
          db.query(`select pg_temp.throws($1, $2, $3)`, [
            id,
            bet,
            Math.min(1000, throws - i * 1000),
          ]),
        ).resolves.toBeDefined();
      }
      const ways = (
        await db.query<{ n: number; paid: number }>(
          `select count(*)::int as n, sum(paid)::int as paid from dice_throws
           where bet = $1 group by die1, die2`,
          [bet],
        )
      ).rows;
      expect(ways).toHaveLength(36);
      const n = ways.reduce((sum, w) => sum + w.n, 0);
      expect(n).toBe(throws);
      for (const w of ways)
        expect(Math.abs(w.n - n / 36)).toBeLessThan(5 * Math.sqrt((n / 36) * (35 / 36)));
      const back = ways.reduce((sum, w) => sum + w.paid, 0) / (5 * n);
      stdout.write(`\n${bet}: ${(100 * back).toFixed(2)}% back of ${n} throws\n`);
      const near = LONG ? 0.01 : 4 * pays * Math.sqrt((p * (1 - p)) / n);
      expect(Math.abs(back - 30 / 36)).toBeLessThan(near);
    },
    Math.max(caseTimeout, 900_000),
  );
});
