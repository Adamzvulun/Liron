import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { caseTimeout, check } from '../../tests/random.ts';
import { preparedDatabase } from './database.ts';

// Thousands of weeks through the real functions (#1911): what a bet pays is 75 for exactly the
// weeks whose seven days reached the goal saved with it.

let db: Awaited<ReturnType<typeof preparedDatabase>>;
beforeAll(async () => {
  db = await preparedDatabase();
  // One statement a week, or thousands of weeks take minutes. A night is the saved days moved
  // one back, in two steps so that no day meets itself.
  await db.exec(`
    create function pg_temp.week(uid uuid, minutes int[], goals int[], again boolean)
    returns int language plpgsql as $$
    declare paid int := 0; i int;
    begin
      for i in 1..array_length(minutes, 1) loop
        if i > 1 then
          update public.daily_activity set day = day - 10000 where user_id = uid;
          update public.daily_activity set day = day + 9999 where user_id = uid;
          update public.daily_chests set day = day - 10000 where user_id = uid;
          update public.daily_chests set day = day + 9999 where user_id = uid;
          update public.bets set first_day = first_day - 1 where user_id = uid;
        end if;
        if goals[i] is not null then
          paid := paid + (public.set_daily_goal(goals[i]) ->> 'bet_paid')::int;
        end if;
        if minutes[i] > 0 then
          paid := paid + (public.record_progress('morse', 0, minutes[i]) #>> '{today,bet_paid}')::int;
        end if;
      end loop;
      if again then paid := paid + (public.check_daily_goal() ->> 'bet_paid')::int; end if;
      return paid;
    end $$`);
});

const goal = fc.constantFrom(5, 10, 15, 20, 30);
const day = fc.record({
  // Mostly at or over the goal, so that many weeks are won; else anything, often just short.
  short: fc.oneof(
    { weight: 12, arbitrary: fc.constant(0) },
    { weight: 1, arbitrary: fc.integer({ min: 1, max: 30 }) },
  ),
  over: fc.integer({ min: 0, max: 10 }),
  newGoal: fc.option(goal, { freq: 8, nil: null }),
});

let players = 0;

describe('what a bet pays (#1911)', () => {
  it(
    'is 75 for exactly the weeks whose seven days reached the saved goal',
    async () => {
      const won = { yes: 0, no: 0 };
      await check(
        fc.asyncProperty(
          goal,
          fc.array(day, { minLength: 7, maxLength: 7 }),
          fc.integer({ min: 0, max: 2 }),
          fc.boolean(),
          async (bet, week, shields, again) => {
            const uid = `00000000-0000-4000-8000-${String(++players).padStart(12, '0')}`;
            await db.query(`insert into auth.users (id, email) values ($1, $2)`, [uid, `${uid}@x`]);
            await db.query(
              `insert into wallets (user_id, gold, streak_shields) values ($1, 50, $2)
               on conflict (user_id) do update set gold = 50, streak_shields = excluded.streak_shields`,
              [uid, shields],
            );
            await db.query(`update profiles set daily_goal_minutes = $2 where id = $1`, [uid, bet]);
            await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
            await expect(db.query(`select place_bet($1)`, [uid])).resolves.toMatchObject({
              rows: [{ place_bet: { bet: { state: 'on', goal: bet } } }],
            });
            const minutes = week.map((d) => (d.short ? Math.max(0, bet - d.short) : bet + d.over));
            const due = minutes.every((m) => m >= bet) ? 75 : 0;
            won[due ? 'yes' : 'no']++;
            const { rows } = await db.query<{ paid: number }>(
              `select pg_temp.week($1, $2::int[], $3::int[], $4) as paid`,
              [uid, minutes, week.map((d) => d.newGoal), again],
            );
            expect(rows[0]?.paid).toBe(due);
            // The purse holds nothing else but the daily chests, 20 each.
            const after = await db.query<{ left: number }>(
              `select (w.gold - 20 * (select count(*) from daily_chests c where c.user_id = w.user_id))::int
                 as left from wallets w where user_id = $1`,
              [uid],
            );
            expect(after.rows[0]?.left).toBe(due);
          },
        ),
        2000,
      );
      expect(won.yes).toBeGreaterThan(players / 10);
      expect(won.no).toBeGreaterThan(players / 10);
    },
    caseTimeout,
  );
});
