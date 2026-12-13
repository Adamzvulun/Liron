import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The admin gate (#839, ADR 0066): a listed account on a second-factor (aal2) session, and a log
// nobody can edit.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const PLAYER = '00000000-0000-0000-0000-0000000000b2';
let db: PGlite;

/** Runs one statement as `role` signed in as `uid` with the given aal, then goes back to the owner. */
async function as(role: string, uid: string | null, aal: string, sql: string) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query(sql);
    await db.exec('release savepoint stmt');
    return Object.values((r.rows[0] ?? {}) as Record<string, unknown>)[0];
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const isAdmin = (uid: string, aal: string) => as('authenticated', uid, aal, 'select is_admin()');
const log = (uid: string, aal: string, args = `'ban'`) =>
  as('authenticated', uid, aal, `select admin_log(${args})`);
const count = async () =>
  (await db.query<{ n: number }>('select count(*)::int n from admin_actions')).rows[0]?.n;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${PLAYER}', 'p@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
});
afterEach(() => db.exec('rollback'));

describe('is_admin', () => {
  it('is true only for a listed user on aal2', async () => {
    expect(await isAdmin(ADMIN, 'aal2')).toBe(true);
    expect(await isAdmin(ADMIN, 'aal1')).toBe(false);
    expect(await isAdmin(PLAYER, 'aal2')).toBe(false);
  });
  it('is false when the token has no aal at all', async () => {
    await db.exec(`select set_config('request.jwt.claims', '{}', false)`);
    await db.exec(`select set_config('request.jwt.claim.sub', '${ADMIN}', false)`);
    await db.exec('set role authenticated');
    const r = await db.query<{ is_admin: boolean }>('select is_admin()');
    await db.exec('reset role');
    expect(r.rows[0]?.is_admin).toBe(false);
  });
});

describe('locked down', () => {
  it('a visitor can’t call is_admin or admin_log', async () => {
    for (const sql of ['select is_admin()', `select admin_log('x')`])
      await expect(as('anon', null, 'aal2', sql), sql).rejects.toThrow(/permission denied/);
  });
  it('a signed-in user, even an admin, can’t touch the tables directly', async () => {
    for (const sql of [
      'select * from admins',
      `insert into admins (user_id) values ('${PLAYER}')`,
      'select * from admin_actions',
      `insert into admin_actions (admin_id, action) values ('${ADMIN}', 'x')`,
      `update admin_actions set note = 'x'`,
      'delete from admin_actions',
    ])
      await expect(as('authenticated', ADMIN, 'aal2', sql), sql).rejects.toThrow(
        /permission denied/,
      );
  });
});

describe('admin_log', () => {
  it('refuses a non-admin and an admin on aal1, writing nothing', async () => {
    await expect(log(PLAYER, 'aal2')).rejects.toThrow(/admins only/);
    await expect(log(ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    expect(await count()).toBe(0);
  });
  it('writes exactly one row for an admin, with their id', async () => {
    await log(ADMIN, 'aal2', `'ban', '${PLAYER}', 'spam'`);
    const { rows } = await db.query('select admin_id, action, target_id, note from admin_actions');
    expect(rows).toEqual([{ admin_id: ADMIN, action: 'ban', target_id: PLAYER, note: 'spam' }]);
  });
  it('refuses an empty or over-long action and an over-long note', async () => {
    await expect(log(ADMIN, 'aal2', `''`)).rejects.toThrow(/action/);
    await expect(log(ADMIN, 'aal2', `'${'x'.repeat(41)}'`)).rejects.toThrow(/action/);
    await expect(log(ADMIN, 'aal2', `'ok', null, '${'x'.repeat(201)}'`)).rejects.toThrow(/note/);
    expect(await count()).toBe(0);
    await log(ADMIN, 'aal2', `'${'x'.repeat(40)}', null, '${'x'.repeat(200)}'`);
    expect(await count()).toBe(1);
  });
  it('keeps the rows when the admin or the target is deleted', async () => {
    await log(ADMIN, 'aal2', `'ban', '${PLAYER}'`);
    await db.exec(`delete from auth.users where id in ('${ADMIN}', '${PLAYER}')`);
    expect(await count()).toBe(1);
    expect((await db.query('select * from admins')).rows).toEqual([]);
  });
});
