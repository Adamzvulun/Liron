import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// The keeper's switches for the paid services (#862).

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const PLAYER = '00000000-0000-0000-0000-0000000000b1';
let db: PGlite;

async function as<T = Record<string, unknown>>(
  uid: string,
  aal: string,
  sql: string,
  role = 'authenticated',
) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query<T>(sql);
    await db.exec('release savepoint stmt');
    return r.rows;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const set = (service: string, resting: boolean) =>
  as(ADMIN, 'aal2', `select admin_set_service('${service}', ${resting})`);
const states = async () =>
  Object.fromEntries(
    (
      await as<{ service: string; resting: boolean }>(
        ADMIN,
        'aal2',
        'select * from admin_service_switches()',
      )
    ).map((r) => [r.service, r.resting]),
  );
const logged = async () =>
  (await db.query('select action, note from admin_actions order by id')).rows;
const claim = async (fn: string) =>
  (await as<{ n: number }>(PLAYER, 'aal1', `select ${fn}() as n`))[0]?.n;
const used = async (table: string) =>
  (await db.query(`select coalesce(sum(checks), 0)::int as n from ${table}`)).rows[0];
const siteUsed = async () =>
  (await db.query(`select coalesce(sum(used), 0)::int as n from site_usage`)).rows[0];

beforeAll(async () => {
  db = await preparedDatabase();
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${PLAYER}', 'p@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
});
afterEach(() => db.exec('rollback'));

describe('the service switches (#862)', () => {
  it('refuses a player, and an admin without the second step, both to read and to flip', async () => {
    for (const [uid, aal] of [
      [PLAYER, 'aal2'],
      [ADMIN, 'aal1'],
    ] as const) {
      await expect(as(uid, aal, 'select * from admin_service_switches()')).rejects.toThrow(
        /admins only/,
      );
      await expect(as(uid, aal, `select admin_set_service('songs', true)`)).rejects.toThrow(
        /admins only/,
      );
    }
    expect(await states()).toEqual({ songs: false, say: false, sing: false });
  });

  it('keeps the table from players and visitors, and lets the server read it', async () => {
    for (const role of ['authenticated', 'anon']) {
      await expect(as(PLAYER, 'aal2', 'select * from service_switches', role)).rejects.toThrow(
        /permission denied/,
      );
      await expect(
        as(PLAYER, 'aal2', 'update service_switches set resting = true', role),
      ).rejects.toThrow(/permission denied/);
    }
    // The stand-in service_role doesn't skip row security as Supabase's does: check the grant.
    const grant = await db.query(
      `select has_table_privilege('service_role', 'service_switches', 'select') as may`,
    );
    expect(grant.rows).toEqual([{ may: true }]);
  });

  it('logs each real change once, and nothing for what is already so', async () => {
    await set('songs', false);
    expect(await logged()).toEqual([]);
    await set('songs', true);
    await set('songs', true);
    await set('songs', false);
    expect(await logged()).toEqual([
      { action: 'service_rest', note: 'Songs' },
      { action: 'service_wake', note: 'Songs' },
    ]);
    await expect(set('talk', true)).rejects.toThrow(/no such switch/);
  });

  for (const [service, fn, table, other] of [
    ['say', 'claim_speech_check', 'speech_checks', 'claim_song_check'],
    ['sing', 'claim_song_check', 'song_checks', 'claim_speech_check'],
  ] as const) {
    it(`${fn} answers -3 and counts nothing while ${service} rests, and works once woken`, async () => {
      await set(service, true);
      expect(await claim(fn)).toBe(-3);
      expect(await used(table)).toEqual({ n: 0 });
      expect(await siteUsed()).toEqual({ n: 0 });
      expect(await claim(other)).toBeGreaterThanOrEqual(0);
      await set(service, false);
      expect(await claim(fn)).toBeGreaterThanOrEqual(0);
      expect(await used(table)).toEqual({ n: 1 });
    });
  }
});
