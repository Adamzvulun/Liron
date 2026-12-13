import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The admin Log tab's read (#854): newest actions with the target's name, for aal2 admins only.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const P1 = '00000000-0000-0000-0000-0000000000b1';
const GONE = '00000000-0000-0000-0000-0000000000b9';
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
const list = (arg = '', uid = ADMIN, aal = 'aal2') =>
  as<{ action: string; note: string | null; target_name: string | null }>(
    uid,
    aal,
    `select action, note, target_name from admin_actions_list(${arg})`,
  );
const act = (action: string, ago: number, target: string | null = null, note = 'n') =>
  db.exec(
    `insert into admin_actions (at, admin_id, action, target_id, note)
     values (now() - interval '${ago} minutes', '${ADMIN}', '${action}', ${target ? `'${target}'` : 'null'}, '${note}')`,
  );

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
  await db.exec(`update profiles set display_name = 'Dana' where id = '${P1}'`);
});
afterEach(() => db.exec('rollback'));

describe('admin_actions_list', () => {
  it('lists newest first, with the target’s name, and null for none or a deleted player', async () => {
    await act('old', 30, P1);
    await act('mid', 20);
    await act('new', 10, GONE);
    expect((await list()).map((r) => [r.action, r.target_name])).toEqual([
      ['new', null],
      ['mid', null],
      ['old', 'Dana'],
    ]);
  });
  it('puts the higher id first when two rows share the same time, and shows an empty name as null', async () => {
    await db.exec(
      `insert into admin_actions (at, admin_id, action) values ('2027-03-05 10:00+00', '${ADMIN}', 'first'), ('2027-03-05 10:00+00', '${ADMIN}', 'second')`,
    );
    await db.exec(`update profiles set display_name = '' where id = '${P1}'`);
    await act('blank', 100, P1);
    expect((await list()).map((r) => [r.action, r.target_name])).toEqual([
      ['second', null],
      ['first', null],
      ['blank', null],
    ]);
  });
  it('is empty with no rows, caps at the limit and refuses a limit outside 1 to 500', async () => {
    expect(await list()).toEqual([]);
    await act('a', 3);
    await act('b', 2);
    await act('c', 1);
    expect((await list('2')).map((r) => r.action)).toEqual(['c', 'b']);
    for (const d of ['0', '501', '-1', 'null']) await expect(list(d), d).rejects.toThrow(/limit/);
    await list('1');
    await list('500');
  });
  it('returns exactly four columns, with no admin or target id', async () => {
    await act('a', 1, P1);
    const [r] = await as<Record<string, unknown>>(
      ADMIN,
      'aal2',
      'select * from admin_actions_list()',
    );
    expect(Object.keys(r ?? {}).sort()).toEqual(['action', 'at', 'note', 'target_name']);
  });
  it('refuses a non-admin, an aal1 admin and a visitor', async () => {
    await expect(list('', P1)).rejects.toThrow(/admins only/);
    await expect(list('', ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(as(null, 'aal2', 'select * from admin_actions_list()', 'anon')).rejects.toThrow(
      /permission denied/,
    );
  });
});
