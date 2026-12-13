import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The message to all players (#853): players read current rows only; admins (aal2) post and clear.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const P1 = '00000000-0000-0000-0000-0000000000b1';
let db: PGlite;

async function as<T = Record<string, unknown>>(
  uid: string | null,
  aal: string,
  sql: string,
  role = 'authenticated',
) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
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
const post = (text: string, days: string | number = 3, uid = ADMIN, aal = 'aal2') =>
  as(uid, aal, `select admin_post_announcement($1, ${days})`.replace('$1', lit(text)));
const lit = (s: string) => `'${s.replaceAll("'", "''")}'`;
const read = (uid = P1) =>
  as<{ text: string }>(uid, 'aal1', 'select text from announcements order by id');

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${P1}', 'p1@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
});
afterEach(() => db.exec('rollback'));

describe('announcements', () => {
  it('an admin posts: trimmed, read by a player, logged', async () => {
    await post('  Hello all  ', 3);
    expect(await read()).toEqual([{ text: 'Hello all' }]);
    const log = await db.query<{ action: string; note: string }>(
      'select action, note from admin_actions',
    );
    expect(log.rows).toEqual([{ action: 'announcement_post', note: '3 days: Hello all' }]);
  });
  it('accepts exactly 280 characters, refuses 281 and an empty or blank text', async () => {
    await post('x'.repeat(280));
    await expect(post('x'.repeat(281))).rejects.toThrow(/1 to 280/);
    await expect(post('')).rejects.toThrow(/1 to 280/);
    await expect(post('   ')).rejects.toThrow(/1 to 280/);
    expect(await read()).toHaveLength(1);
  });
  it('bounds the days to 1 through 30', async () => {
    for (const d of [1, 30]) await post('ok', d);
    for (const d of ['0', '31', '-1', 'null'])
      await expect(post('no', d), d).rejects.toThrow(/days/);
  });
  it('a player sees only current rows and cannot write', async () => {
    await db.exec(
      `insert into announcements (text, until) values ('old', now() - interval '1 minute'), ('new', now() + interval '1 day')`,
    );
    expect(await read()).toEqual([{ text: 'new' }]);
    await expect(
      as(
        P1,
        'aal1',
        `insert into announcements (text, until) values ('mine', now() + interval '1 day')`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(P1, 'aal1', `update announcements set until = now() + interval '9 days'`),
    ).rejects.toThrow(/permission denied/);
    await expect(as(P1, 'aal1', 'delete from announcements')).rejects.toThrow(/permission denied/);
    await expect(as(null, 'aal1', 'select * from announcements', 'anon')).rejects.toThrow(
      /permission denied/,
    );
  });
  it('clearing ends the current ones, is logged, and a repeat is harmless', async () => {
    await post('one');
    await as(ADMIN, 'aal2', 'select admin_clear_announcement()');
    await as(ADMIN, 'aal2', 'select admin_clear_announcement()');
    expect(await read()).toEqual([]);
    const log = await db.query<{ action: string }>('select action from admin_actions order by id');
    expect(log.rows.map((r) => r.action)).toEqual([
      'announcement_post',
      'announcement_clear',
      'announcement_clear',
    ]);
  });
  it('refuses a non-admin, an aal1 admin and a visitor, for both functions', async () => {
    await expect(post('hi', 3, P1)).rejects.toThrow(/admins only/);
    await expect(post('hi', 3, ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(as(P1, 'aal2', 'select admin_clear_announcement()')).rejects.toThrow(
      /admins only/,
    );
    await expect(as(ADMIN, 'aal1', 'select admin_clear_announcement()')).rejects.toThrow(
      /admins only/,
    );
    await expect(
      as(null, 'aal2', `select admin_post_announcement('x', 1)`, 'anon'),
    ).rejects.toThrow(/permission denied/);
  });
});
