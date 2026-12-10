import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// "Download my data" (#738): my_records() hands a player their own rows from five closed tables.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';
const S1 = '00000000-0000-0000-0000-000000000001';
const S2 = '00000000-0000-0000-0000-000000000002';
const KEYS = [
  'fellowship_feed',
  'fellowship_quest_rewards',
  'league_rewards',
  'round_scores',
  'saved_sessions',
];

let db: PGlite;

async function as<T = unknown>(userId: string | null, sql: string) {
  await db.exec('savepoint stmt');
  await db.exec(`set role ${userId ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
  try {
    const r = await db.query(sql);
    return Object.values(r.rows[0] as object)[0] as T;
  } finally {
    await db.exec('rollback to savepoint stmt');
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
  for (const [id, name] of [
    [A, 'Adam'],
    [B, 'Basma'],
  ])
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${name}@x.com`]);
});

beforeEach(async () => {
  await db.exec('begin');
  for (const [u, s] of [
    [A, S1],
    [B, S2],
  ]) {
    await db.query(
      `insert into saved_sessions (user_id, session_id, subject_id)
      values ($1, $2, (select id from subjects limit 1))`,
      [u, s],
    );
    await db.query(
      `insert into round_scores (user_id, session_id, kind, score)
      values ($1, $2, (select kind from round_kinds limit 1), 7)`,
      [u, s],
    );
    await db.query(
      `insert into league_rewards (user_id, week, place, gold)
      values ($1, '2027-02-01', 1, 30)`,
      [u],
    );
    await db.query(
      `insert into fellowship_feed (user_id, kind, detail)
      values ($1, 'streak', '7')`,
      [u],
    );
  }
});
afterEach(() => db.exec('rollback'));

describe('my_records (#738)', () => {
  it('gives the caller their own rows from each of the five tables, and no one else’s', async () => {
    const got = await as<Record<string, { user_id: string }[]>>(A, 'select my_records()');
    expect(Object.keys(got).sort()).toEqual(KEYS);
    for (const k of ['saved_sessions', 'round_scores', 'league_rewards', 'fellowship_feed']) {
      expect(got[k]).toHaveLength(1);
      expect(got[k]?.[0]?.user_id).toBe(A);
    }
    expect(got.fellowship_quest_rewards).toEqual([]);
    expect(JSON.stringify(got)).not.toContain(B);
  });

  it('includes a quest reward of the caller’s own', async () => {
    await db.query(
      `insert into fellowship_quests (id, metric, target, gold) values ('q-1', 'minutes', 10, 20)`,
    );
    for (const u of [A, B])
      await db.query(
        `insert into fellowship_quest_rewards (user_id, week, quest_id, gold)
         values ($1, '2027-02-01', 'q-1', 20)`,
        [u],
      );
    const got = await as<{ fellowship_quest_rewards: { gold: number }[] }>(
      A,
      'select my_records()',
    );
    expect(got.fellowship_quest_rewards.map((r) => r.gold)).toEqual([20]);
  });

  it('gives empty arrays, not null, to a player with nothing', async () => {
    await db.query('delete from saved_sessions where user_id = $1', [A]);
    await db.query('delete from league_rewards where user_id = $1', [A]);
    await db.query('delete from fellowship_feed where user_id = $1', [A]);
    const got = await as<Record<string, unknown[]>>(A, 'select my_records()');
    for (const k of KEYS) expect(got[k]).toEqual([]);
  });

  it('refuses an anonymous caller, and a caller who isn’t signed in', async () => {
    await expect(as(null, 'select my_records()')).rejects.toThrow(/permission denied/);
    await db.exec('savepoint s');
    await db.exec('set role authenticated');
    await db.query(`select set_config('request.jwt.claim.sub', '', true)`);
    await expect(db.query('select my_records()')).rejects.toThrow(/not signed in/);
    await db.exec('rollback to savepoint s');
    await db.exec('reset role');
  });
});
