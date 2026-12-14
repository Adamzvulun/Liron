import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// admin_overview() (#846): counts for the Stats panel, for an admin on a second-factor session only.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const ADMIN = id(0xa1);
let db: PGlite;

async function overview(uid: string, aal: string) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec('set role authenticated');
  try {
    const r = await db.query<{ admin_overview: Overview }>('select admin_overview()');
    await db.exec('release savepoint stmt');
    return (r.rows[0] as { admin_overview: Overview }).admin_overview;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
type Overview = {
  players: number;
  joined_7d: number;
  active_today: number;
  active_7d: number;
  active_30d: number;
  minutes_7d: number;
  days: { day: string; active: number; minutes: number; joined: number; errors: number }[];
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  // Players 1 to 4 plus the admin; profiles appear with each auth user. 1 and 2 joined 3 days ago.
  for (const n of [1, 2, 3, 4, 0xa1]) {
    await db.exec(`insert into auth.users (id, email) values ('${id(n)}', 'u${n}@x.com')`);
  }
  await db.exec(
    `update profiles set created_at = now() - interval '3 days' where id in ('${id(1)}', '${id(2)}')`,
  );
  await db.exec(
    `update profiles set created_at = now() - interval '40 days' where id not in ('${id(1)}', '${id(2)}')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
  const act = (n: number, ago: number, minutes: number) =>
    db.exec(
      `insert into daily_activity (user_id, day, minutes, xp)
       values ('${id(n)}', (now() at time zone 'UTC')::date - ${ago}, ${minutes}, 1)`,
    );
  await act(1, 0, 10);
  await act(2, 0, 5);
  await act(1, 5, 20); // player 1 again: counted once in the 7 and 30 day windows
  await act(3, 20, 7);
  await act(4, 40, 9); // outside every window
});
afterEach(() => db.exec('rollback'));

describe('admin_overview', () => {
  it('counts players and activity in each window', async () => {
    const o = await overview(ADMIN, 'aal2');
    expect(o).toMatchObject({
      players: 5,
      joined_7d: 2,
      active_today: 2,
      active_7d: 2,
      active_30d: 3,
      minutes_7d: 35,
    });
  });

  it('gives 30 days, oldest first, zero-filled, ending at today + 1', async () => {
    const { days } = await overview(ADMIN, 'aal2');
    expect(days).toHaveLength(30);
    const today = (await db.query<{ d: string }>(`select (now() at time zone 'UTC')::date::text d`))
      .rows[0]?.d;
    expect(days[28]).toMatchObject({ day: today, active: 2, minutes: 15 });
    expect(days[29]).toMatchObject({ active: 0, minutes: 0 });
    expect(days[23]).toMatchObject({ active: 1, minutes: 20 });
    expect(days[8]).toMatchObject({ active: 1, minutes: 7 });
    expect(days.filter((d) => d.active === 0)).toHaveLength(27);
    expect(days.every((d, i) => i === 0 || (days[i - 1]?.day ?? '') < d.day)).toBe(true);
  });

  it('counts joins and errors on their UTC day, zero on an empty day', async () => {
    // beforeEach made all five accounts just now; move two back 3 days. Two errors 3 days ago, one today.
    await db.exec(
      `update auth.users set created_at = now() - interval '3 days' where id in ('${id(1)}', '${id(2)}')`,
    );
    const err = (n: number, ago: number, msg: string) =>
      db.exec(
        `insert into error_log (player_id, message, stack, route, version, user_agent, at)
         values ('${id(n)}', '${msg}', '', '/', 'v', 'ua', now() - interval '${ago} days')`,
      );
    await err(1, 3, 'a');
    await err(2, 3, 'b');
    await err(3, 0, 'c');
    const { days } = await overview(ADMIN, 'aal2');
    expect(days[28]).toMatchObject({ joined: 3, errors: 1 }); // today: players 3, 4 and the admin
    expect(days[25]).toMatchObject({ joined: 2, errors: 2 });
    expect(days[29]).toMatchObject({ joined: 0, errors: 0 });
    expect(days[10]).toMatchObject({ joined: 0, errors: 0 });
  });

  it('counts a player already on tomorrow’s date, in the tiles and the chart alike', async () => {
    await db.exec(
      `insert into daily_activity (user_id, day, minutes, xp)
       values ('${id(3)}', (now() at time zone 'UTC')::date + 1, 4, 1)`,
    );
    const o = await overview(ADMIN, 'aal2');
    expect(o).toMatchObject({ active_today: 3, active_7d: 3, active_30d: 3, minutes_7d: 39 });
    expect(o.days[29]).toMatchObject({ active: 1, minutes: 4 });
  });

  it('is all zeros but still 30 days with no activity', async () => {
    await db.exec('delete from daily_activity');
    const o = await overview(ADMIN, 'aal2');
    expect(o).toMatchObject({ active_today: 0, active_7d: 0, active_30d: 0, minutes_7d: 0 });
    expect(o.days).toHaveLength(30);
  });

  it('refuses a player and an admin on a first-factor session', async () => {
    await expect(overview(id(1), 'aal2')).rejects.toMatchObject({ code: '42501' });
    await expect(overview(ADMIN, 'aal1')).rejects.toMatchObject({ code: '42501' });
  });
});
