import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// admin_usage() (#848): money and limits for the Stats panel, for an admin on a second-factor session only.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const ADMIN = id(0xa1);
let db: PGlite;

async function usage(uid: string, aal: string) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec('set role authenticated');
  try {
    const r = await db.query<{ admin_usage: Record<string, number> }>('select admin_usage()');
    await db.exec('release savepoint stmt');
    return (r.rows[0] as { admin_usage: Record<string, number> }).admin_usage;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  for (const n of [1, 2, 3, 0xa1]) {
    await db.exec(`insert into auth.users (id, email) values ('${id(n)}', 'u${n}@x.com')`);
  }
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
  const today = `(now() at time zone 'UTC')::date`;
  // Speech: player 1 at the cap (100), player 2 at 40, player 3 used 99 yesterday only.
  await db.exec(`insert into speech_checks (user_id, day, checks) values
    ('${id(1)}', ${today}, 100), ('${id(2)}', ${today}, 40), ('${id(3)}', ${today} - 1, 99)`);
  await db.exec(`insert into song_checks (user_id, day, checks) values
    ('${id(1)}', ${today}, 30), ('${id(2)}', ${today}, 29), ('${id(3)}', ${today} - 1, 30)`);
  // The shared Groq pool today (yesterday's and other kinds are not counted).
  await db.exec(`insert into site_usage (kind, day, used) values
    ('speech', ${today}, 120), ('speech', ${today} - 1, 900), ('partner', ${today}, 7)`);
  // This month's spend, and last month's, which is not counted.
  const month = `date_trunc('month', now() at time zone 'UTC')::date`;
  await db.exec(`insert into songs_budget (month, spent_micro) values
    (${month}, 2500000), (${month} - interval '1 month', 9000000)`);
  await db.exec(`insert into testing_requests (name, email, consented_at, created_at) values
    ('a', 'a@x.com', now(), now()), ('b', 'b@x.com', now(), now() - interval '2 hours'),
    ('c', 'c@x.com', now(), now() - interval '2 days')`);
});
afterEach(() => db.exec('rollback'));

describe('admin_usage', () => {
  it('counts today’s checks, the players at their caps, this month’s spend and the sign-ups', async () => {
    const u = await usage(ADMIN, 'aal2');
    expect(u).toMatchObject({
      songs_spent_micro: 2_500_000,
      groq_used: 120,
      speech_at_cap: 1,
      song_at_cap: 1,
      testing_requests: 2,
    });
  });

  it('answers the caps the database enforces, from the functions that enforce them', async () => {
    const u = await usage(ADMIN, 'aal2');
    expect(u).toMatchObject({ groq_cap: 1500, speech_cap: 100, song_cap: 30, testing_cap: 50 });
    // The sign-up cap is the one request_testing refuses at.
    expect(
      (
        await db.query<{ d: string }>(
          `select pg_get_functiondef('request_testing(text,text,text)'::regprocedure) d`,
        )
      ).rows[0]?.d,
    ).toContain('testing_requests_per_day()');
    expect(u.db_cap_bytes).toBe(500 * 1024 * 1024);
    expect(u.db_bytes).toBeGreaterThan(0);
  });

  it('is zeros with nothing recorded, and refuses a sign-up at the cap', async () => {
    await db.exec('delete from speech_checks; delete from song_checks; delete from songs_budget');
    await db.exec('delete from site_usage');
    await db.exec('delete from testing_requests');
    expect(await usage(ADMIN, 'aal2')).toMatchObject({
      songs_spent_micro: 0,
      groq_used: 0,
      speech_at_cap: 0,
      song_at_cap: 0,
      testing_requests: 0,
    });
    await db.exec(
      `insert into testing_requests (name, email, consented_at)
       select 'n', 'n' || g || '@x.com', now() from generate_series(1, 50) g`,
    );
    const r = await db.query<{ r: string }>(`select request_testing('z', 'z@x.com', null) r`);
    expect(r.rows[0]?.r).toBe('full');
  });

  it('still takes a sign-up at 49 in the last 24 hours', async () => {
    await db.exec('delete from testing_requests');
    await db.exec(
      `insert into testing_requests (name, email, consented_at)
       select 'n', 'n' || g || '@x.com', now() from generate_series(1, 49) g`,
    );
    const r = await db.query<{ r: string }>(`select request_testing('z', 'z@x.com', null) r`);
    expect(r.rows[0]?.r).toBe('ok');
  });

  it('refuses a player and an admin on a first-factor session', async () => {
    await expect(usage(id(1), 'aal2')).rejects.toMatchObject({ code: '42501' });
    await expect(usage(ADMIN, 'aal1')).rejects.toMatchObject({ code: '42501' });
  });
});
